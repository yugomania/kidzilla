import { GradeLevel } from "@/types/database.types";

export interface WorkingLevels {
  english: GradeLevel;
  mathematics: GradeLevel;
}

export interface CreateChildInput {
  parentId: string;
  firstName: string;
  avatar: string;
  gradeLevel: GradeLevel;
  englishLevel?: GradeLevel;
  mathLevel?: GradeLevel;
  dailyTimeLimitMinutes: number;
}

export interface UpdateChildInput {
  firstName?: string;
  avatar?: string;
  gradeLevel?: GradeLevel;
  englishLevel?: GradeLevel;
  mathLevel?: GradeLevel;
  dailyTimeLimitMinutes?: number;
}

export interface ChildProfile {
  id: string;
  parentId: string;
  firstName: string;
  avatar: string;
  gradeLevel: GradeLevel;
  englishLevel: GradeLevel;
  mathLevel: GradeLevel;
  dailyTimeLimitMinutes: number;
  createdAt: string;
  updatedAt: string;
}

export class ConsentRequiredError extends Error {
  constructor(message = "Parental consent is required before registering a child profile.") {
    super(message);
    this.name = "ConsentRequiredError";
  }
}

export class InvalidChildProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidChildProfileError";
  }
}

const VALID_GRADES: readonly GradeLevel[] = ["grade_1", "grade_2", "grade_3"];

/**
 * Defaults per-subject working levels (English, Mathematics) to the child's school grade.
 */
export function defaultWorkingLevels(gradeLevel: GradeLevel): WorkingLevels {
  return {
    english: gradeLevel,
    mathematics: gradeLevel,
  };
}

/**
 * Verifies that a child profile exists and belongs to the currently authenticated parent.
 */
export function canAccessChildProfile(
  child: Pick<ChildProfile, "parentId"> | null | undefined,
  loggedInParentId: string | null | undefined
): boolean {
  if (!child || !loggedInParentId) {
    return false;
  }
  return child.parentId === loggedInParentId;
}

export function validateChildInput(input: CreateChildInput): void {
  const trimmedName = input.firstName?.trim();
  if (!trimmedName || trimmedName.length < 1 || trimmedName.length > 30) {
    throw new InvalidChildProfileError(
      "Child first name must be between 1 and 30 characters."
    );
  }

  // Prevent email addresses or URLs from being entered into child profile name
  const lowerName = trimmedName.toLowerCase();
  if (lowerName.includes("@") || lowerName.includes("http") || lowerName.includes(".com")) {
    throw new InvalidChildProfileError(
      "Child first name must not contain contact information or personal identifiers."
    );
  }

  if (!VALID_GRADES.includes(input.gradeLevel)) {
    throw new InvalidChildProfileError("School grade must be Grade 1, Grade 2, or Grade 3.");
  }

  const defaults = defaultWorkingLevels(input.gradeLevel);
  const englishLevel = input.englishLevel ?? defaults.english;
  const mathLevel = input.mathLevel ?? defaults.mathematics;

  if (!VALID_GRADES.includes(englishLevel)) {
    throw new InvalidChildProfileError("English working level must be Grade 1, Grade 2, or Grade 3.");
  }

  if (!VALID_GRADES.includes(mathLevel)) {
    throw new InvalidChildProfileError("Mathematics working level must be Grade 1, Grade 2, or Grade 3.");
  }

  if (
    typeof input.dailyTimeLimitMinutes !== "number" ||
    input.dailyTimeLimitMinutes < 5 ||
    input.dailyTimeLimitMinutes > 120
  ) {
    throw new InvalidChildProfileError(
      "Daily time limit must be between 5 and 120 minutes."
    );
  }
}

/**
 * Checks whether child creation is permitted given the parent's consent status.
 */
export function assertConsentGranted(hasConsented: boolean): void {
  if (!hasConsented) {
    throw new ConsentRequiredError();
  }
}
