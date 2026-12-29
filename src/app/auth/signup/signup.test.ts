import { describe, expect, it, vi } from "vitest";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  submitParentRegistration,
  validateParentRegistration,
  type SignupSupabaseClientLike,
} from "./validation";

function createMockSupabase(overrides?: Partial<SignupSupabaseClientLike>) {
  const signUp = vi.fn().mockResolvedValue({
    data: { user: { id: "user-123", email: "parent@example.com" }, session: null },
    error: null,
  });
  const upsert = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn().mockReturnValue({ upsert });

  return {
    client: {
      auth: { signUp },
      from,
      ...overrides,
    } satisfies SignupSupabaseClientLike,
    signUp,
    from,
    upsert,
  };
}

describe("Parent registration validation & submission", () => {
  it("reports clear errors for all empty fields", () => {
    const result = validateParentRegistration({
      email: "   ",
      password: "",
      confirmPassword: "",
    });

    expect(result.valid).toBe(false);
    expect(result.errors.email).toBe("Please enter your parent email address.");
    expect(result.errors.password).toBe("Please choose a password.");
    expect(result.errors.confirmPassword).toBe("Please confirm your password.");
  });

  it("rejects invalid email formats", () => {
    for (const email of ["not-an-email", "parent@", "parent@example", "parent @example.com"]) {
      const result = validateParentRegistration({
        email,
        password: "sunny green treehouse",
        confirmPassword: "sunny green treehouse",
      });
      expect(result.valid).toBe(false);
      expect(result.errors.email).toBe("Please enter a valid email address.");
    }
  });

  it("rejects passwords shorter than 15 characters and longer than 128 characters", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(15);
    expect(MAX_PASSWORD_LENGTH).toBe(128);

    const tooShort = validateParentRegistration({
      email: "parent@example.com",
      password: "a".repeat(MIN_PASSWORD_LENGTH - 1),
      confirmPassword: "a".repeat(MIN_PASSWORD_LENGTH - 1),
    });
    expect(tooShort.valid).toBe(false);
    expect(tooShort.errors.password).toBe(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters. Passphrases with spaces are welcome.`
    );

    const tooLong = validateParentRegistration({
      email: "parent@example.com",
      password: "a".repeat(MAX_PASSWORD_LENGTH + 1),
      confirmPassword: "a".repeat(MAX_PASSWORD_LENGTH + 1),
    });
    expect(tooLong.valid).toBe(false);
    expect(tooLong.errors.password).toBe(
      `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`
    );
  });

  it("accepts passwords of exactly 15 characters and valid passphrases with spaces", () => {
    const exact15 = validateParentRegistration({
      email: "parent@example.com",
      password: "a".repeat(MIN_PASSWORD_LENGTH),
      confirmPassword: "a".repeat(MIN_PASSWORD_LENGTH),
    });
    expect(exact15.valid).toBe(true);
    expect(exact15.errors).toEqual({});

    const passphrase = validateParentRegistration({
      email: "parent@example.com",
      password: "sunny green treehouse",
      confirmPassword: "sunny green treehouse",
    });
    expect(passphrase.valid).toBe(true);
    expect(passphrase.errors).toEqual({});
  });

  it("rejects mismatched passwords with a clear inline error", () => {
    const result = validateParentRegistration({
      email: "parent@example.com",
      password: "sunny green treehouse",
      confirmPassword: "sunny green schoolhouse",
    });

    expect(result.valid).toBe(false);
    expect(result.errors.confirmPassword).toMatch(/do not match/i);
  });

  it("submits valid registration and triggers email verification flow", async () => {
    const { client, signUp } = createMockSupabase();
    const res = await submitParentRegistration({
      values: {
        email: "  parent@example.com  ",
        password: "sunny green treehouse",
        confirmPassword: "sunny green treehouse",
      },
      origin: "http://127.0.0.1:3000",
      supabase: client,
      isSubmitting: false,
    });

    expect(signUp).toHaveBeenCalledTimes(1);
    expect(signUp).toHaveBeenCalledWith({
      email: "parent@example.com",
      password: "sunny green treehouse",
      options: { emailRedirectTo: "http://127.0.0.1:3000/auth/callback" },
    });
    expect(res.status).toBe("verification_sent");
  });

  it("upserts parent row and routes to consent when a session is returned immediately", async () => {
    const { client, from, upsert } = createMockSupabase({
      auth: {
        signUp: vi.fn().mockResolvedValue({
          data: {
            user: { id: "user-abc", email: "parent@example.com" },
            session: { access_token: "token" },
          },
          error: null,
        }),
      },
    });

    const res = await submitParentRegistration({
      values: {
        email: "parent@example.com",
        password: "sunny green treehouse",
        confirmPassword: "sunny green treehouse",
      },
      origin: "http://127.0.0.1:3000",
      supabase: client,
      isSubmitting: false,
    });

    expect(from).toHaveBeenCalledWith("parents");
    expect(upsert).toHaveBeenCalledWith(
      { id: "user-abc", email: "parent@example.com", role: "parent" },
      { onConflict: "id", ignoreDuplicates: true }
    );
    expect(res).toEqual({ status: "authenticated", redirectTo: "/onboarding/consent" });
  });

  it("ignores duplicate submissions while already submitting", async () => {
    const { client, signUp } = createMockSupabase();
    const res = await submitParentRegistration({
      values: {
        email: "parent@example.com",
        password: "sunny green treehouse",
        confirmPassword: "sunny green treehouse",
      },
      origin: "http://127.0.0.1:3000",
      supabase: client,
      isSubmitting: true,
    });

    expect(res).toEqual({ status: "ignored" });
    expect(signUp).not.toHaveBeenCalled();
  });

  it("returns validation errors without calling signUp when passwords do not match", async () => {
    const { client, signUp } = createMockSupabase();
    const res = await submitParentRegistration({
      values: {
        email: "parent@example.com",
        password: "sunny green treehouse",
        confirmPassword: "sunny blue treehouse",
      },
      origin: "http://127.0.0.1:3000",
      supabase: client,
      isSubmitting: false,
    });

    expect(res.status).toBe("validation_error");
    expect(signUp).not.toHaveBeenCalled();
  });

  it("returns Supabase error message and handles thrown network errors", async () => {
    const supabaseErr = createMockSupabase({
      auth: {
        signUp: vi.fn().mockResolvedValue({
          data: { user: null, session: null },
          error: { message: "User already registered" },
        }),
      },
    });
    const res1 = await submitParentRegistration({
      values: {
        email: "parent@example.com",
        password: "sunny green treehouse",
        confirmPassword: "sunny green treehouse",
      },
      origin: "http://127.0.0.1:3000",
      supabase: supabaseErr.client,
      isSubmitting: false,
    });
    expect(res1).toEqual({ status: "error", message: "User already registered" });

    const networkErr = createMockSupabase({
      auth: {
        signUp: vi.fn().mockRejectedValue(new Error("Offline")),
      },
    });
    const res2 = await submitParentRegistration({
      values: {
        email: "parent@example.com",
        password: "sunny green treehouse",
        confirmPassword: "sunny green treehouse",
      },
      origin: "http://127.0.0.1:3000",
      supabase: networkErr.client,
      isSubmitting: false,
    });
    expect(res2).toEqual({
      status: "error",
      message: "Unable to connect right now. Check your connection and try again.",
    });
  });
});
