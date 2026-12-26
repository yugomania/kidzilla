// Module: sessions
// Public interface for child lesson sessions, 6-step state machine, and append-only event recording

import type { SupabaseClient } from "@supabase/supabase-js";
import { checkChildDailyTimeLimit, DailyTimeLimitReachedError } from "./time-limit";

export type LessonStep =
  | "not_started"
  | "watching"
  | "explained"
  | "practising"
  | "assignment"
  | "completed";

export const LESSON_STEP_SEQUENCE: readonly LessonStep[] = [
  "not_started",
  "watching",
  "explained",
  "practising",
  "assignment",
  "completed",
];

export interface LessonSession {
  id: string;
  childId: string;
  lessonId: string;
  currentStep: LessonStep;
  startedAt: string;
  updatedAt: string;
}

export const VALID_STEP_TRANSITIONS: Record<LessonStep, LessonStep[]> = {
  not_started: ["watching"],
  watching: ["explained"],
  explained: ["practising"],
  practising: ["assignment"],
  assignment: ["completed"],
  completed: [],
};

export class InvalidStateTransitionError extends Error {
  constructor(from: LessonStep, to: LessonStep) {
    super(`Illegal lesson state transition from '${from}' to '${to}'.`);
    this.name = "InvalidStateTransitionError";
  }
}

export class ChildOwnershipMismatchError extends Error {
  constructor() {
    super("Active child mismatch: cannot record learning events for another child.");
    this.name = "ChildOwnershipMismatchError";
  }
}

export function canTransitionStep(from: LessonStep, to: LessonStep): boolean {
  return VALID_STEP_TRANSITIONS[from]?.includes(to) ?? false;
}

export function getNextStep(current: LessonStep): LessonStep | null {
  const nextSteps = VALID_STEP_TRANSITIONS[current];
  return nextSteps && nextSteps.length > 0 ? nextSteps[0] : null;
}

export function assertValidTransition(from: LessonStep, to: LessonStep): void {
  if (!canTransitionStep(from, to)) {
    throw new InvalidStateTransitionError(from, to);
  }
}

export function assertActiveChildMatches(
  activeChildId: string,
  targetChildId: string
): void {
  if (!activeChildId || activeChildId !== targetChildId) {
    throw new ChildOwnershipMismatchError();
  }
}

export interface TransitionEventRecord {
  child_id: string;
  lesson_id: string;
  event_type: "step_transition" | "lesson_completed";
  payload: Record<string, unknown>;
}

/**
 * Validates the state transition and active child identity, then writes an
 * append-only transition event (and lesson_completed on reaching 'completed').
 */
export async function performLessonTransition(params: {
  supabase: SupabaseClient;
  activeChildId: string;
  targetChildId: string;
  lessonId: string;
  fromStep: LessonStep;
  toStep: LessonStep;
  assignmentScore?: number;
  assignmentTotal?: number;
  enforceDailyTimeLimit?: boolean;
}): Promise<{ nextStep: LessonStep; writtenEvents: TransitionEventRecord[] }> {
  assertActiveChildMatches(params.activeChildId, params.targetChildId);
  assertValidTransition(params.fromStep, params.toStep);

  if (params.enforceDailyTimeLimit && params.fromStep === "not_started" && params.toStep === "watching") {
    const limitStatus = await checkChildDailyTimeLimit({
      supabase: params.supabase,
      childId: params.activeChildId,
    });
    if (limitStatus.limitReached) {
      throw new DailyTimeLimitReachedError();
    }
  }

  const now = new Date().toISOString();
  const eventsToInsert: TransitionEventRecord[] = [
    {
      child_id: params.activeChildId,
      lesson_id: params.lessonId,
      event_type: "step_transition",
      payload: {
        fromStep: params.fromStep,
        toStep: params.toStep,
        timestamp: now,
      },
    },
  ];

  if (params.toStep === "completed") {
    eventsToInsert.push({
      child_id: params.activeChildId,
      lesson_id: params.lessonId,
      event_type: "lesson_completed",
      payload: {
        assignmentScore: params.assignmentScore ?? 0,
        assignmentTotal: params.assignmentTotal ?? 0,
        starsEarned: 50,
        timestamp: now,
      },
    });
  }

  const { error } = await params.supabase
    .from("learning_events")
    .insert(eventsToInsert);

  if (error) {
    throw new Error(`Failed to record learning event: ${error.message}`);
  }

  return {
    nextStep: params.toStep,
    writtenEvents: eventsToInsert,
  };
}

export interface LearningEventSnapshot {
  event_type: string;
  payload: Record<string, unknown> | null;
  created_at?: string;
}

export interface AttemptSnapshot {
  question_id: string;
  is_correct: boolean;
  attempted_at?: string;
  created_at?: string;
}

export interface ResumableLessonState {
  currentStep: LessonStep;
  answeredQuestionIds: Set<string>;
  assignmentScore: number;
  currentQuestionIndex: number;
  eventsRecordedCount: number;
  runStartAt: string | null;
  currentRunAttempts: AttemptSnapshot[];
}

export interface AssignmentRunEvaluation {
  complete: boolean;
  missingQuestionIds: string[];
  score: number;
  total: number;
}

/**
 * Pure helper evaluating an assignment strictly from verified attempts recorded
 * during the current lesson run. For each assignment question, only the FIRST
 * chronological attempt counts toward the score so resubmissions cannot inflate it.
 */
export function evaluateCurrentRunAssignment(params: {
  currentRunAttempts: ReadonlyArray<AttemptSnapshot>;
  assignmentQuestionIds: ReadonlyArray<string>;
}): AssignmentRunEvaluation {
  const uniqueIds = Array.from(new Set(params.assignmentQuestionIds));
  const firstAttemptByQuestion = new Map<string, AttemptSnapshot>();

  for (const attempt of params.currentRunAttempts) {
    if (!firstAttemptByQuestion.has(attempt.question_id)) {
      firstAttemptByQuestion.set(attempt.question_id, attempt);
    }
  }

  const missingQuestionIds: string[] = [];
  let score = 0;

  for (const qId of uniqueIds) {
    const attempt = firstAttemptByQuestion.get(qId);
    if (!attempt) {
      missingQuestionIds.push(qId);
    } else if (attempt.is_correct) {
      score += 1;
    }
  }

  return {
    complete: missingQuestionIds.length === 0,
    missingQuestionIds,
    score,
    total: uniqueIds.length,
  };
}

/**
 * Pure helper deriving where a child should resume a lesson based on append-only
 * learning_events and attempts. Resumes mid-lesson steps ('watching', 'explained',
 * 'practising', 'assignment'); starts at 'not_started' if no run or already completed.
 */
export function deriveResumableLessonState(params: {
  events: LearningEventSnapshot[];
  attempts: AttemptSnapshot[];
  practiceQuestionIds: string[];
  assignmentQuestionIds: string[];
}): ResumableLessonState {
  const emptyState: ResumableLessonState = {
    currentStep: "not_started",
    answeredQuestionIds: new Set<string>(),
    assignmentScore: 0,
    currentQuestionIndex: 0,
    eventsRecordedCount: 0,
    runStartAt: null,
    currentRunAttempts: [],
  };

  if (params.events.length === 0) return emptyState;

  let runStartIdx = -1;
  for (let i = params.events.length - 1; i >= 0; i--) {
    const ev = params.events[i];
    if (
      ev.event_type === "step_transition" &&
      ev.payload?.fromStep === "not_started" &&
      ev.payload?.toStep === "watching"
    ) {
      runStartIdx = i;
      break;
    }
  }

  if (runStartIdx === -1) return emptyState;

  const runEvents = params.events.slice(runStartIdx);
  let latestStep: LessonStep = "not_started";
  for (const ev of runEvents) {
    if (ev.event_type === "lesson_completed") {
      latestStep = "completed";
    } else if (ev.event_type === "step_transition") {
      const toStep = ev.payload?.toStep;
      if (
        typeof toStep === "string" &&
        LESSON_STEP_SEQUENCE.includes(toStep as LessonStep)
      ) {
        latestStep = toStep as LessonStep;
      }
    }
  }

  if (latestStep === "completed" || latestStep === "not_started") {
    return emptyState;
  }

  const runStartAt = runEvents[0]?.created_at ?? null;
  const runAttempts = params.attempts.filter((a) => {
    const attemptTs = a.attempted_at ?? a.created_at;
    if (!runStartAt || !attemptTs) return true;
    return attemptTs >= runStartAt;
  });

  const answeredQuestionIds = new Set(runAttempts.map((a) => a.question_id));
  const assignmentEval = evaluateCurrentRunAssignment({
    currentRunAttempts: runAttempts,
    assignmentQuestionIds: params.assignmentQuestionIds,
  });

  let currentQuestionIndex = 0;
  if (latestStep === "practising" && params.practiceQuestionIds.length > 0) {
    const firstUnanswered = params.practiceQuestionIds.findIndex(
      (id) => !answeredQuestionIds.has(id)
    );
    currentQuestionIndex =
      firstUnanswered === -1 ? params.practiceQuestionIds.length - 1 : firstUnanswered;
  } else if (latestStep === "assignment" && params.assignmentQuestionIds.length > 0) {
    const firstUnanswered = params.assignmentQuestionIds.findIndex(
      (id) => !answeredQuestionIds.has(id)
    );
    currentQuestionIndex =
      firstUnanswered === -1 ? params.assignmentQuestionIds.length - 1 : firstUnanswered;
  }

  return {
    currentStep: latestStep,
    answeredQuestionIds,
    assignmentScore: assignmentEval.score,
    currentQuestionIndex,
    eventsRecordedCount: runEvents.length + runAttempts.length,
    runStartAt,
    currentRunAttempts: runAttempts,
  };
}

/**
 * Loads existing learning_events and attempts for (childId, lessonId) to resume mid-lesson.
 */
export async function fetchLessonSessionProgress(
  supabase: SupabaseClient,
  childId: string,
  lessonId: string,
  practiceQuestionIds: string[],
  assignmentQuestionIds: string[]
): Promise<ResumableLessonState> {
  const [{ data: events }, { data: attempts }] = await Promise.all([
    supabase
      .from("learning_events")
      .select("event_type, payload, created_at")
      .eq("child_id", childId)
      .eq("lesson_id", lessonId)
      .order("created_at", { ascending: true }),
    supabase
      .from("attempts")
      .select("question_id, is_correct, attempted_at")
      .eq("child_id", childId)
      .eq("lesson_id", lessonId)
      .order("attempted_at", { ascending: true }),
  ]);

  return deriveResumableLessonState({
    events: (events ?? []) as LearningEventSnapshot[],
    attempts: (attempts ?? []) as AttemptSnapshot[],
    practiceQuestionIds,
    assignmentQuestionIds,
  });
}

export {
  ACTIVE_TIME_GAP_CAP_SECONDS,
  DailyTimeLimitReachedError,
  calculateActiveTimeSecondsForDay,
  evaluateDailyTimeLimit,
  checkChildDailyTimeLimit,
  getLocalDateString,
  type ActiveTimeEventInput,
  type DailyTimeLimitStatus,
} from "./time-limit";

export const SESSIONS_MODULE = "sessions";
