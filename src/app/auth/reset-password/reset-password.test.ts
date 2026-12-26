import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/modules/identity";

vi.mock("next/headers", () => ({
  cookies: vi.fn().mockResolvedValue({
    get: vi.fn().mockReturnValue(undefined),
    set: vi.fn(),
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

import { resetPassword } from "./actions";

describe("Server-side password reset policy & login compatibility", () => {
  it("rejects passwords shorter than 15 characters on the server", async () => {
    const tooShort = "a".repeat(MIN_PASSWORD_LENGTH - 1);
    const res = await resetPassword(tooShort, tooShort);
    expect(res.error).toBe(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters. Passphrases with spaces are welcome.`
    );
  });

  it("rejects passwords longer than 128 characters on the server", async () => {
    const tooLong = "a".repeat(MAX_PASSWORD_LENGTH + 1);
    const res = await resetPassword(tooLong, tooLong);
    expect(res.error).toBe(
      `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`
    );
  });

  it("rejects mismatched confirmation passwords on the server", async () => {
    const res = await resetPassword("sunny green treehouse", "sunny blue treehouse");
    expect(res.error).toMatch(/do not match/i);
  });

  it("accepts exactly 15 characters and passphrases with spaces past validation", async () => {
    const exact15 = "a".repeat(MIN_PASSWORD_LENGTH);
    const resExact = await resetPassword(exact15, exact15);
    expect(resExact.error).toBe("Your recovery session has expired. Request a new link.");

    const passphrase = "sunny green treehouse";
    const resPass = await resetPassword(passphrase, passphrase);
    expect(resPass.error).toBe("Your recovery session has expired. Request a new link.");
  });

  it("keeps /auth/login password input free of minLength restrictions for existing users", () => {
    const loginSource = fs.readFileSync(
      path.join(process.cwd(), "src/app/auth/login/page.tsx"),
      "utf8"
    );
    expect(loginSource).not.toMatch(/minLength\s*=/);
    expect(loginSource).not.toMatch(/MIN_PASSWORD_LENGTH/);
  });
});
