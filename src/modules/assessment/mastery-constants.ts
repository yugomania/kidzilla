// Single source of truth for mastery and working-level proposal thresholds.
// Keep aligned with docs/DECISIONS.md so thresholds are easy to tune.

export const MASTERY_WINDOW_SIZE = 5;
export const MASTERY_MIN_ATTEMPTS_FOR_EVALUATION = 3;
export const MASTERY_SECURE_MIN_CORRECT = 4;
export const MASTERY_NEEDS_REVISION_MAX_CORRECT = 1;

export const PROPOSAL_UP_SECURE_RATIO = 0.8;
export const PROPOSAL_DOWN_NEEDS_REVISION_RATIO = 0.5;
export const PROPOSAL_DISMISSAL_COOLDOWN_DAYS = 14;

export const GRADE_LEVEL_SEQUENCE = ["grade_1", "grade_2", "grade_3"] as const;
