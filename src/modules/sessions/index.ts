// Module: sessions
// Public interface for child lesson sessions, 6-step state machine, and append-only event recording

import type { SupabaseClient } from "@supabase/supabase-js";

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
}): Promise<{ nextStep: LessonStep; writtenEvents: TransitionEventRecord[] }> {
  assertActiveChildMatches(params.activeChildId, params.targetChildId);
  assertValidTransition(params.fromStep, params.toStep);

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

export const SESSIONS_MODULE = "sessions";
