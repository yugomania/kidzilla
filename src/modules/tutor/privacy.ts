import type { TutorPresetMode } from "@/types/database.types";
import { TUTOR_MAX_FREE_TEXT_CHARS, TUTOR_MODES } from "./constants";

export class FreeTextDisabledError extends Error {
  constructor() {
    super("Free-text tutor input is disabled. Please pick one of the lesson preset buttons.");
    this.name = "FreeTextDisabledError";
  }
}

export class PrivacyBoundaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PrivacyBoundaryError";
  }
}

export interface ChildTutorRequest {
  childId: string;
  lessonId: string;
  mode: TutorPresetMode;
  presetId: string;
  hintLevel: number;
  questionId?: string;
  freeText?: string;
  hasAnsweredQuestion?: boolean;
}

export interface TutorLessonContextInput {
  gradeBand: string;
  subject: string;
  lessonTitle: string;
  lessonExplanation: string;
  objectiveDescriptions: string[];
  currentQuestionText: string | null;
  correctAnswer?: string | null;
}

export interface SanitizedTutorModelPayload {
  gradeBand: string;
  subject: string;
  lessonTitle: string;
  lessonExplanation: string;
  objectiveDescriptions: string[];
  currentQuestionText: string | null;
  mode: TutorPresetMode;
  presetId: string;
  hintLevel: number;
  pseudonymousSessionId: string;
  sanitizedFreeText?: string;
}

export const FORBIDDEN_TUTOR_PAYLOAD_KEYS = new Set([
  "childId",
  "child_id",
  "firstName",
  "first_name",
  "childName",
  "child_name",
  "name",
  "avatar",
  "parentId",
  "parent_id",
  "parentEmail",
  "parent_email",
  "email",
  "timezone",
  "phone",
  "address",
  "lessonId",
  "lesson_id",
  "questionId",
  "question_id",
]);

export function isFreeTextEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.TUTOR_FREE_TEXT_ENABLED === "true";
}

export function normalizePresetRequest(
  raw: ChildTutorRequest,
  env: Record<string, string | undefined> = process.env
): ChildTutorRequest & { trimmedFreeText?: string } {
  if (!TUTOR_MODES.includes(raw.mode)) {
    throw new PrivacyBoundaryError(`Unsupported tutor mode: ${String(raw.mode)}`);
  }

  const presetId = typeof raw.presetId === "string" ? raw.presetId.trim() : "";
  if (!presetId) {
    throw new PrivacyBoundaryError("presetId is required.");
  }

  const trimmedFreeText = typeof raw.freeText === "string" ? raw.freeText.trim() : "";
  if (trimmedFreeText.length > 0 && !isFreeTextEnabled(env)) {
    throw new FreeTextDisabledError();
  }

  return {
    childId: String(raw.childId).trim(),
    lessonId: String(raw.lessonId).trim(),
    mode: raw.mode,
    presetId,
    hintLevel: Math.max(0, Math.min(5, Math.floor(Number(raw.hintLevel) || 0))),
    questionId: raw.questionId ? String(raw.questionId).trim() : undefined,
    freeText: trimmedFreeText.length > 0 ? trimmedFreeText : undefined,
    hasAnsweredQuestion: Boolean(raw.hasAnsweredQuestion),
    trimmedFreeText: trimmedFreeText.length > 0 ? trimmedFreeText : undefined,
  };
}

/**
 * Generates an opaque, non-reversible pseudonymous session identifier per child + lesson + UTC day
 * so models never receive a persistent child ID or DB primary key.
 */
export function createPseudonymousSessionId(
  childId: string,
  lessonId: string,
  dateStr: string,
  salt = process.env.TUTOR_PSEUDONYM_SALT || "kidhubby-tutor-pseudonym-v1"
): string {
  const input = `${salt}:${childId}:${lessonId}:${dateStr}`;
  const mix32 = (seed: number, str: string): string => {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  };
  const partA = mix32(0x811c9dc5, input);
  const partB = mix32(0x9e3779b9, `${input}:b`);
  return `sess_${partA}${partB}`;
}

/**
 * Constructs the ONLY payload shape allowed to reach any external or local model.
 */
export function buildSanitizedModelPayload(params: {
  request: ChildTutorRequest;
  lessonContext: TutorLessonContextInput;
  pseudonymousSessionId: string;
  sanitizedFreeText?: string;
}): SanitizedTutorModelPayload {
  const payload: SanitizedTutorModelPayload = {
    gradeBand: String(params.lessonContext.gradeBand).trim(),
    subject: String(params.lessonContext.subject).trim(),
    lessonTitle: String(params.lessonContext.lessonTitle).trim(),
    lessonExplanation: String(params.lessonContext.lessonExplanation).trim(),
    objectiveDescriptions: params.lessonContext.objectiveDescriptions
      .map((d) => String(d).trim())
      .filter(Boolean),
    currentQuestionText: params.lessonContext.currentQuestionText
      ? String(params.lessonContext.currentQuestionText).trim()
      : null,
    mode: params.request.mode,
    presetId: params.request.presetId,
    hintLevel: params.request.hintLevel,
    pseudonymousSessionId: params.pseudonymousSessionId,
  };

  if (params.sanitizedFreeText && params.sanitizedFreeText.trim().length > 0) {
    payload.sanitizedFreeText = params.sanitizedFreeText.trim().slice(0, TUTOR_MAX_FREE_TEXT_CHARS);
  }

  for (const key of Object.keys(payload)) {
    if (FORBIDDEN_TUTOR_PAYLOAD_KEYS.has(key)) {
      throw new PrivacyBoundaryError(`Forbidden privacy key '${key}' in outbound tutor payload.`);
    }
  }

  return payload;
}

export function formatSanitizedUserMessage(payload: SanitizedTutorModelPayload): string {
  return [
    "<lesson_data>",
    `Grade Band: ${payload.gradeBand}`,
    `Subject: ${payload.subject}`,
    `Lesson: ${payload.lessonTitle}`,
    `Lesson Summary: ${payload.lessonExplanation}`,
    `Objectives: ${payload.objectiveDescriptions.join(" | ")}`,
    payload.currentQuestionText ? `Current Question: ${payload.currentQuestionText}` : "Current Question: (none)",
    "</lesson_data>",
    "<child_input>",
    `Preset Mode: ${payload.mode} (preset=${payload.presetId}, hintLevel=${payload.hintLevel})`,
    `Pseudonymous Session: ${payload.pseudonymousSessionId}`,
    payload.sanitizedFreeText ? `Child Note (untrusted data): ${payload.sanitizedFreeText}` : "",
    "</child_input>",
  ]
    .filter(Boolean)
    .join("\n");
}
