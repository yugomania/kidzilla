import { describe, it, expect } from "vitest";
import { canTransitionStep } from "./index";

describe("Sessions Module - Lesson State Machine Transitions", () => {
  it("allows sequential valid transitions", () => {
    expect(canTransitionStep("not_started", "watching")).toBe(true);
    expect(canTransitionStep("watching", "explained")).toBe(true);
    expect(canTransitionStep("explained", "practising")).toBe(true);
    expect(canTransitionStep("practising", "assignment")).toBe(true);
    expect(canTransitionStep("assignment", "completed")).toBe(true);
  });

  it("blocks illegal transitions", () => {
    expect(canTransitionStep("not_started", "completed")).toBe(false);
    expect(canTransitionStep("not_started", "practising")).toBe(false);
    expect(canTransitionStep("watching", "assignment")).toBe(false);
    expect(canTransitionStep("completed", "watching")).toBe(false);
  });
});
