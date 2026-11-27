// Module: analytics
// Public interface for projection tables, projection builders, and Parent Dashboard readers.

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

export {
  computeDailySummaryRows,
  buildChildProjections,
  rebuildAllChildProjections,
  completeLessonAndUpdateProjections,
  type RawEventForProjection,
  type RawAttemptForProjection,
  type ComputedDailySummary,
  type RebuildProjectionsResult,
} from "./projections";

export {
  computeRevisionSuggestions,
  fetchParentDashboardData,
  type CurriculumObjectiveMeta,
  type ObjectivePrereqEdge,
  type RevisionSuggestion,
  type DashboardObjectiveItem,
  type DashboardSubjectScore,
  type DashboardChildData,
} from "./dashboard";

export const ANALYTICS_MODULE = "analytics";
