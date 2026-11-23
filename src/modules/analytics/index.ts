// Module: analytics
// Public interface for append-only learning events and progress aggregation

export interface LearningEvent {
  id?: string;
  childId: string;
  lessonId: string;
  eventType:
    | "lesson_started"
    | "step_transition"
    | "practice_attempt"
    | "assignment_completed"
    | "lesson_completed";
  payload: Record<string, unknown>;
  createdAt?: string;
}

export interface ChildDailySummary {
  childId: string;
  date: string;
  totalTimeMinutes: number;
  lessonsCompletedCount: number;
  avgScorePercentage: number;
  strengths: string[];
  weaknesses: string[];
  recommendedRevisionLessonIds: string[];
}

export function createTransitionEvent(
  childId: string,
  lessonId: string,
  fromStep: string,
  toStep: string
): LearningEvent {
  return {
    childId,
    lessonId,
    eventType: "step_transition",
    payload: {
      fromStep,
      toStep,
      timestamp: new Date().toISOString(),
    },
    createdAt: new Date().toISOString(),
  };
}

export const ANALYTICS_MODULE = "analytics";
