import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { getActiveChildCookieOptions } from "../../lib/supabase/admin-auth";
import {
  assertConsentGranted,
  ConsentRequiredError,
  validateChildInput,
  InvalidChildProfileError,
  defaultWorkingLevels,
  canAccessChildProfile,
  generateParentGateChallenge,
  verifyParentGateResponse,
  verifyParentGateQuestionAnswer,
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

  it("uses placeholder consent version string", () => {
    expect(CURRENT_CONSENT_VERSION).toBe("placeholder-0.1");
  });

  it("defaults English and Mathematics working levels to the child's school grade", () => {
    expect(defaultWorkingLevels("grade_1")).toEqual({
      english: "grade_1",
      mathematics: "grade_1",
    });
    expect(defaultWorkingLevels("grade_3")).toEqual({
      english: "grade_3",
      mathematics: "grade_3",
    });
  });

  it("prevents a parent from opening another parent's child profile", () => {
    const parentAChild = { parentId: "parent-a-uuid" };
    expect(canAccessChildProfile(parentAChild, "parent-a-uuid")).toBe(true);
    expect(canAccessChildProfile(parentAChild, "parent-b-uuid")).toBe(false);
    expect(canAccessChildProfile(parentAChild, null)).toBe(false);
    expect(canAccessChildProfile(null, "parent-a-uuid")).toBe(false);
  });

  it("validates child input, working levels, and prevents PII / email leakage", () => {
    expect(() =>
      validateChildInput({
        parentId: "11111111-1111-1111-1111-111111111111",
        firstName: "Tariq",
        avatar: "avatar_lion",
        gradeLevel: "grade_3",
        englishLevel: "grade_3",
        mathLevel: "grade_2",
        dailyTimeLimitMinutes: 20,
      })
    ).not.toThrow();

    expect(() =>
      validateChildInput({
        parentId: "11111111-1111-1111-1111-111111111111",
        firstName: "",
        avatar: "avatar_lion",
        gradeLevel: "grade_1",
        dailyTimeLimitMinutes: 20,
      })
    ).toThrow(InvalidChildProfileError);

    expect(() =>
      validateChildInput({
        parentId: "11111111-1111-1111-1111-111111111111",
        firstName: "child@family.com",
        avatar: "avatar_lion",
        gradeLevel: "grade_1",
        dailyTimeLimitMinutes: 20,
      })
    ).toThrow("Child first name must not contain contact information");

    expect(() =>
      validateChildInput({
        parentId: "11111111-1111-1111-1111-111111111111",
        firstName: "Amara",
        avatar: "avatar_owl",
        gradeLevel: "grade_2",
        mathLevel: "grade_9" as "grade_1",
        dailyTimeLimitMinutes: 20,
      })
    ).toThrow("Mathematics working level must be Grade 1, Grade 2, or Grade 3.");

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
  it("generates varied adult-level arithmetic challenges", () => {
    const questions = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const challenge = generateParentGateChallenge();
      expect(challenge.id).toBeDefined();
      expect(challenge.question).toMatch(/What is \d+ [+\−×] \d+\?/);
      expect(typeof challenge.answer).toBe("number");
      expect(Number.isInteger(challenge.answer)).toBe(true);
      questions.add(challenge.question);
    }
    expect(questions.size).toBeGreaterThan(3);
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

  it("validates generated challenges on the server and rejects trivial 1-digit spoofs", () => {
    const challenge = generateParentGateChallenge();
    expect(verifyParentGateQuestionAnswer(challenge.question, challenge.answer)).toBe(true);
    expect(verifyParentGateQuestionAnswer(challenge.question, challenge.answer + 1)).toBe(false);
    expect(verifyParentGateQuestionAnswer("What is 1 + 1?", 2)).toBe(false);
    expect(verifyParentGateQuestionAnswer("What is 2 × 2?", 4)).toBe(false);
  });

  it("enforces HttpOnly, SameSite=Lax, and Secure (in production) on kidhubby_active_child_id with zero client cookie access", () => {
    const prevEnv = process.env.NODE_ENV;
    const mutableEnv = process.env as Record<string, string | undefined>;
    try {
      mutableEnv.NODE_ENV = "development";
      const devOpts = getActiveChildCookieOptions();
      expect(devOpts.httpOnly).toBe(true);
      expect(devOpts.sameSite).toBe("lax");
      expect(devOpts.secure).toBe(false);

      mutableEnv.NODE_ENV = "production";
      const prodOpts = getActiveChildCookieOptions();
      expect(prodOpts.httpOnly).toBe(true);
      expect(prodOpts.sameSite).toBe("lax");
      expect(prodOpts.secure).toBe(true);
    } finally {
      mutableEnv.NODE_ENV = prevEnv;
    }

    const dirs = [
      path.join(process.cwd(), "src/app"),
      path.join(process.cwd(), "src/components"),
    ];
    for (const dir of dirs) {
      const stack = [dir];
      while (stack.length > 0) {
        const cur = stack.pop()!;
        for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
          const full = path.join(cur, entry.name);
          if (entry.isDirectory()) stack.push(full);
          else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
            const code = fs.readFileSync(full, "utf8");
            if (code.includes('"use client"') || code.includes("'use client'")) {
              expect(code, `${full} must not read/write kidhubby_active_child_id in browser`).not.toContain(
                "kidhubby_active_child_id"
              );
            }
          }
        }
      }
    }
  });
});
