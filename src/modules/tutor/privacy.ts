import "server-only";
import { randomUUID } from "node:crypto";
import type { TutorPresetMode } from "@/types/database.types";
import { TUTOR_MAX_FREE_TEXT_CHARS, TUTOR_MODES } from "./constants";
import {cleanGroundingText,type GroundingExcerpt,type TutorGrounding} from "./retrieval";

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
  grounding?: TutorGrounding;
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
  approvedExcerpts?: GroundingExcerpt[];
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
 * Generates a fresh random server-generated session UUID (`crypto.randomUUID`),
 * stored in `tutor_sessions` and never derived from child_id or lesson_id.
 */
export function createPseudonymousSessionId(): string {
  return `sess_${randomUUID()}`;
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

  if (params.lessonContext.grounding) {
    const excerpts=params.lessonContext.grounding.excerpts;
    if (params.sanitizedFreeText || params.request.freeText || params.request.questionId ||
      !["explain_simply","example"].includes(params.request.mode) || params.lessonContext.currentQuestionText ||
      !["grade_1","grade_2","grade_3"].includes(payload.gradeBand) || !["mathematics","english"].includes(payload.subject) ||
      !/^[a-f0-9]{32}$/.test(params.lessonContext.grounding.fingerprint) ||
      !cleanGroundingText(params.lessonContext.lessonTitle,120) || !cleanGroundingText(params.lessonContext.lessonExplanation,960) ||
      params.lessonContext.objectiveDescriptions.some(o=>!cleanGroundingText(o,320)) ||
      params.lessonContext.correctAnswer || !Array.isArray(excerpts) || excerpts.length<1 || excerpts.length>3 ||
      excerpts.some(e=>!e||!["Lesson explanation","Learning objective"].includes(e.label)||!cleanGroundingText(e.text,320)) ||
      !excerpts.some(e=>e.label==="Lesson explanation") || !excerpts.some(e=>e.label==="Learning objective")) {
      throw new PrivacyBoundaryError("Grounded tutor requires a bounded explanation-only preset and approved excerpts.");
    }
    // Explicit shape: internal lesson ids, content revisions, and retrieval
    // fingerprint are never part of the provider payload.
    payload.approvedExcerpts=excerpts.map(e=>({label:e.label,text:cleanGroundingText(e.text,320)!}));
    // Derive all duplicate educational fields from excerpts, never from a
    // caller-provided parallel summary. Grounded presets use fixed strings.
    payload.lessonTitle=cleanGroundingText(payload.lessonTitle,120)!;
    payload.lessonExplanation=payload.approvedExcerpts.filter(e=>e.label==="Lesson explanation").map(e=>e.text).join(" ");
    payload.objectiveDescriptions=payload.approvedExcerpts.filter(e=>e.label==="Learning objective").map(e=>e.text);
    payload.presetId=params.request.mode;
    payload.hintLevel=0;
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
    payload.approvedExcerpts ? "<approved_excerpts>"+JSON.stringify(payload.approvedExcerpts)+"</approved_excerpts>" : "",
    "<child_input>",
    `Preset Mode: ${payload.mode} (preset=${payload.presetId}, hintLevel=${payload.hintLevel})`,
    `Pseudonymous Session: ${payload.pseudonymousSessionId}`,
    payload.sanitizedFreeText ? `Child Note (untrusted data): ${payload.sanitizedFreeText}` : "",
    "</child_input>",
  ]
    .filter(Boolean)
    .join("\n");
}
