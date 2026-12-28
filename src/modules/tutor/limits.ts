import { readCompleteRows } from "@/lib/supabase/complete-read";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIProviderId, AITaskType } from "@/types/database.types";
import {
  getProviderPolicyCatalog,
  TUTOR_CIRCUIT_BREAKER_THRESHOLD,
  TUTOR_DAILY_CHILD_LIMIT,
  TUTOR_RATE_LIMIT_PER_MINUTE,
} from "./constants";

export interface TutorLimitStore {
  getChildDailyRequestCount(childId: string, utcDateStr: string): Promise<number>;
  getChildRecentMinuteRequestCount(childId: string, cutoffIso: string): Promise<number>;
  getProviderDailySpendUsd(provider: AIProviderId, utcDateStr: string): Promise<number>;
}

/**
 * In-process circuit breaker tracking consecutive provider failures per provider ID.
 */
export class ProviderCircuitBreaker {
  private failures = new Map<AIProviderId, number>();

  isOpen(provider: AIProviderId, threshold = TUTOR_CIRCUIT_BREAKER_THRESHOLD): boolean {
    return (this.failures.get(provider) ?? 0) >= threshold;
  }

  recordSuccess(provider: AIProviderId): void {
    this.failures.set(provider, 0);
  }

  recordFailure(provider: AIProviderId): number {
    const next = (this.failures.get(provider) ?? 0) + 1;
    this.failures.set(provider, next);
    return next;
  }

  reset(provider?: AIProviderId): void {
    if (provider) {
      this.failures.delete(provider);
    } else {
      this.failures.clear();
    }
  }
}

export const defaultProviderCircuitBreaker = new ProviderCircuitBreaker();

export function createSupabaseLimitStore(supabase: SupabaseClient): TutorLimitStore {
  return {
    async getChildDailyRequestCount(childId: string, utcDateStr: string): Promise<number> {
      const startIso = `${utcDateStr}T00:00:00.000Z`;
      const endIso = `${utcDateStr}T23:59:59.999Z`;
      const { count,error } = await supabase
        .from("tutor_sessions")
        .select("id", { count: "exact", head: true })
        .eq("child_id", childId)
        .gte("started_at", startIso)
        .lte("started_at", endIso);
      if(error||count===null||!Number.isSafeInteger(count)||count<0)throw Error("Tutor daily count unavailable.");
      return count;
    },

    async getChildRecentMinuteRequestCount(childId: string, cutoffIso: string): Promise<number> {
      const { count,error } = await supabase
        .from("tutor_sessions")
        .select("id",{count:"exact",head:true})
        .eq("child_id", childId)
        .gte("started_at", cutoffIso);

      if(error||count===null||!Number.isSafeInteger(count)||count<0)throw Error("Tutor minute count unavailable.");
      return count;
    },

    async getProviderDailySpendUsd(provider: AIProviderId, utcDateStr: string): Promise<number> {
      const data=await readCompleteRows((from,to)=>supabase.from("usage_costs")
        .select("id,cost",{count:"exact"}).eq("date",utcDateStr).eq("provider",provider).order("id").range(from,to),
        "Tutor spend ledger unavailable.");
      return data.reduce((sum,row)=>{
        if(row.cost===null||row.cost===undefined||row.cost==="")throw Error("Invalid tutor spend record.");
        const cost=Number(row.cost);
        if(!Number.isFinite(cost)||cost<0)throw Error("Invalid tutor spend record.");
        return sum+cost;
      },0);
    },
  };
}

export async function recordUsageCost(params: {
  supabase: SupabaseClient;
  utcDateStr: string;
  provider: AIProviderId;
  task: AITaskType;
  requests: number;
  tokens: number;
  cost: number;
}): Promise<void> {
  await params.supabase.rpc("increment_usage_cost", {
    p_date: params.utcDateStr,
    p_provider: params.provider,
    p_task: params.task,
    p_requests: params.requests,
    p_tokens: params.tokens,
    p_cost: params.cost,
  });
}

export async function checkTutorLimits(params: {
  childId: string;
  provider: AIProviderId;
  now: Date;
  limitStore: TutorLimitStore;
  circuitBreaker?: ProviderCircuitBreaker;
  dailyChildLimit?: number;
  rateLimitPerMinute?: number;
  dailySpendCapOverride?: number;
}): Promise<
  | { ok: true }
  | {
      ok: false;
      reason: "daily_child_limit" | "rate_limit" | "provider_spend_cap" | "circuit_breaker_open" | "limit_store_unavailable";
    }
> {
  const utcDateStr = params.now.toISOString().slice(0, 10);
  const minuteCutoff = new Date(params.now.getTime() - 60_000).toISOString();
  const dailyLimit = params.dailyChildLimit ?? TUTOR_DAILY_CHILD_LIMIT;
  const minuteLimit = params.rateLimitPerMinute ?? TUTOR_RATE_LIMIT_PER_MINUTE;
  const breaker = params.circuitBreaker ?? defaultProviderCircuitBreaker;

  let dailyCount:number,recentMinuteCount:number,spendToday:number;
  try{[dailyCount,recentMinuteCount,spendToday]=await Promise.all([
    params.limitStore.getChildDailyRequestCount(params.childId, utcDateStr),
    params.limitStore.getChildRecentMinuteRequestCount(params.childId, minuteCutoff),
    params.limitStore.getProviderDailySpendUsd(params.provider, utcDateStr),
  ]);}catch{return {ok:false,reason:"limit_store_unavailable"};}
  if(!Number.isSafeInteger(dailyCount)||dailyCount<0||!Number.isSafeInteger(recentMinuteCount)||recentMinuteCount<0||
     !Number.isFinite(spendToday)||spendToday<0||!Number.isSafeInteger(dailyLimit)||dailyLimit<1||
     !Number.isSafeInteger(minuteLimit)||minuteLimit<1)return {ok:false,reason:"limit_store_unavailable"};

  if (dailyCount >= dailyLimit) {
    return { ok: false, reason: "daily_child_limit" };
  }

  if (recentMinuteCount >= minuteLimit) {
    return { ok: false, reason: "rate_limit" };
  }

  if (breaker.isOpen(params.provider)) {
    return { ok: false, reason: "circuit_breaker_open" };
  }

  const catalog = getProviderPolicyCatalog();
  const cap = params.dailySpendCapOverride ?? catalog[params.provider].dailySpendCapUsd;
  const paid=!["stub","local"].includes(params.provider);
  if(!Number.isFinite(cap)||cap<0)return {ok:false,reason:"limit_store_unavailable"};
  if (paid && (cap===0||spendToday>=cap)) {
    return { ok: false, reason: "provider_spend_cap" };
  }

  return { ok: true };
}


export type TutorBudgetAdmission="admitted"|"daily_child_limit"|"rate_limit"|"provider_spend_cap"|"unavailable";
export type TutorBudgetReservationParams={childId:string;lessonId:string;provider:AIProviderId;dailyCap:number;reserve:number;dailyLimit:number;minuteLimit:number};
export async function reserveGroundedTutorBudget(supabase:SupabaseClient,params:TutorBudgetReservationParams):Promise<TutorBudgetAdmission>{
  try{
    const {data,error}=await supabase.rpc("reserve_grounded_tutor_budget",{p_child_id:params.childId,p_lesson_id:params.lessonId,
      p_provider:params.provider,p_daily_cap:params.dailyCap,p_reserve:params.reserve,p_daily_limit:params.dailyLimit,p_minute_limit:params.minuteLimit});
    if(error||!["admitted","daily_child_limit","rate_limit","provider_spend_cap"].includes(String(data)))return "unavailable";
    return data as TutorBudgetAdmission;
  }catch{return "unavailable";}
}
