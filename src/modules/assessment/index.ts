// Module: assessment
// Public interface for questions, evaluation, and question bank retrieval

export type QuestionType = "multiple_choice" | "true_false" | "tap_to_match" | "number_entry";

export interface Question {
  id: string;
  lessonId: string;
  objectiveId?: string;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  isAssignment: boolean;
  orderIndex: number;
}

export interface QuestionAttemptResult {
  questionId: string;
  childId: string;
  lessonId: string;
  givenAnswer: string;
  isCorrect: boolean;
  explanation: string;
}

/**
 * Checks a child's answer against the correct answer.
 * Trims whitespace and is case-insensitive for text/number answers.
 */
export function evaluateAnswer(
  type: QuestionType,
  givenAnswer: string | number,
  correctAnswer: string | number
): boolean {
  const formattedGiven = String(givenAnswer).trim().toLowerCase();
  const formattedCorrect = String(correctAnswer).trim().toLowerCase();

  if (type === "number_entry") {
    const numGiven = parseFloat(formattedGiven);
    const numCorrect = parseFloat(formattedCorrect);
    if (!Number.isNaN(numGiven) && !Number.isNaN(numCorrect)) {
      return numGiven === numCorrect;
    }
  }

  return formattedGiven === formattedCorrect;
}

export const ASSESSMENT_MODULE = "assessment";
