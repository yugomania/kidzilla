import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/supabase/child-access", () => ({
  requireAuthorizedChildSession: mocks.authorize,
  noStoreJson: (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } }),
}));
vi.mock("@/modules/rewards", () => ({ fetchChildRewards: mocks.read }));

import { GET } from "./route";

const request = () => new NextRequest("http://localhost/api/child/rewards?childId=other-child");
const summary = { childId: "active-child", stars: 4, points: 60, badges: [], currentStreakDays: 1 };
const authenticated = {
  ok: true,
  child: { id: "active-child", first_name: "A learner", grade_level: "grade_1", parent_id: "parent", created_at: "private" },
  supabase: { name: "rls-scoped-session" },
};

describe("GET active child rewards", () => {
  beforeEach(() => { vi.resetAllMocks(); });
  it("does not trust a child id supplied by the caller; returns only the active learner's summary", async () => {
    mocks.authorize.mockResolvedValue(authenticated);
    mocks.read.mockResolvedValue(summary);
    const input = request();
    const result = await GET(input);
    expect(mocks.authorize).toHaveBeenCalledWith(input);
    expect(mocks.read).toHaveBeenCalledWith({ supabase: authenticated.supabase, childId: "active-child" });
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(await result.json()).toEqual({ child: { id: "active-child", firstName: "A learner", gradeLevel: "grade_1" }, rewards: summary });
  });
  it.each([401, 403])("preserves the authorization denial %s and never reads rewards", async status => {
    const denial = NextResponse.json({ code: status === 401 ? "UNAUTHORIZED" : "CONSENT_REQUIRED" }, { status });
    mocks.authorize.mockResolvedValue({ ok: false, response: denial });
    expect(await GET(request())).toBe(denial);
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("reports an unavailable summary rather than fake zero stars on a transient database failure", async () => {
    mocks.authorize.mockResolvedValue(authenticated);
    mocks.read.mockRejectedValue(new Error("database unavailable"));
    const result = await GET(request());
    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({ code: "REWARDS_UNAVAILABLE" });
    expect(result.headers.get("cache-control")).toBe("no-store");
  });
});
