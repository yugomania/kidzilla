// Module: rewards
// Public interface for points, stars, streaks, and badges

export interface RewardSummary {
  childId: string;
  points: number;
  stars: number;
  currentStreakDays: number;
  badges: string[];
}

export interface RewardEvent {
  childId: string;
  eventType: "step_completed" | "lesson_completed" | "perfect_assignment";
  pointsAwarded: number;
  starsAwarded: number;
  awardedAt: string;
}

export const REWARDS_MODULE = "rewards";
