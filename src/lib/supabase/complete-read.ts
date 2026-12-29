// PostgREST caps result rows (typically 1,000). A partial/failed fetch must
// never be interpreted as a complete empty or shortened reward/history ledger.
export const COMPLETE_READ_PAGE_SIZE = 500;
const MAX_ROWS = 50_000;

export async function readCompleteRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{
    data: T[] | null;
    error: unknown;
    count: number | null;
  }>,
  message: string,
): Promise<T[]> {
  const rows: T[] = [];
  const observedIds = new Set<string | number>();
  let expected: number | undefined;
  for (;;) {
    const page = await fetchPage(rows.length, rows.length + COMPLETE_READ_PAGE_SIZE - 1);
    if (page.error || !Array.isArray(page.data) || page.count === null ||
        !Number.isSafeInteger(page.count) || page.count < 0 || page.count > MAX_ROWS ||
        (expected !== undefined && page.count !== expected)) {
      throw new Error(message);
    }
    expected = page.count;
    if (page.data.length > COMPLETE_READ_PAGE_SIZE || rows.length + page.data.length > expected ||
        (page.data.length === 0 && rows.length < expected)) throw new Error(message);
    // A shifting ordered query may repeat rows even when count stays constant.
    // Every persistence caller selects the table's unique id.
    for (const row of page.data) {
      if (row && typeof row === "object" && "id" in row &&
          (typeof row.id === "string" || typeof row.id === "number")) {
        if (observedIds.has(row.id)) throw new Error(message);
        observedIds.add(row.id);
      }
    }
    rows.push(...page.data);
    if (rows.length === expected) return rows;
  }
}
