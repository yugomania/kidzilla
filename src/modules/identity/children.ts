import { GradeLevel } from "@/types/database.types";

export interface CreateChildInput {
  parentId: string;
  firstName: string;
  avatar: string;
  gradeLevel: GradeLevel;
  dailyTimeLimitMinutes: number;
}

export interface UpdateChildInput {
  firstName?: string;
  avatar?: string;
  gradeLevel?: GradeLevel;
  dailyTimeLimitMinutes?: number;
}

export interface ChildProfile {
  id: string;
  parentId: string;
  firstName: string;
  avatar: string;
  gradeLevel: GradeLevel;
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

export function validateChildInput(input: CreateChildInput): void {
  const trimmedName = input.firstName?.trim();
  if (!trimmedName || trimmedName.length < 1 || trimmedName.length > 30) {
    throw new InvalidChildProfileError(
      "Child first name must be between 1 and 30 characters."
    );
  }

  // Prevent email addresses or URLs from being entered into child profile name
  if (trimmedName.includes("@") || trimmedName.includes("http") || trimmedName.includes(".com")) {
    throw new InvalidChildProfileError(
      "Child first name must not contain contact information or personal identifiers."
    );
  }

  const validGrades: GradeLevel[] = ["grade_1", "grade_2", "grade_3"];
  if (!validGrades.includes(input.gradeLevel)) {
    throw new InvalidChildProfileError("Grade level must be Grade 1, Grade 2, or Grade 3.");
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
