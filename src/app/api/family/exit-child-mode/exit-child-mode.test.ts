import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ACTIVE_CHILD_COOKIE } from "@/lib/supabase/admin-auth";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), reauth: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock("@/lib/supabase/parent-reauth", () => ({ reauthenticateParent: mocks.reauth }));

const base = "http://localhost:3000";
const parent = { id: "parent-test", email: "parent-test@example.test" };
const input = "a synthetic passphrase ";
function req(body: unknown, { origin = base, active = true } = {}) {
  const headers = new Headers({ "content-type": "application/json" });
  if (origin) headers.set("origin", origin);
  if (active) headers.set("cookie", `${ACTIVE_CHILD_COOKIE}=child-test`);
  return new NextRequest(base + "/api/family/exit-child-mode", {
    method: "POST", headers, body: JSON.stringify(body),
  });
}
async function denied(body: unknown, status: number, options?: { origin?: string; active?: boolean }) {
  const response = await POST(req(body, options));
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.cookies.get(ACTIVE_CHILD_COOKIE)).toBeUndefined();
  expect(await response.json()).not.toHaveProperty("unlocked", true);
}

beforeEach(() => {
  mocks.getUser.mockReset().mockResolvedValue({ data: { user: parent }, error: null });
  mocks.reauth.mockReset().mockResolvedValue("verified");
});
describe("Parent password gate", () => {
  it("rejects legacy arithmetic, malformed or client-supplied identity", async () => {
    for (const body of [
      { question: "What is 21 + 25?", answer: 46 }, { password: "" },
      { password: "x".repeat(129) }, { password: 123 }, null, [],
      { password: input, email: "another@example.test" }, { password: input, userId: "another" },
    ]) await denied(body, 400);
    expect(mocks.reauth).not.toHaveBeenCalled();
  });

  it("rejects foreign or absent origin before auth", async () => {
    await denied({ password: input }, 403, { origin: "https://evil.test" });
    await denied({ password: input }, 403, { origin: "" });
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.reauth).not.toHaveBeenCalled();
  });

  it("requires a verified current user and active Child Mode", async () => {
    await denied({ password: input }, 409, { active: false });
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    await denied({ password: input }, 401);
    mocks.getUser.mockResolvedValueOnce({ data: { user: { id: parent.id } }, error: null });
    await denied({ password: input }, 401);
    expect(mocks.reauth).not.toHaveBeenCalled();
  });

  it("clears only the active-child cookie after correct parent identity/password", async () => {
    const response = await POST(req({ password: input }));
    expect(mocks.reauth).toHaveBeenCalledWith(parent, input);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ unlocked: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.cookies.get(ACTIVE_CHILD_COOKIE)).toMatchObject({
      value: "", maxAge: 0, httpOnly: true, sameSite: "lax", path: "/",
    });
    expect(response.cookies.getAll()).toHaveLength(1);
  });

  it.each([["invalid", 403], ["rate_limited", 429], ["unavailable", 503]] as const)(
    "%s fails closed without clearing the child cookie", async (result, status) => {
      mocks.reauth.mockResolvedValueOnce(result);
      await denied({ password: input }, status);
    }
  );

  it("fails closed when authentication service throws", async () => {
    mocks.reauth.mockRejectedValueOnce(new Error("private provider details"));
    const response = await POST(req({ password: input }));
    expect(response.status).toBe(503);
    expect(response.cookies.get(ACTIVE_CHILD_COOKIE)).toBeUndefined();
    expect(JSON.stringify(await response.json())).not.toContain("private provider details");
  });
});
