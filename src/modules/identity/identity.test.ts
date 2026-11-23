import { describe, it, expect } from "vitest";
import {
  assertConsentGranted,
  ConsentRequiredError,
  validateChildInput,
  InvalidChildProfileError,
  generateParentGateChallenge,
  verifyParentGateResponse,
  CURRENT_CONSENT_VERSION,
} from "./index";

describe("Identity Module - Parental Consent & Child Profiles", () => {
  it("blocks child profile creation when consent is not granted", () => {
    expect(() => assertConsentGranted(false)).toThrow(ConsentRequiredError);
    expect(() => assertConsentGranted(false)).toThrow(
      "Parental consent is required before registering a child profile."
    );
  });

  it("permits child profile creation when consent is granted", () => {
    expect(() => assertConsentGranted(true)).not.toThrow();
  });

  it("validates current consent version constant", () => {
    expect(CURRENT_CONSENT_VERSION).toBe("v1.0-pilot");
  });

  it("validates child input and prevents PII / email leakage", () => {
    // Valid input
    expect(() =>
      validateChildInput({
        parentId: "11111111-1111-1111-1111-111111111111",
        firstName: "Tariq",
        avatar: "avatar_lion",
        gradeLevel: "grade_1",
        dailyTimeLimitMinutes: 20,
      })
    ).not.toThrow();

    // Rejects empty name
    expect(() =>
      validateChildInput({
        parentId: "11111111-1111-1111-1111-111111111111",
        firstName: "",
        avatar: "avatar_lion",
        gradeLevel: "grade_1",
        dailyTimeLimitMinutes: 20,
      })
    ).toThrow(InvalidChildProfileError);

    // Rejects email in name (data minimisation)
    expect(() =>
      validateChildInput({
        parentId: "11111111-1111-1111-1111-111111111111",
        firstName: "child@family.com",
        avatar: "avatar_lion",
        gradeLevel: "grade_1",
        dailyTimeLimitMinutes: 20,
      })
    ).toThrow("Child first name must not contain contact information");

    // Rejects invalid time limits
    expect(() =>
      validateChildInput({
        parentId: "11111111-1111-1111-1111-111111111111",
        firstName: "Amara",
        avatar: "avatar_owl",
        gradeLevel: "grade_2",
        dailyTimeLimitMinutes: 0,
      })
    ).toThrow("Daily time limit must be between 5 and 120 minutes.");

    expect(() =>
      validateChildInput({
        parentId: "11111111-1111-1111-1111-111111111111",
        firstName: "Amara",
        avatar: "avatar_owl",
        gradeLevel: "grade_2",
        dailyTimeLimitMinutes: 200,
      })
    ).toThrow("Daily time limit must be between 5 and 120 minutes.");
  });
});

describe("Identity Module - Parent Gate Protection", () => {
  it("generates an arithmetic challenge with a solvable answer", () => {
    for (let i = 0; i < 20; i++) {
      const challenge = generateParentGateChallenge();
      expect(challenge.id).toBeDefined();
      expect(challenge.question).toMatch(/What is \d+ [+\−×] \d+\?/);
      expect(typeof challenge.answer).toBe("number");
      expect(Number.isInteger(challenge.answer)).toBe(true);
    }
  });

  it("verifies correct answer unlocks the parent gate", () => {
    expect(verifyParentGateResponse(42, 42)).toBe(true);
    expect(verifyParentGateResponse("42", 42)).toBe(true);
    expect(verifyParentGateResponse("  42  ", 42)).toBe(true);
  });

  it("blocks incorrect answers, non-numeric input, and empty strings", () => {
    expect(verifyParentGateResponse(41, 42)).toBe(false);
    expect(verifyParentGateResponse("wrong", 42)).toBe(false);
    expect(verifyParentGateResponse("", 42)).toBe(false);
    expect(verifyParentGateResponse("0", 42)).toBe(false);
  });
});
