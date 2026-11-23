// Module: sessions
// Public interface for child lesson sessions and the state machine

export type LessonStep =
  | "not_started"
  | "watching"
  | "explained"
  | "practising"
  | "assignment"
  | "completed";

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

export function canTransitionStep(from: LessonStep, to: LessonStep): boolean {
  return VALID_STEP_TRANSITIONS[from]?.includes(to) ?? false;
}

export const SESSIONS_MODULE = "sessions";
