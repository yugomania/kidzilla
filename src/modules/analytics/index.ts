// Module: analytics
// Public interface for parent dashboard summaries and append-only learning events

export interface LearningEvent {
  id: string;
  childId: string;
  lessonId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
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

export const ANALYTICS_MODULE = "analytics";
