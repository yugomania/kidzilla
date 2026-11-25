// Module: assessment
// Public interface for questions, evaluation, filtering approved questions, and recording attempts

import type { SupabaseClient } from "@supabase/supabase-js";

export type QuestionType = "multiple_choice" | "true_false" | "tap_to_match" | "number_entry";
export type QuestionStatus = "draft" | "approved" | "rejected";

export interface Question {
  id: string;
  lessonId: string;
  objectiveId?: string;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  isAssignment: boolean;
  status?: QuestionStatus;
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
 * Checks a child's answer against the correct answer.
 * Trims whitespace and is case-insensitive for text/number answers.
 */
export function evaluateAnswer(
  type: QuestionType,
  givenAnswer: string | number,
  correctAnswer: string | number
): boolean {
  const formattedGiven = String(givenAnswer).trim().toLowerCase();
  const formattedCorrect = String(correctAnswer).trim().toLowerCase();

  if (type === "number_entry") {
    const numGiven = parseFloat(formattedGiven);
    const numCorrect = parseFloat(formattedCorrect);
    if (!Number.isNaN(numGiven) && !Number.isNaN(numCorrect)) {
      return numGiven === numCorrect;
    }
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
}

export const ASSESSMENT_MODULE = "assessment";
