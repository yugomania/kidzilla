import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reauthenticateParent } from "./parent-reauth";

const mocks = vi.hoisted(() => ({ create: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.create }));

const parent = { id: "parent-test", email: "parent-test@example.test" };
const passphrase = "synthetic verification input ";
const success = { data: { user: { id: parent.id }, session: { user: { id: parent.id } } }, error: null };
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "fixture-anon");
  mocks.create.mockReset().mockReturnValue({ auth: { signInWithPassword: mocks.signIn, signOut: mocks.signOut } });
  mocks.signIn.mockReset().mockResolvedValue(success);
  mocks.signOut.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => vi.unstubAllEnvs());
describe("isolated parent verification session", () => {
  it("uses anon credentials and an ephemeral client; revokes only the verification session", async () => {
    expect(await reauthenticateParent(parent, passphrase)).toBe("verified");
    expect(mocks.create).toHaveBeenCalledWith("http://localhost:54321", "fixture-anon", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    expect(mocks.signIn).toHaveBeenCalledWith({ email: parent.email, password: passphrase });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("denies a mismatched identity and revokes the verification session", async () => {
    mocks.signIn.mockResolvedValue({ data: { user: { id: "other" }, session: { user: { id: "other" } } }, error: null });
    expect(await reauthenticateParent(parent, passphrase)).toBe("invalid");
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it.each([[400, "invalid"], [401, "invalid"], [429, "rate_limited"], [500, "unavailable"]] as const)(
    "maps auth status %s without leaking provider details", async (status, expected) => {
      mocks.signIn.mockResolvedValue({ data: { user: null, session: null }, error: { status, message: "private" } });
      expect(await reauthenticateParent(parent, passphrase)).toBe(expected);
      expect(mocks.signOut).not.toHaveBeenCalled();
    }
  );
  it("denies missing session, cleanup failure, or missing configuration", async () => {
    mocks.signIn.mockResolvedValueOnce({ data: { user: parent, session: null }, error: null });
    expect(await reauthenticateParent(parent, passphrase)).toBe("unavailable");
    mocks.signOut.mockResolvedValueOnce({ error: { status: 500 } });
    expect(await reauthenticateParent(parent, passphrase)).toBe("unavailable");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    expect(await reauthenticateParent(parent, passphrase)).toBe("unavailable");
  });
});
