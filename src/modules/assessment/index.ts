// Module: assessment
// Public interface for question banks, attempts, and mastery tracking

export type QuestionType = "multiple_choice" | "true_false" | "tap_to_match" | "number_entry";

export interface Question {
  id: string;
  objectiveId: string;
  type: QuestionType;
  prompt: string;
  audioPromptUrl?: string;
  options?: string[];
  correctAnswer: string | number;
  explanation: string;
  isReviewed: boolean;
}

export interface QuestionAttempt {
  id: string;
  childId: string;
  questionId: string;
  givenAnswer: string | number;
  isCorrect: boolean;
  attemptedAt: string;
}

export const ASSESSMENT_MODULE = "assessment";
