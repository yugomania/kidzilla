import { describe, it, expect } from "vitest";
import { evaluateAnswer } from "./index";

describe("Assessment Module - Answer Evaluation & Scoring", () => {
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

  it("evaluates number entry answers numerically", () => {
    expect(evaluateAnswer("number_entry", 4, "4")).toBe(true);
    expect(evaluateAnswer("number_entry", "4", "4")).toBe(true);
    expect(evaluateAnswer("number_entry", " 4 ", "4")).toBe(true);
    expect(evaluateAnswer("number_entry", "4.0", "4")).toBe(true);
    expect(evaluateAnswer("number_entry", "5", "4")).toBe(false);
  });
});
