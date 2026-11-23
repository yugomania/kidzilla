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

export class InvalidStateTransitionError extends Error {
  constructor(from: LessonStep, to: LessonStep) {
    super(`Illegal lesson state transition from '${from}' to '${to}'.`);
    this.name = "InvalidStateTransitionError";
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

export const SESSIONS_MODULE = "sessions";
