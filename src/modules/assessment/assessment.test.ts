import { describe, it, expect } from "vitest";
import {
  evaluateAnswer,
  filterApprovedQuestions,
  calculateAssignmentScore,
  type Question,
} from "./index";

describe("Assessment Module - Answer Evaluation, Approved Filtering & Scoring", () => {
  it("evaluates multiple choice answers accurately (case and whitespace insensitive)", () => {
    expect(evaluateAnswer("multiple_choice", "3", "3")).toBe(true);
    expect(evaluateAnswer("multiple_choice", " 3 ", "3")).toBe(true);
    expect(evaluateAnswer("multiple_choice", "Blue", "blue")).toBe(true);
    expect(evaluateAnswer("multiple_choice", "Red", "Blue")).toBe(false);
  });

  it("evaluates true/false answers", () => {
    expect(evaluateAnswer("true_false", "True", "true")).toBe(true);
    expect(evaluateAnswer("true_false", "false", "False")).toBe(true);
    expect(evaluateAnswer("true_false", "True", "False")).toBe(false);
  });

  it("evaluates number entry answers numerically including zero", () => {
    expect(evaluateAnswer("number_entry", 0, "0")).toBe(true);
    expect(evaluateAnswer("number_entry", 4, "4")).toBe(true);
    expect(evaluateAnswer("number_entry", "4", "4")).toBe(true);
    expect(evaluateAnswer("number_entry", " 4 ", "4")).toBe(true);
    expect(evaluateAnswer("number_entry", "4.0", "4")).toBe(true);
    expect(evaluateAnswer("number_entry", "5", "4")).toBe(false);
  });

  it("shows only questions with status 'approved'", () => {
    const sampleQuestions: Question[] = [
      {
        id: "q1",
        lessonId: "l1",
        type: "multiple_choice",
        prompt: "Approved Q",
        options: ["A", "B"],
        correctAnswer: "A",
        explanation: "Approved",
        isAssignment: false,
        status: "approved",
        orderIndex: 1,
      },
      {
        id: "q2",
        lessonId: "l1",
        type: "true_false",
        prompt: "Draft Q",
        options: ["True", "False"],
        correctAnswer: "True",
        explanation: "Draft",
        isAssignment: false,
        status: "draft",
        orderIndex: 2,
      },
      {
        id: "q3",
        lessonId: "l1",
        type: "number_entry",
        prompt: "Rejected Q",
        options: [],
        correctAnswer: "5",
        explanation: "Rejected",
        isAssignment: true,
        status: "rejected",
        orderIndex: 3,
      },
    ];

    const visible = filterApprovedQuestions(sampleQuestions);
    expect(visible).toHaveLength(1);
    expect(visible[0].id).toBe("q1");
  });

  it("computes assignment score counts and percentages", () => {
    expect(calculateAssignmentScore([])).toEqual({
      correctCount: 0,
      totalCount: 0,
      percentage: 0,
    });
    expect(
      calculateAssignmentScore([
        { isCorrect: true },
        { isCorrect: false },
        { isCorrect: true },
      ])
    ).toEqual({
      correctCount: 2,
      totalCount: 3,
      percentage: 67,
    });
  });
});
