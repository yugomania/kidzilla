// Module: tutor
// Public interface for the AI Tutor Gateway and provider-agnostic AI scoring

export interface TutorMessageRequest {
  childId: string;
  lessonId: string;
  objectiveIds: string[];
  userQuery: string;
  contextText: string;
  gradeLevel: string;
}

export interface TutorMessageResponse {
  reply: string;
  suggestedFollowUps?: string[];
  tokensUsed?: number;
  modelUsed: string;
}

export interface TutorGatewayClient {
  sendHintRequest(req: TutorMessageRequest): Promise<TutorMessageResponse>;
}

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
 * Stub scoring provider used until an AI provider key is configured in Milestone 5.
 * Returns neutral scores clearly marked "unscored".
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

const defaultVideoScoringProvider = new StubVideoScoringProvider();

/**
 * Provider-agnostic entry point for scoring content candidates.
 * All AI scoring calls in the app must route through this Tutor Gateway boundary.
 */
export async function scoreVideoCandidate(
  req: VideoScoringRequest,
  provider: VideoScoringProvider = defaultVideoScoringProvider
): Promise<VideoScoringResult> {
  return provider.scoreVideo(req);
}

// ============================================================================
// Provider-Agnostic Draft Question Generation (Objective + Lesson Text Only)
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
      throw new Error(`Security boundary violation: child data field '${key}' is not allowed in question generation.`);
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
 * Deterministic stub provider used when GEMINI_API_KEY is not set.
 * Clearly marks output generationSource="stub", generationStatus="unscored".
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

/**
 * Optional server-only Gemini provider used only when GEMINI_API_KEY is configured.
 * Transmits strictly sanitized objective + lesson text, never child data.
 */
export class GeminiQuestionGenerationProvider implements QuestionGenerationProvider {
  readonly providerName = "gemini";

  constructor(
    private readonly apiKey: string,
    private readonly model = "gemini-2.0-flash",
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  async generateQuestions(req: QuestionGenerationRequest): Promise<QuestionGenerationResult> {
    if (typeof window !== "undefined") {
      throw new Error("GeminiQuestionGenerationProvider is server-only.");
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

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model
    )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    const res = await this.fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: systemPrompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini API request failed with HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "[]";
    const parsed = JSON.parse(rawText) as GeneratedDraftQuestion[];

    return {
      questions: Array.isArray(parsed) ? parsed.slice(0, safeReq.count) : [],
      generationSource: "ai",
      generationStatus: "scored",
      provider: this.providerName,
      modelUsed: this.model,
    };
  }
}

const defaultQuestionGenerationProvider = new StubQuestionGenerationProvider();

/**
 * Provider-agnostic entry point for batch draft question generation.
 * Uses Gemini only when server-side GEMINI_API_KEY is set and no custom provider is passed;
 * otherwise falls back cleanly to StubQuestionGenerationProvider.
 */
export async function generateDraftQuestionsForObjective(
  req: QuestionGenerationRequest,
  provider?: QuestionGenerationProvider
): Promise<QuestionGenerationResult> {
  const safeReq = buildQuestionGenerationPayload(req);

  if (provider) {
    return provider.generateQuestions(safeReq);
  }

  const serverGeminiKey =
    typeof window === "undefined" ? process.env.GEMINI_API_KEY?.trim() : undefined;

  if (serverGeminiKey) {
    const gemini = new GeminiQuestionGenerationProvider(serverGeminiKey);
    return gemini.generateQuestions(safeReq);
  }

  return defaultQuestionGenerationProvider.generateQuestions(safeReq);
}

export const TUTOR_MODULE = "tutor";
