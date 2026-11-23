import { describe, it, expect } from "vitest";
import {
  canTransitionStep,
  assertValidTransition,
  getNextStep,
  InvalidStateTransitionError,
} from "./index";

describe("Sessions Module - Lesson Player State Machine", () => {
  it("allows exact sequential teaching loop transitions", () => {
    expect(canTransitionStep("not_started", "watching")).toBe(true);
    expect(canTransitionStep("watching", "explained")).toBe(true);
    expect(canTransitionStep("explained", "practising")).toBe(true);
    expect(canTransitionStep("practising", "assignment")).toBe(true);
    expect(canTransitionStep("assignment", "completed")).toBe(true);
  });

  it("identifies correct next step along the complete loop", () => {
    expect(getNextStep("not_started")).toBe("watching");
    expect(getNextStep("watching")).toBe("explained");
    expect(getNextStep("explained")).toBe("practising");
    expect(getNextStep("practising")).toBe("assignment");
    expect(getNextStep("assignment")).toBe("completed");
    expect(getNextStep("completed")).toBeNull();
  });

  it("strictly blocks skipping forward", () => {
    expect(canTransitionStep("not_started", "completed")).toBe(false);
    expect(canTransitionStep("not_started", "practising")).toBe(false);
    expect(canTransitionStep("not_started", "assignment")).toBe(false);
    expect(canTransitionStep("watching", "assignment")).toBe(false);
    expect(canTransitionStep("watching", "completed")).toBe(false);
    expect(canTransitionStep("explained", "completed")).toBe(false);
  });

  it("strictly blocks regressing backwards", () => {
    expect(canTransitionStep("practising", "watching")).toBe(false);
    expect(canTransitionStep("assignment", "explained")).toBe(false);
    expect(canTransitionStep("completed", "not_started")).toBe(false);
    expect(canTransitionStep("completed", "watching")).toBe(false);
  });

  it("assertValidTransition throws InvalidStateTransitionError on illegal transitions", () => {
    expect(() => assertValidTransition("not_started", "completed")).toThrow(
      InvalidStateTransitionError
    );
    expect(() => assertValidTransition("not_started", "completed")).toThrow(
      "Illegal lesson state transition from 'not_started' to 'completed'."
    );

    // Valid transitions do not throw
    expect(() => assertValidTransition("not_started", "watching")).not.toThrow();
    expect(() => assertValidTransition("watching", "explained")).not.toThrow();
  });
});
