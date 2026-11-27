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
      const { count } = await supabase
        .from("tutor_sessions")
        .select("id", { count: "exact", head: true })
        .eq("child_id", childId)
        .gte("started_at", startIso)
        .lte("started_at", endIso);
      return count ?? 0;
    },

    async getChildRecentMinuteRequestCount(childId: string, cutoffIso: string): Promise<number> {
      const { data: sessionRows } = await supabase
        .from("tutor_sessions")
        .select("id")
        .eq("child_id", childId)
        .gte("started_at", cutoffIso);

      return (sessionRows ?? []).length;
    },

    async getProviderDailySpendUsd(provider: AIProviderId, utcDateStr: string): Promise<number> {
      const { data } = await supabase
        .from("usage_costs")
        .select("cost")
        .eq("date", utcDateStr)
        .eq("provider", provider);

      return (data ?? []).reduce((sum, row) => sum + Number(row.cost ?? 0), 0);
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
      reason: "daily_child_limit" | "rate_limit" | "provider_spend_cap" | "circuit_breaker_open";
    }
> {
  const utcDateStr = params.now.toISOString().slice(0, 10);
  const minuteCutoff = new Date(params.now.getTime() - 60_000).toISOString();
  const dailyLimit = params.dailyChildLimit ?? TUTOR_DAILY_CHILD_LIMIT;
  const minuteLimit = params.rateLimitPerMinute ?? TUTOR_RATE_LIMIT_PER_MINUTE;
  const breaker = params.circuitBreaker ?? defaultProviderCircuitBreaker;

  const [dailyCount, recentMinuteCount, spendToday] = await Promise.all([
    params.limitStore.getChildDailyRequestCount(params.childId, utcDateStr),
    params.limitStore.getChildRecentMinuteRequestCount(params.childId, minuteCutoff),
    params.limitStore.getProviderDailySpendUsd(params.provider, utcDateStr),
  ]);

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
  if (cap > 0 && spendToday >= cap) {
    return { ok: false, reason: "provider_spend_cap" };
  }

  return { ok: true };
}
