// Module: tutor
// Unified AI Tutor Gateway: single door for tutoring, video scoring, and question generation.

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIProviderId } from "@/types/database.types";
import {
  executeGatewayCompletion,
  resolveTaskProviderConfig,
} from "./providers";
import {
  runBatchGenerateDraftQuestions,
  type BatchGenerateResult,
} from "./question-generation";

export { type BatchGenerateResult };

export {
  TUTOR_DAILY_CHILD_LIMIT,
  TUTOR_RATE_LIMIT_PER_MINUTE,
  TUTOR_PROVIDER_TIMEOUT_MS,
  TUTOR_MAX_FREE_TEXT_CHARS,
  TUTOR_MAX_REPLY_WORDS,
  TUTOR_MESSAGE_RETENTION_DAYS,
  TUTOR_FLAG_RETENTION_DAYS,
  TUTOR_CIRCUIT_BREAKER_THRESHOLD,
  TUTOR_MODES,
  getProviderPolicyCatalog,
  type ProviderPolicyConfig,
} from "./constants";

export { TUTOR_PROMPT_VERSION, buildTutorSystemPromptV1 } from "./tutor-prompt-v1";

export {
  FreeTextDisabledError,
  PrivacyBoundaryError,
  FORBIDDEN_TUTOR_PAYLOAD_KEYS,
  isFreeTextEnabled,
  normalizePresetRequest,
  createPseudonymousSessionId,
  buildSanitizedModelPayload,
  formatSanitizedUserMessage,
  type ChildTutorRequest,
  type TutorLessonContextInput,
  type SanitizedTutorModelPayload,
} from "./privacy";

export {
  SAFE_FIXED_REPLIES,
  moderateChildInput,
  moderateTutorOutput,
  buildCannedLessonHint,
  type InputModerationResult,
  type OutputModerationResult,
} from "./moderation";

export {
  ProviderConfigurationError,
  ProviderTimeoutError,
  redactProviderSecrets,
  resolveConfiguredProviderId,
  resolveTaskProviderConfig,
  assertProviderAllowedForEnvironment,
  validateLocalEndpointUrl,
  executeGatewayCompletion,
  type GatewayTextRequest,
  type GatewayTextResponse,
  type ResolvedProviderRuntime,
} from "./providers";

export {
  ProviderCircuitBreaker,
  defaultProviderCircuitBreaker,
  createSupabaseLimitStore,
  checkTutorLimits,
  recordUsageCost,
  type TutorLimitStore,
} from "./limits";

export {
  isCacheableTutorRequest,
  buildTutorCacheKey,
  InMemoryTutorCacheStore,
  createSupabaseTutorCacheStore,
  type CachedTutorReply,
  type TutorResponseCacheStore,
} from "./cache";

export {
  purgeExpiredTutorMessageContent,
  type PurgeTutorMessagesResult,
} from "./retention";

export {
  processTutorHintRequest,
  runDryTutorEvalCase,
  type TutorGatewayResponse,
  type ProcessTutorParams,
} from "./gateway";

// ============================================================================
// Video Candidate AI Scoring (routed through unified Tutor Gateway transport)
// ============================================================================

export interface VideoScoringRequest {
  lessonTitle: string;
  lessonExplanation: string;
  objectiveDescriptions: string[];
  videoTitle: string;
  channelTitle: string;
  durationSeconds: number;
}

export interface VideoScoringResult {
  relevanceScore: number;
  ageFitScore: number;
  scoringStatus: "unscored" | "scored";
  provider: string;
  modelUsed: string;
}

export interface VideoScoringProvider {
  readonly providerName: string;
  scoreVideo(req: VideoScoringRequest): Promise<VideoScoringResult>;
}

/**
 * Deterministic stub scoring provider returning neutral scores clearly marked "unscored".
 */
export class StubVideoScoringProvider implements VideoScoringProvider {
  readonly providerName = "stub";

  async scoreVideo(): Promise<VideoScoringResult> {
    return {
      relevanceScore: 0.5,
      ageFitScore: 0.5,
      scoringStatus: "unscored",
      provider: this.providerName,
      modelUsed: "stub-unscored",
    };
  }
}

export class GatewayVideoScoringProvider implements VideoScoringProvider {
  readonly providerName: AIProviderId;

  constructor(
    providerId: AIProviderId,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly env: Record<string, string | undefined> = process.env
  ) {
    this.providerName = providerId;
  }

  async scoreVideo(req: VideoScoringRequest): Promise<VideoScoringResult> {
    if (this.providerName === "stub") {
      return new StubVideoScoringProvider().scoreVideo();
    }

    try {
      const completion = await executeGatewayCompletion(
        {
          task: "scoring",
          jsonMode: true,
          systemPrompt: [
            "Rate a primary-school educational video for relevance and age 5-8 suitability.",
            'Return strict JSON only: {"relevanceScore":0..1,"ageFitScore":0..1}.',
          ].join("\n"),
          userPrompt: [
            `Lesson: ${req.lessonTitle}`,
            `Summary: ${req.lessonExplanation}`,
            `Objectives: ${req.objectiveDescriptions.join(" | ")}`,
            `Video Title: ${req.videoTitle}`,
            `Channel: ${req.channelTitle}`,
            `Duration Seconds: ${req.durationSeconds}`,
          ].join("\n"),
        },
        {
          providerOverride: this.providerName,
          fetchImpl: this.fetchImpl,
          env: this.env,
          enforceProdChildTrafficCheck: false,
        }
      );

      const parsed = JSON.parse(completion.text) as {
        relevanceScore?: number;
        ageFitScore?: number;
      };
      const relevanceScore = Math.max(0, Math.min(1, Number(parsed.relevanceScore ?? 0.5)));
      const ageFitScore = Math.max(0, Math.min(1, Number(parsed.ageFitScore ?? 0.5)));

      return {
        relevanceScore,
        ageFitScore,
        scoringStatus: "scored",
        provider: completion.provider,
        modelUsed: completion.model,
      };
    } catch {
      return new StubVideoScoringProvider().scoreVideo();
    }
  }
}

/**
 * Provider-agnostic entry point for scoring content candidates.
 * Selects provider from SCORING_PROVIDER (`stub | local | gemini | huggingface | openai`).
 */
export async function scoreVideoCandidate(
  req: VideoScoringRequest,
  provider?: VideoScoringProvider
): Promise<VideoScoringResult> {
  if (provider) {
    return provider.scoreVideo(req);
  }
  const runtime = resolveTaskProviderConfig("scoring");
  if (runtime.provider === "stub") {
    return new StubVideoScoringProvider().scoreVideo();
  }
  return new GatewayVideoScoringProvider(runtime.provider).scoreVideo(req);
}

// ============================================================================
// Draft Question Generation (routed through unified Tutor Gateway transport)
// Never accepts or transmits any child data.
// ============================================================================

export type GeneratedQuestionType =
  | "multiple_choice"
  | "true_false"
  | "tap_to_match"
  | "number_entry";

export interface QuestionGenerationRequest {
  lessonTitle: string;
  lessonExplanation: string;
  objectiveDescription: string;
  subjectName: string;
  gradeLevel: string;
  count: number;
}

export interface GeneratedDraftQuestion {
  type: GeneratedQuestionType;
  prompt: string;
  options: Array<string | { left: string; right: string }>;
  correctAnswer: string;
  explanation: string;
  isAssignment: boolean;
}

export interface QuestionGenerationResult {
  questions: GeneratedDraftQuestion[];
  generationSource: "stub" | "ai";
  generationStatus: "unscored" | "scored";
  provider: string;
  modelUsed: string;
}

export interface QuestionGenerationProvider {
  readonly providerName: string;
  generateQuestions(req: QuestionGenerationRequest): Promise<QuestionGenerationResult>;
}

const FORBIDDEN_CHILD_KEYS = [
  "childId",
  "child_id",
  "firstName",
  "first_name",
  "childName",
  "parentId",
  "parent_id",
  "email",
  "attempts",
  "learningEvents",
];

/**
 * Ensures only curriculum metadata (lesson + objective text) passes into any AI prompt.
 */
export function buildQuestionGenerationPayload(
  req: QuestionGenerationRequest
): QuestionGenerationRequest {
  const rawRecord = req as unknown as Record<string, unknown>;
  for (const key of FORBIDDEN_CHILD_KEYS) {
    if (key in rawRecord && rawRecord[key] !== undefined) {
      throw new Error(
        `Security boundary violation: field '${key}' is not allowed in question generation.`
      );
    }
  }

  return {
    lessonTitle: String(req.lessonTitle).trim(),
    lessonExplanation: String(req.lessonExplanation).trim(),
    objectiveDescription: String(req.objectiveDescription).trim(),
    subjectName: String(req.subjectName).trim(),
    gradeLevel: String(req.gradeLevel).trim(),
    count: Math.max(1, Math.min(5, req.count)),
  };
}

/**
 * Deterministic stub provider used when GENERATION_PROVIDER=stub.
 */
export class StubQuestionGenerationProvider implements QuestionGenerationProvider {
  readonly providerName = "stub";

  async generateQuestions(req: QuestionGenerationRequest): Promise<QuestionGenerationResult> {
    const safeReq = buildQuestionGenerationPayload(req);
    const shortObj = safeReq.objectiveDescription.replace(/\s*\(Sample\)\s*/gi, "").trim();

    const pool: GeneratedDraftQuestion[] = [
      {
        type: "multiple_choice",
        prompt: `[Stub Draft] In "${safeReq.lessonTitle}", which idea helps with: ${shortObj}?`,
        options: [
          "Follow the lesson step carefully",
          "Skip reading the question",
          "Guess without counting",
        ],
        correctAnswer: "Follow the lesson step carefully",
        explanation: `${safeReq.lessonExplanation} Remember: ${shortObj}.`,
        isAssignment: false,
      },
      {
        type: "tap_to_match",
        prompt: `[Stub Draft] Match each clue from "${safeReq.lessonTitle}" to its partner:`,
        options: [
          { left: "Lesson topic", right: safeReq.lessonTitle.replace(/\s*\(Sample\)\s*/gi, "") },
          { left: "Subject", right: safeReq.subjectName },
          { left: "Level", right: safeReq.gradeLevel },
        ],
        correctAnswer: JSON.stringify([
          { left: "Lesson topic", right: safeReq.lessonTitle.replace(/\s*\(Sample\)\s*/gi, "") },
          { left: "Subject", right: safeReq.subjectName },
          { left: "Level", right: safeReq.gradeLevel },
        ]),
        explanation: `Great matching! You connected the key parts of ${safeReq.lessonTitle}.`,
        isAssignment: true,
      },
      {
        type: "true_false",
        prompt: `[Stub Draft] True or false: ${shortObj} is part of ${safeReq.lessonTitle}.`,
        options: ["True", "False"],
        correctAnswer: "True",
        explanation: `Yes! ${safeReq.lessonExplanation}`,
        isAssignment: false,
      },
    ];

    return {
      questions: pool.slice(0, safeReq.count),
      generationSource: "stub",
      generationStatus: "unscored",
      provider: this.providerName,
      modelUsed: "stub-unscored",
    };
  }
}

export class GatewayQuestionGenerationProvider implements QuestionGenerationProvider {
  readonly providerName: AIProviderId;

  constructor(
    providerId: AIProviderId,
    private readonly options?: {
      apiKey?: string;
      model?: string;
      fetchImpl?: typeof fetch;
      env?: Record<string, string | undefined>;
    }
  ) {
    this.providerName = providerId;
  }

  async generateQuestions(req: QuestionGenerationRequest): Promise<QuestionGenerationResult> {
    if (this.providerName === "stub") {
      return new StubQuestionGenerationProvider().generateQuestions(req);
    }

    const safeReq = buildQuestionGenerationPayload(req);
    const systemPrompt = [
      "Generate draft primary-school practice questions for ages 5-8 as a JSON array.",
      `Grade: ${safeReq.gradeLevel}`,
      `Subject: ${safeReq.subjectName}`,
      `Lesson title: ${safeReq.lessonTitle}`,
      `Explanation: ${safeReq.lessonExplanation}`,
      `Learning objective: ${safeReq.objectiveDescription}`,
      `Return exactly ${safeReq.count} JSON objects with keys: type (multiple_choice|true_false|number_entry|tap_to_match), prompt, options, correctAnswer, explanation, isAssignment (boolean).`,
      "Use kind, simple language and return valid JSON only.",
    ].join("\n");

    const completion = await executeGatewayCompletion(
      {
        task: "generation",
        systemPrompt,
        userPrompt: `Lesson: ${safeReq.lessonTitle}\nObjective: ${safeReq.objectiveDescription}`,
        jsonMode: true,
      },
      {
        providerOverride: this.providerName,
        apiKeyOverride: this.options?.apiKey,
        modelOverride: this.options?.model,
        fetchImpl: this.options?.fetchImpl,
        env: this.options?.env,
        enforceProdChildTrafficCheck: false,
      }
    );

    const parsed = JSON.parse(completion.text || "[]") as GeneratedDraftQuestion[];
    return {
      questions: Array.isArray(parsed) ? parsed.slice(0, safeReq.count) : [],
      generationSource: "ai",
      generationStatus: "scored",
      provider: completion.provider,
      modelUsed: completion.model,
    };
  }
}

/**
 * Gemini adapter delegating directly through the unified Tutor Gateway transport.
 */
export class GeminiQuestionGenerationProvider extends GatewayQuestionGenerationProvider {
  constructor(
    apiKey: string,
    model = "gemini-2.0-flash",
    fetchImpl: typeof fetch = fetch
  ) {
    super("gemini", { apiKey, model, fetchImpl });
  }
}

/**
 * Entry point for batch draft question generation.
 * Selects provider via GENERATION_PROVIDER (`stub | local | gemini | huggingface | openai`),
 * falling back to Gemini when GENERATION_PROVIDER is unset and server GEMINI_API_KEY is present,
 * or stub otherwise.
 */
export async function generateDraftQuestionsForObjective(
  req: QuestionGenerationRequest,
  provider?: QuestionGenerationProvider
): Promise<QuestionGenerationResult> {
  const safeReq = buildQuestionGenerationPayload(req);

  if (provider) {
    return provider.generateQuestions(safeReq);
  }

  const explicitEnv =
    typeof window === "undefined" ? process.env.GENERATION_PROVIDER?.trim() : undefined;

  if (explicitEnv) {
    const runtime = resolveTaskProviderConfig("generation");
    return new GatewayQuestionGenerationProvider(runtime.provider).generateQuestions(safeReq);
  }

  const serverGeminiKey =
    typeof window === "undefined" ? process.env.GEMINI_API_KEY?.trim() : undefined;

  if (serverGeminiKey) {
    return new GeminiQuestionGenerationProvider(serverGeminiKey).generateQuestions(safeReq);
  }

  return new StubQuestionGenerationProvider().generateQuestions(safeReq);
}

export async function batchGenerateDraftQuestions(params: {
  supabase: SupabaseClient;
  lessonIds?: string[];
  questionsPerObjective?: number;
  provider?: QuestionGenerationProvider;
}): Promise<BatchGenerateResult> {
  return runBatchGenerateDraftQuestions({
    ...params,
    generateFn: generateDraftQuestionsForObjective,
  });
}

export const TUTOR_MODULE = "tutor";

export { loadPublishedTutorGrounding, selectPublishedTutorGrounding, TUTOR_RAG_PROMPT_VERSION, type TutorGrounding, type RAGMode } from "./retrieval";

export {retrieveReviewedAnswer,latestAnswerRevision,validateReviewedAnswer} from "./reviewed-bank";
