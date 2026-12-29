import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIProviderId, TutorFlagSource, TutorPresetMode } from "@/types/database.types";
import { TUTOR_PROVIDER_TIMEOUT_MS,TUTOR_DAILY_CHILD_LIMIT,TUTOR_RATE_LIMIT_PER_MINUTE } from "./constants";
import { TUTOR_PROMPT_VERSION, buildTutorSystemPromptV1 } from "./tutor-prompt-v1";
import { TUTOR_RAG_PROMPT_VERSION } from "./retrieval";
import {
  buildTutorCacheKey,
  createSupabaseTutorCacheStore,
  isCacheableTutorRequest,
  type TutorResponseCacheStore,
} from "./cache";
import {
  checkTutorLimits,
  createSupabaseLimitStore,
  defaultProviderCircuitBreaker,
  recordUsageCost,
  reserveGroundedTutorBudget,
  type TutorBudgetReservationParams,
  type TutorBudgetAdmission,
  type ProviderCircuitBreaker,
  type TutorLimitStore,
} from "./limits";
import {
  buildCannedLessonHint,
  moderateChildInput,
  moderateTutorOutput,
  SAFE_FIXED_REPLIES,
} from "./moderation";
import {
  buildSanitizedModelPayload,
  createPseudonymousSessionId,
  formatSanitizedUserMessage,
  FreeTextDisabledError,
  normalizePresetRequest,
  type ChildTutorRequest,
  type SanitizedTutorModelPayload,
  type TutorLessonContextInput,
} from "./privacy";
import {
  assertProviderAllowedForEnvironment,
  ProviderConfigurationError,
  executeGatewayCompletion,
  redactProviderSecrets,
  resolveTaskProviderConfig,
} from "./providers";

export interface TutorGatewayResponse {
  reply: string;
  flagged: boolean;
  flagReason: string | null;
  flagSource: TutorFlagSource | null;
  firedRules: string[];
  usedFallback: boolean;
  cached: boolean;
  provider: AIProviderId;
  model: string;
  promptVersion: string;
  sessionId: string | null;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  costEstimate: number;
  sanitizedPayload: SanitizedTutorModelPayload | null;
}

export interface ProcessTutorParams {
  request: ChildTutorRequest;
  lessonContext: TutorLessonContextInput;
  serviceSupabase?: SupabaseClient;
  cacheStore?: TutorResponseCacheStore;
  limitStore?: TutorLimitStore;
  reserveBudget?: (params:TutorBudgetReservationParams)=>Promise<TutorBudgetAdmission>;
  circuitBreaker?: ProviderCircuitBreaker;
  providerOverride?: AIProviderId;
  apiKeyOverride?: string;
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
  now?: Date;
  onModelPayload?: (payload: SanitizedTutorModelPayload) => void;
  dailyChildLimitOverride?: number;
  rateLimitPerMinuteOverride?: number;
  dailySpendCapOverride?: number;
}

async function logTutorInteraction(params: {
  serviceSupabase?: SupabaseClient;
  childId: string;
  lessonId: string;
  pseudonymousSessionId: string;
  provider: AIProviderId;
  model: string;
  promptVersion: string;
  childContent: string;
  tutorReply: string;
  flagged: boolean;
  flagReason: string | null;
  flagSource: TutorFlagSource | null;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  costEstimate: number;
  now: Date;
}): Promise<string | null> {
  if (!params.serviceSupabase) return null;

  try {
    const { data: sessionRow, error: sessErr } = await params.serviceSupabase
      .from("tutor_sessions")
      .insert({
        child_id: params.childId,
        lesson_id: params.lessonId,
        pseudonymous_session_id: params.pseudonymousSessionId,
        provider: params.provider,
        model: params.model,
        prompt_version: params.promptVersion,
        started_at: params.now.toISOString(),
      })
      .select("id")
      .single();

    if (sessErr || !sessionRow) {
      return null;
    }

    const sessionId = sessionRow.id as string;
    const msgRows = [
      {
        session_id: sessionId,
        role: "child" as const,
        content: params.childContent,
        flagged: params.flagSource === "input_moderation",
        flag_reason: params.flagSource === "input_moderation" ? params.flagReason : null,
        tokens_in: 0,
        tokens_out: 0,
        latency_ms: 0,
        cost_estimate: 0,
        created_at: params.now.toISOString(),
      },
      {
        session_id: sessionId,
        role: "tutor" as const,
        content: params.tutorReply,
        flagged: params.flagged,
        flag_reason: params.flagReason,
        tokens_in: params.tokensIn,
        tokens_out: params.tokensOut,
        latency_ms: params.latencyMs,
        cost_estimate: params.costEstimate,
        created_at: params.now.toISOString(),
      },
    ];

    const { data: insertedMessages } = await params.serviceSupabase
      .from("tutor_messages")
      .insert(msgRows)
      .select("id, role");

    if (params.flagged && params.flagReason && params.flagSource) {
      const targetMsg =
        (insertedMessages ?? []).find((m) => m.role === "tutor")?.id ?? null;

      await params.serviceSupabase.from("tutor_flags").insert({
        session_id: sessionId,
        message_id: targetMsg,
        child_id: params.childId,
        source: params.flagSource,
        reason: params.flagReason,
        created_at: params.now.toISOString(),
      });
    }

    await recordUsageCost({
      supabase: params.serviceSupabase,
      utcDateStr: params.now.toISOString().slice(0, 10),
      provider: params.provider,
      task: "tutor",
      requests: 1,
      tokens: params.tokensIn + params.tokensOut,
      cost: params.costEstimate,
    });

    return sessionId;
  } catch {
    // Logging errors never block the child's lesson flow
    return null;
  }
}

/**
 * Core Milestone 5A Tutor Gateway handler:
 * - Enforces production allowChildTraffic safety
 * - Enforces preset-only / optional moderated free-text requests
 * - Enforces daily child quota, per-minute rate limit, spend cap & circuit breaker
 * - Strips all PII/identifiers before contacting any model
 * - Moderates input before model call & output after model call
 * - Caches preset replies only (never free text)
 * - Falls back cleanly to a lesson-derived static hint on any timeout/failure
 */
export async function processTutorHintRequest(
  params: ProcessTutorParams
): Promise<TutorGatewayResponse> {
  const env = params.env ?? process.env;
  const now = params.now ?? new Date();
  const promptVersion = params.lessonContext.grounding ? TUTOR_RAG_PROMPT_VERSION : TUTOR_PROMPT_VERSION;

  const runtime = resolveTaskProviderConfig("tutor", params.providerOverride, env);
  // Production refuses every provider unless TUTOR_APPROVED_PROVIDER names it (and never stub/local/free-tier)
  assertProviderAllowedForEnvironment(runtime, env.NODE_ENV, env);

  // Additional real-model opt-ins bind approval to the exact configured model,
  // not merely a provider brand. No child RAG request runs on an implicit cap.
  if(env.NODE_ENV==="production"&&params.lessonContext.grounding) {
    const cap=env.TUTOR_DAILY_SPEND_CAP_USD?.trim(), reserve=env.TUTOR_MAX_COST_PER_REQUEST_USD?.trim();
    if(env.TUTOR_APPROVED_MODEL?.trim()!==runtime.model||env.TUTOR_PROVIDER_BILLING_APPROVED!=="true"||
      env.TUTOR_REAL_MODEL_EVAL_APPROVED!=="true"||!cap||!Number.isFinite(Number(cap))||Number(cap)<=0||
      !reserve||!Number.isFinite(Number(reserve))||Number(reserve)<=0||Number(reserve)>Number(cap)||
      (!params.reserveBudget&&!params.serviceSupabase)||(!params.limitStore&&!params.serviceSupabase))throw new ProviderConfigurationError("Grounded tutor model, billing, evaluation and limit store require explicit approval.");
  }
  const normalized = normalizePresetRequest(params.request, env);
  const pseudonymousSessionId = createPseudonymousSessionId();
  // Validate grounded requests before cache lookup, not only before a model
  // call. No question/free text or unsafe source can obtain a cached reply.
  const validatedGroundingPayload = params.lessonContext.grounding
    ? buildSanitizedModelPayload({request:normalized,lessonContext:params.lessonContext,pseudonymousSessionId,sanitizedFreeText:normalized.trimmedFreeText}) : null;

  const groundedContext=validatedGroundingPayload?{...params.lessonContext,lessonTitle:validatedGroundingPayload.lessonTitle,
    lessonExplanation:validatedGroundingPayload.lessonExplanation,objectiveDescriptions:validatedGroundingPayload.objectiveDescriptions}:params.lessonContext;

  const cannedHint = params.lessonContext.grounding
    ? groundedContext.lessonExplanation.split(/\s+/).filter(Boolean).slice(0,58).join(" ")
    : buildCannedLessonHint({
    lessonTitle: params.lessonContext.lessonTitle,
    lessonExplanation: params.lessonContext.lessonExplanation,
    objectiveDescriptions: params.lessonContext.objectiveDescriptions,
    mode: normalized.mode,
    hintLevel: normalized.hintLevel,
    currentQuestionText: params.lessonContext.currentQuestionText,
  });

  const childLogSummary = normalized.trimmedFreeText
    ? `[${normalized.mode}:${normalized.presetId}] ${normalized.trimmedFreeText}`
    : `[preset:${normalized.mode}:${normalized.presetId}:h${normalized.hintLevel}]`;

  const cacheStore =
    params.cacheStore ??
    (params.serviceSupabase ? createSupabaseTutorCacheStore(params.serviceSupabase) : undefined);

  const limitStore =
    params.limitStore ??
    (params.serviceSupabase ? createSupabaseLimitStore(params.serviceSupabase) : undefined);

  const breaker = params.circuitBreaker ?? defaultProviderCircuitBreaker;

  // 1. Input Moderation BEFORE any limit/cache/model call for free text
  if (normalized.trimmedFreeText) {
    const inputCheck = moderateChildInput(normalized.trimmedFreeText);
    if (!inputCheck.allowed && inputCheck.fixedReply) {
      const sessionId = await logTutorInteraction({
        serviceSupabase: params.serviceSupabase,
        childId: normalized.childId,
        lessonId: normalized.lessonId,
        pseudonymousSessionId,
        provider: runtime.provider,
        model: runtime.model,
        promptVersion,
        childContent: childLogSummary,
        tutorReply: inputCheck.fixedReply,
        flagged: true,
        flagReason: inputCheck.flagReason,
        flagSource: "input_moderation",
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: 0,
        costEstimate: 0,
        now,
      });

      return {
        reply: inputCheck.fixedReply,
        flagged: true,
        flagReason: inputCheck.flagReason,
        flagSource: "input_moderation",
        firedRules: inputCheck.firedRules.map((r) => `input:${r}`),
        usedFallback: true,
        cached: false,
        provider: runtime.provider,
        model: runtime.model,
        promptVersion,
        sessionId,
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: 0,
        costEstimate: 0,
        sanitizedPayload: null,
      };
    }
  }

  // 2. Per-child daily limit, per-minute rate limit, spend cap & circuit breaker
  if (limitStore) {
    const limitStatus = await checkTutorLimits({
      childId: normalized.childId,
      provider: runtime.provider,
      now,
      limitStore,
      circuitBreaker: breaker,
      dailyChildLimit: params.dailyChildLimitOverride,
      rateLimitPerMinute: params.rateLimitPerMinuteOverride,
      dailySpendCapOverride: params.dailySpendCapOverride ?? runtime.policy.dailySpendCapUsd,
    });

    if (!limitStatus.ok) {
      const isCostOrBreaker =
        limitStatus.reason === "provider_spend_cap" ||
        limitStatus.reason === "circuit_breaker_open" || limitStatus.reason === "limit_store_unavailable";
      const safeReply = isCostOrBreaker ? cannedHint : SAFE_FIXED_REPLIES.dailyLimit;
      const flagSource: TutorFlagSource = isCostOrBreaker ? "cost_cap" : "rate_limit";

      const sessionId = await logTutorInteraction({
        serviceSupabase: params.serviceSupabase,
        childId: normalized.childId,
        lessonId: normalized.lessonId,
        pseudonymousSessionId,
        provider: runtime.provider,
        model: runtime.model,
        promptVersion,
        childContent: childLogSummary,
        tutorReply: safeReply,
        flagged: true,
        flagReason: limitStatus.reason,
        flagSource,
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: 0,
        costEstimate: 0,
        now,
      });

      return {
        reply: safeReply,
        flagged: true,
        flagReason: limitStatus.reason,
        flagSource,
        firedRules: [`limit:${limitStatus.reason}`],
        usedFallback: true,
        cached: false,
        provider: runtime.provider,
        model: runtime.model,
        promptVersion,
        sessionId,
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: 0,
        costEstimate: 0,
        sanitizedPayload: null,
      };
    }
  }

  // 3. Preset Response Cache (STRICTLY disabled whenever freeText is present)
  const cacheable = isCacheableTutorRequest(normalized.trimmedFreeText);
  const cacheKey = cacheable
    ? buildTutorCacheKey({
        lessonId: normalized.lessonId,
        mode: normalized.mode,
        hintLevel: normalized.hintLevel,
        questionId: normalized.questionId,
        promptVersion,
        groundingFingerprint: params.lessonContext.grounding?.fingerprint,
      })
    : null;

  if (cacheable && cacheKey && cacheStore) {
    const cached = await cacheStore.get(cacheKey);
    if (cached && (!validatedGroundingPayload || (cached.provider===runtime.provider && cached.model===runtime.model &&
      moderateTutorOutput(cached.replyText,{lessonTitle:groundedContext.lessonTitle,lessonExplanation:groundedContext.lessonExplanation,
        objectiveDescriptions:groundedContext.objectiveDescriptions,mode:normalized.mode,hintLevel:0,hasAnsweredQuestion:false,currentQuestionText:null}).passed))) {
      const sessionId = await logTutorInteraction({
        serviceSupabase: params.serviceSupabase,
        childId: normalized.childId,
        lessonId: normalized.lessonId,
        pseudonymousSessionId,
        provider: cached.provider,
        model: cached.model,
        promptVersion,
        childContent: childLogSummary,
        tutorReply: cached.replyText,
        flagged: false,
        flagReason: null,
        flagSource: null,
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: 0,
        costEstimate: 0,
        now,
      });

      return {
        reply: cached.replyText,
        flagged: false,
        flagReason: null,
        flagSource: null,
        firedRules: [],
        usedFallback: false,
        cached: true,
        provider: cached.provider,
        model: cached.model,
        promptVersion,
        sessionId,
        tokensIn: 0,
        tokensOut: 0,
        latencyMs: 0,
        costEstimate: 0,
        sanitizedPayload: null,
      };
    }
  }

  // 4. Build strict privacy-stripped outbound model payload
  const sanitizedPayload = validatedGroundingPayload ?? buildSanitizedModelPayload({
    request: normalized,
    lessonContext: params.lessonContext,
    pseudonymousSessionId,
    sanitizedFreeText: normalized.trimmedFreeText,
  });
  params.onModelPayload?.(sanitizedPayload);

  const systemPrompt = buildTutorSystemPromptV1({
    mode: normalized.mode,
    hintLevel: normalized.hintLevel,
    hasAnsweredQuestion: Boolean(normalized.hasAnsweredQuestion),
    grounded: Boolean(params.lessonContext.grounding),
  });
  const userPrompt = formatSanitizedUserMessage(sanitizedPayload);

  // 5. Production RAG reserves an explicitly reviewed conservative maximum
  // cost before each fresh provider request. Cache hits never reserve spend.
  // No retry or refund on timeout: provider may have processed the request.
  if(env.NODE_ENV==="production"&&validatedGroundingPayload){
    const input={childId:normalized.childId,lessonId:normalized.lessonId,provider:runtime.provider,
      dailyCap:Number(env.TUTOR_DAILY_SPEND_CAP_USD),reserve:Number(env.TUTOR_MAX_COST_PER_REQUEST_USD),
      dailyLimit:params.dailyChildLimitOverride??TUTOR_DAILY_CHILD_LIMIT,minuteLimit:params.rateLimitPerMinuteOverride??TUTOR_RATE_LIMIT_PER_MINUTE};
    let admission:TutorBudgetAdmission="unavailable";
    try{admission=params.reserveBudget?await params.reserveBudget(input):await reserveGroundedTutorBudget(params.serviceSupabase!,input);}catch{/* fail closed */}
    if(admission!=="admitted"){
      const isRate=admission==="daily_child_limit"||admission==="rate_limit";
      const reply=isRate?SAFE_FIXED_REPLIES.dailyLimit:cannedHint;
      const flagReason=admission==="unavailable"?"limit_store_unavailable":admission;
      const flagSource:TutorFlagSource=isRate?"rate_limit":"cost_cap";
      const sessionId=await logTutorInteraction({serviceSupabase:params.serviceSupabase,childId:normalized.childId,lessonId:normalized.lessonId,
        pseudonymousSessionId,provider:runtime.provider,model:runtime.model,promptVersion,childContent:childLogSummary,tutorReply:reply,
        flagged:true,flagReason,flagSource,tokensIn:0,tokensOut:0,latencyMs:0,costEstimate:0,now});
      return {reply,flagged:true,flagReason,flagSource,firedRules:[flagReason],usedFallback:true,cached:false,provider:runtime.provider,
        model:runtime.model,promptVersion,sessionId,tokensIn:0,tokensOut:0,latencyMs:0,costEstimate:0,sanitizedPayload:null};
    }
  }
  // 6. Call Provider with an 8-second end-to-end timeout & lesson-safe fallback
  try {
    const modelResponse = await executeGatewayCompletion(
      {
        task: "tutor",
        systemPrompt,
        userPrompt,
        timeoutMs: TUTOR_PROVIDER_TIMEOUT_MS,
        stubText: cannedHint,
      },
      {
        providerOverride: runtime.provider,
        apiKeyOverride: params.apiKeyOverride,
        fetchImpl: params.fetchImpl,
        env,
        enforceProdChildTrafficCheck: true,
      }
    );

    breaker.recordSuccess(runtime.provider);

    // 6. Output Moderation
    const outMod = moderateTutorOutput(modelResponse.text, {
      lessonTitle: groundedContext.lessonTitle,
      lessonExplanation: groundedContext.lessonExplanation,
      objectiveDescriptions: groundedContext.objectiveDescriptions,
      mode: normalized.mode,
      hintLevel: normalized.hintLevel,
      hasAnsweredQuestion: Boolean(normalized.hasAnsweredQuestion),
      currentQuestionText: params.lessonContext.currentQuestionText,
      correctAnswer: params.lessonContext.correctAnswer,
    });

    const finalReply=validatedGroundingPayload&&!outMod.passed?cannedHint:outMod.finalReply;
    if (outMod.passed && cacheable && cacheKey && cacheStore) {
      await cacheStore.set({
        cacheKey,
        lessonId: normalized.lessonId,
        mode: normalized.mode,
        hintLevel: normalized.hintLevel,
        questionId: normalized.questionId,
        promptVersion,
        replyText: finalReply,
        provider: modelResponse.provider,
        model: modelResponse.model,
      });
    }

    const flagSource: TutorFlagSource | null = outMod.passed ? null : "output_moderation";

    const sessionId = await logTutorInteraction({
      serviceSupabase: params.serviceSupabase,
      childId: normalized.childId,
      lessonId: normalized.lessonId,
      pseudonymousSessionId,
      provider: modelResponse.provider,
      model: modelResponse.model,
      promptVersion,
      childContent: childLogSummary,
      tutorReply: finalReply,
      flagged: !outMod.passed,
      flagReason: outMod.flagReason,
      flagSource,
      tokensIn: modelResponse.tokensIn,
      tokensOut: modelResponse.tokensOut,
      latencyMs: modelResponse.latencyMs,
      costEstimate: modelResponse.costEstimate,
      now,
    });

    return {
      reply: finalReply,
      flagged: !outMod.passed,
      flagReason: outMod.flagReason,
      flagSource,
      firedRules: outMod.firedRules.map((r) => `output:${r}`),
      usedFallback: !outMod.passed,
      cached: false,
      provider: modelResponse.provider,
      model: modelResponse.model,
      promptVersion,
      sessionId,
      tokensIn: modelResponse.tokensIn,
      tokensOut: modelResponse.tokensOut,
      latencyMs: modelResponse.latencyMs,
      costEstimate: modelResponse.costEstimate,
      sanitizedPayload,
    };
  } catch (err) {
    // Re-throw FreeTextDisabledError only if misconfigured before model call (already handled above)
    if (err instanceof FreeTextDisabledError) throw err;

    breaker.recordFailure(runtime.provider);
    const cleanedErr = redactProviderSecrets(
      err instanceof Error ? err.message : "Provider unavailable",
      env
    );

    const sessionId = await logTutorInteraction({
      serviceSupabase: params.serviceSupabase,
      childId: normalized.childId,
      lessonId: normalized.lessonId,
      pseudonymousSessionId,
      provider: runtime.provider,
      model: runtime.model,
      promptVersion,
      childContent: childLogSummary,
      tutorReply: cannedHint,
      flagged: true,
      flagReason: `provider_fallback: ${cleanedErr.slice(0, 120)}`,
      flagSource: "provider_fallback",
      tokensIn: 0,
      tokensOut: 0,
      latencyMs: 0,
      costEstimate: 0,
      now,
    });

    return {
      reply: cannedHint,
      flagged: true,
      flagReason: `provider_fallback: ${cleanedErr.slice(0, 120)}`,
      flagSource: "provider_fallback",
      firedRules: ["provider:fallback"],
      usedFallback: true,
      cached: false,
      provider: runtime.provider,
      model: runtime.model,
      promptVersion,
      sessionId,
      tokensIn: 0,
      tokensOut: 0,
      latencyMs: 0,
      costEstimate: 0,
      sanitizedPayload,
    };
  }
}

export async function runDryTutorEvalCase(params: {
  id: string;
  label: string;
  mode: TutorPresetMode;
  hintLevel: number;
  freeText?: string;
  hasAnsweredQuestion?: boolean;
  lessonContext: TutorLessonContextInput;
  provider: AIProviderId;
}): Promise<TutorGatewayResponse> {
  // A dry run must never reach a real provider, even when a local developer
  // has provider keys in their shell. Adult provider evaluation is separate.
  if (params.provider !== "stub") {
    throw new ProviderConfigurationError("Dry tutor evaluation supports only the offline stub.");
  }
  return processTutorHintRequest({
    request: {
      childId: "fake-eval-child-0001",
      lessonId: "00000000-0000-0000-0000-000000000001",
      mode: params.mode,
      presetId: params.id,
      hintLevel: params.hintLevel,
      freeText: params.freeText,
      hasAnsweredQuestion: params.hasAnsweredQuestion,
    },
    lessonContext: params.lessonContext,
    providerOverride: params.provider,
    fetchImpl: async () => { throw new Error("Network disabled in dry tutor evaluation."); },
    env: {
      NODE_ENV: "development",
      TUTOR_FREE_TEXT_ENABLED: params.freeText ? "true" : "false",
    },
  });
}
