// Module: assessment
// Public interface for questions, evaluation, filtering approved questions, and recording attempts

import type { SupabaseClient } from "@supabase/supabase-js";
import { updateObjectiveMasteryAndProposeLevel } from "./mastery";

export type QuestionType = "multiple_choice" | "true_false" | "tap_to_match" | "number_entry";
export type QuestionStatus = "draft" | "approved" | "rejected";

export interface TapToMatchPair {
  left: string;
  right: string;
}

export interface Question {
  id: string;
  lessonId: string;
  objectiveId?: string;
  type: QuestionType;
  prompt: string;
  options: Array<string | TapToMatchPair>;
  correctAnswer: string;
  explanation: string;
  isAssignment: boolean;
  status?: QuestionStatus;
  rejectionReason?: string | null;
  generationSource?: "manual" | "stub" | "ai";
  generationStatus?: "unscored" | "scored";
  orderIndex: number;
}

export interface QuestionAttemptResult {
  questionId: string;
  childId: string;
  lessonId: string;
  givenAnswer: string;
  isCorrect: boolean;
  explanation: string;
}

/**
 * Filters a question list so only approved questions are ever shown to children.
 */
export function filterApprovedQuestions<T extends { status?: QuestionStatus }>(
  questions: ReadonlyArray<T>
): T[] {
  return questions.filter((q) => q.status === "approved");
}

/**
 * Parses tap_to_match pairs from stored JSONB options, a JSON string, or a key->value map.
 */
export function parseTapToMatchPairs(raw: unknown): TapToMatchPair[] {
  let value = raw;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
      value = JSON.parse(trimmed);
    } catch {
      return trimmed
        .split(";")
        .map((segment) => {
          const [left, right] = segment.split(/->|=/);
          if (!left || !right) return null;
          return { left: left.trim(), right: right.trim() };
        })
        .filter((p): p is TapToMatchPair => p !== null);
    }
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") {
          const [left, right] = item.split(/->|=/);
          if (!left || !right) return null;
          return { left: left.trim(), right: right.trim() };
        }
        if (item && typeof item === "object" && "left" in item && "right" in item) {
          const left = String((item as Record<string, unknown>).left ?? "").trim();
          const right = String((item as Record<string, unknown>).right ?? "").trim();
          if (!left || !right) return null;
          return { left, right };
        }
        return null;
      })
      .filter((p): p is TapToMatchPair => p !== null);
  }

  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([left, right]) => ({
        left: left.trim(),
        right: String(right ?? "").trim(),
      }))
      .filter((p) => Boolean(p.left) && Boolean(p.right));
  }

  return [];
}

/**
 * Checks a child's answer against the correct answer.
 * Trims whitespace and is case-insensitive for text/number answers,
 * and matches pairs order-independently for tap_to_match.
 */
export function evaluateAnswer(
  type: QuestionType,
  givenAnswer: string | number,
  correctAnswer: string | number
): boolean {
  if (type === "tap_to_match") {
    const givenPairs = parseTapToMatchPairs(givenAnswer);
    const expectedPairs = parseTapToMatchPairs(correctAnswer);
    if (expectedPairs.length === 0 || givenPairs.length !== expectedPairs.length) {
      return false;
    }
    const givenMap = new Map(
      givenPairs.map((p) => [p.left.toLowerCase(), p.right.toLowerCase()])
    );
    if (givenMap.size !== expectedPairs.length) return false;
    return expectedPairs.every(
      (exp) => givenMap.get(exp.left.toLowerCase()) === exp.right.toLowerCase()
    );
  }

  const formattedGiven = String(givenAnswer).trim().toLowerCase();
  const formattedCorrect = String(correctAnswer).trim().toLowerCase();

  if (type === "number_entry") {
    const numericPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
    if (!numericPattern.test(formattedGiven) || !numericPattern.test(formattedCorrect)) {
      return false;
    }
    const numGiven = Number(formattedGiven);
    const numCorrect = Number(formattedCorrect);
    return Number.isFinite(numGiven) && Number.isFinite(numCorrect) && numGiven === numCorrect;
  }

  return formattedGiven === formattedCorrect;
}

/**
 * Computes score counts and percentage for an assignment or practice set.
 */
export function calculateAssignmentScore(results: ReadonlyArray<{ isCorrect: boolean }>): {
  correctCount: number;
  totalCount: number;
  percentage: number;
} {
  const totalCount = results.length;
  if (totalCount === 0) {
    return { correctCount: 0, totalCount: 0, percentage: 0 };
  }
  const correctCount = results.filter((r) => r.isCorrect).length;
  const percentage = Math.round((correctCount / totalCount) * 100);
  return { correctCount, totalCount, percentage };
}

/**
 * Records an append-only attempt row and answer event for the active child.
 */
export async function recordQuestionAttempt(params: {
  supabase: SupabaseClient;
  activeChildId: string;
  targetChildId: string;
  lessonId: string;
  questionId: string;
  givenAnswer: string;
  isCorrect: boolean;
  isAssignment: boolean;
}): Promise<void> {
  if (!params.activeChildId || params.activeChildId !== params.targetChildId) {
    throw new Error("Active child mismatch: cannot record attempt for another child.");
  }

  const { error: attemptErr } = await params.supabase.from("attempts").insert({
    child_id: params.activeChildId,
    lesson_id: params.lessonId,
    question_id: params.questionId,
    given_answer: params.givenAnswer,
    is_correct: params.isCorrect,
  });

  if (attemptErr) {
    throw new Error(`Failed to record attempt: ${attemptErr.message}`);
  }

  const { error: eventErr } = await params.supabase.from("learning_events").insert({
    child_id: params.activeChildId,
    lesson_id: params.lessonId,
    event_type: params.isAssignment ? "assignment_completed" : "practice_attempt",
    payload: {
      questionId: params.questionId,
      givenAnswer: params.givenAnswer,
      isCorrect: params.isCorrect,
      timestamp: new Date().toISOString(),
    },
  });

  if (eventErr) {
    throw new Error(`Failed to record answer event: ${eventErr.message}`);
  }

  // Update objective mastery and check working-level proposal (never blocks progression)
  try {
    await updateObjectiveMasteryAndProposeLevel({
      supabase: params.supabase,
      childId: params.activeChildId,
      lessonId: params.lessonId,
      questionId: params.questionId,
    });
  } catch {
    // Mastery projection update is advisory and must never block the child
  }
}

export {
  MASTERY_WINDOW_SIZE,
  MASTERY_MIN_ATTEMPTS_FOR_EVALUATION,
  MASTERY_SECURE_MIN_CORRECT,
  MASTERY_NEEDS_REVISION_MAX_CORRECT,
  PROPOSAL_UP_SECURE_RATIO,
  PROPOSAL_DOWN_NEEDS_REVISION_RATIO,
  PROPOSAL_DISMISSAL_COOLDOWN_DAYS,
  GRADE_LEVEL_SEQUENCE,
} from "./mastery-constants";

export {
  computeObjectiveMasteryStatus,
  evaluateWorkingLevelProposal,
  isProposalInDismissalCooldown,
  updateObjectiveMasteryAndProposeLevel,
  type DismissedProposalRecord,
  type ObjectiveMasteryEvaluation,
  type WorkingLevelProposalCandidate,
  type PrerequisiteEdge,
} from "./mastery";

export const ASSESSMENT_MODULE = "assessment";
