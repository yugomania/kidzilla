import { describe, expect, it, vi } from "vitest";
import { readCompleteRows } from "./complete-read";

describe("complete bounded PostgREST reads", () => {
  it("reads beyond the default 1,000 row cap, in exact ordered pages", async () => {
    const rows = Array.from({ length: 1_237 }, (_, id) => ({ id }));
    const fetch = vi.fn(async (start: number, end: number) => ({ data: rows.slice(start, end + 1), count: rows.length, error: null }));
    expect(await readCompleteRows(fetch, "history unavailable")).toEqual(rows);
    expect(fetch.mock.calls).toEqual([[0, 499], [500, 999], [1000, 1499]]);
  });
  it("uses actual page length when the server row cap is smaller than requested", async () => {
    const rows = Array.from({ length: 701 }, (_, id) => id);
    const fetch = vi.fn(async (start: number) => ({ data: rows.slice(start, start + 200), count: rows.length, error: null }));
    expect(await readCompleteRows(fetch, "history unavailable")).toEqual(rows);
    expect(fetch.mock.calls.map(c => c[0])).toEqual([0, 200, 400, 600]);
  });
  it("allows confirmed empty data", async () => {
    expect(await readCompleteRows(async () => ({ data: [], count: 0, error: null }), "unavailable")).toEqual([]);
  });
  it.each([
    { data: [], count: null, error: null },
    { data: [], count: 1, error: null },
    { data: [1], count: 0, error: null },
    { data: null, count: 0, error: null },
    { data: [], count: 50_001, error: null },
    { data: [], count: 0, error: { message: "provider details" } },
  ])("rejects missing, inconsistent, oversized, or failed data", async (page) => {
    await expect(readCompleteRows(async () => page, "history unavailable")).rejects.toThrow("history unavailable");
  });
  it("throws on a second-page failure or changing count instead of returning a partial total", async () => {
    for (const next of [
      { data: null, count: 2, error: { message: "private" } },
      { data: [2], count: 3, error: null },
    ]) {
      const fetch = vi.fn().mockResolvedValueOnce({ data: [1], count: 2, error: null }).mockResolvedValueOnce(next);
      await expect(readCompleteRows(fetch, "unavailable")).rejects.toThrow("unavailable");
      expect(fetch).toHaveBeenCalledTimes(2);
    }
  });
  it("rejects duplicated row IDs when the live result shifts between pages", async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ data: [{ id: "same" }], count: 2, error: null })
      .mockResolvedValueOnce({ data: [{ id: "same" }], count: 2, error: null });
    await expect(readCompleteRows(fetch, "unavailable")).rejects.toThrow("unavailable");
  });

});
