import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { CURRENT_CONSENT_VERSION } from "@/modules/identity";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => ({ requireParent: vi.fn(), reauth: vi.fn(), getUser: vi.fn(), lookup: vi.fn(), insert: vi.fn(), writeResult: vi.fn() }));
vi.mock("@/lib/supabase/admin-auth", () => ({ requireUnlockedParentClient: mocks.requireParent }));
vi.mock("@/lib/supabase/parent-reauth", () => ({ reauthenticateParent: mocks.reauth }));

const base = "http://localhost:3000";
const user = { id: "synthetic-parent", email: "parent@example.test" };
const passphrase = "synthetic parent input ";
const consentRow = { id: "synthetic-consent", consent_version: CURRENT_CONSENT_VERSION };
function req(body?: unknown, origin = base) {
  return new NextRequest(base + "/api/family/consent", body === undefined ? {} : {
    method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body),
  });
}
beforeEach(() => {
  mocks.getUser.mockReset().mockResolvedValue({ data: { user }, error: null });
  mocks.reauth.mockReset().mockResolvedValue("verified");
  mocks.lookup.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.writeResult.mockReset().mockResolvedValue({ data: consentRow, error: null });
  const lookup = {
    select: () => lookup, eq: () => lookup, order: () => lookup, limit: () => lookup, maybeSingle: mocks.lookup,
    insert: mocks.insert,
  };
  mocks.insert.mockReset().mockReturnValue({ select: () => ({ single: mocks.writeResult }) });
  mocks.requireParent.mockReset().mockResolvedValue({
    ok: true, userId: user.id, supabase: { auth: { getUser: mocks.getUser }, from: () => lookup },
  });
});
describe("parent consent recording and renewal", () => {
  it("gets confirmed consent state with no caching or mutation", async () => {
    mocks.lookup.mockResolvedValueOnce({ data: consentRow, error: null });
    const response = await GET(req());
    expect(await response.json()).toEqual({ recorded: true, version: CURRENT_CONSENT_VERSION });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.reauth).not.toHaveBeenCalled();
  });
  it("distinguishes lookup outage from confirmed missing consent", async () => {
    mocks.lookup.mockResolvedValueOnce({ data: null, error: { message: "private" } });
    expect((await GET(req())).status).toBe(503);
    expect(await (await GET(req())).json()).toMatchObject({ recorded: false });
  });
  it("denies Child Mode or unauthenticated callers without writing", async () => {
    for (const status of [401, 403]) {
      mocks.requireParent.mockResolvedValueOnce({ ok: false, response: NextResponse.json({ error: "denied" }, { status }) });
      expect((await POST(req({ agreed: true, password: passphrase }))).status).toBe(status);
    }
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.reauth).not.toHaveBeenCalled();
  });
  it("denies foreign origin or missing agreement/password or supplied identity/version/time", async () => {
    expect((await POST(req({ agreed: true, password: passphrase }, "https://different.test"))).status).toBe(403);
    for (const body of [{ agreed: false, password: passphrase }, { agreed: true }, { agreed: true, password: "" },
      { agreed: true, password: passphrase, parentId: "other" }, { agreed: true, password: passphrase, version: "other" },
      { agreed: true, password: passphrase, agreed_at: "2000-01-01" }, null]) {
      expect((await POST(req(body))).status).toBe(400);
    }
    expect(mocks.requireParent).not.toHaveBeenCalled();
  });
  it.each([["invalid", 403], ["rate_limited", 429], ["unavailable", 503]] as const)(
    "%s password verification never records consent", async (result, status) => {
      mocks.reauth.mockResolvedValueOnce(result);
      expect((await POST(req({ agreed: true, password: passphrase }))).status).toBe(status);
      expect(mocks.insert).not.toHaveBeenCalled();
    }
  );
  it("uses server-derived identity and current version, and lets the DB choose timestamp", async () => {
    const response = await POST(req({ agreed: true, password: passphrase }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ recorded: true, version: CURRENT_CONSENT_VERSION, alreadyRecorded: false });
    expect(mocks.reauth).toHaveBeenCalledWith(user, passphrase);
    expect(mocks.insert).toHaveBeenCalledWith({ parent_id: user.id, consent_version: CURRENT_CONSENT_VERSION });
  });
  it("never claims success on an unconfirmed write or uncertain consent read", async () => {
    mocks.writeResult.mockResolvedValueOnce({ data: null, error: { message: "private" } });
    expect((await POST(req({ agreed: true, password: passphrase }))).status).toBe(503);
    mocks.insert.mockClear();
    mocks.lookup.mockResolvedValueOnce({ data: null, error: { message: "private" } });
    expect((await POST(req({ agreed: true, password: passphrase }))).status).toBe(503);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("returns success on a sequential retry without a duplicate record", async () => {
    mocks.lookup.mockResolvedValueOnce({ data: consentRow, error: null });
    expect(await (await POST(req({ agreed: true, password: passphrase }))).json()).toMatchObject({ recorded: true, alreadyRecorded: true });
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});
