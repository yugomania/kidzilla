import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mock = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock("@/lib/supabase/admin-auth", () => ({ requireAdminApiClient: mock.authorize }));
import { GET } from "./route";

const request = () => new NextRequest("http://localhost/api/admin/curriculum");

describe("GET admin curriculum readiness", () => {
  beforeEach(() => { vi.resetAllMocks(); });
  it.each([401, 403])("preserves denial (%s) before any data reads", async status => {
    const denied = NextResponse.json({ error: "denied" }, { status });
    mock.authorize.mockResolvedValue({ ok: false, response: denied });
    const input = request();
    expect(await GET(input)).toBe(denied);
    expect(mock.authorize).toHaveBeenCalledWith(input);
  });
  it("paginates metadata and does not select child data or answer keys", async () => {
    const selections: Array<{ table: string; columns: string; from: number }> = [];
    const supabase = { from: (table: string) => ({
      select: (columns: string) => ({ order: () => ({ range: async (from: number) => {
        selections.push({ table, columns, from });
        return { data: table === "questions" && from === 0
          ? Array.from({ length: 500 }, (_, i) => ({ id: `draft-${i}`, lesson_id: "lesson", status: "draft", is_sample: false, is_assignment: false }))
          : table === "questions" && from === 500 ? [{ id: "last-draft", lesson_id: "lesson", status: "draft" }] : [], error: null };
      }}) }),
    }) };
    mock.authorize.mockResolvedValue({ ok: true, supabase });
    const result = await GET(request());
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect((await result.json()).totals.draftQuestions).toBe(501);
    expect(selections.filter(row => row.table === "questions").map(row => row.from)).toEqual([0, 500]);
    expect(selections.some(row => row.columns.includes("correct_answer") || row.columns === "*" || row.table.startsWith("child"))).toBe(false);
  });
  it("returns 503 instead of false readiness when any required read fails", async () => {
    const supabase = { from: (table: string) => ({
      select: () => ({ order: () => ({ range: async () => table === "lessons"
        ? { data: null, error: { message: "connection failure" } } : { data: [], error: null } }) }),
    }) };
    mock.authorize.mockResolvedValue({ ok: true, supabase });
    const result = await GET(request());
    expect(result.status).toBe(503);
    expect((await result.json()).totals).toBeUndefined();
  });
});
