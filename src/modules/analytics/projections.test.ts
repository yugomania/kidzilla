import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildChildProjections } from "./projections";

type Row = Record<string, unknown>;
const childId = "synthetic-child";
const date = "2026-12-28T12:00:00Z";
type Operation = { table: string; operation: "upsert" | "delete"; rows?: Row[]; predicates?: [string, unknown][] };
function fixture(failures: string[] = [], missingMetadata = false) {
  const tables: Record<string, Row[]> = {
    children: [{ id: childId, parent_id: "synthetic-parent" }],
    parents: [{ id: "synthetic-parent", timezone: "Africa/Lagos" }],
    learning_events: [
      { id: "event-1", child_id: childId, lesson_id: "lesson", event_type: "step_transition", payload: { fromStep: "not_started", toStep: "watching" }, created_at: date },
      { id: "event-2", child_id: childId, lesson_id: "lesson", event_type: "lesson_completed", payload: {}, created_at: date },
    ],
    attempts: [{ id: "attempt", child_id: childId, question_id: "q", is_correct: true, attempted_at: date }],
    objective_mastery: [{ id: "mastery", child_id: childId, objective_id: "objective", status: "secure", attempts_count: 1, recent_attempts_count: 1, recent_correct_count: 1 }],
    lesson_resources: [{ id: "video", lesson_id: "lesson", duration_seconds: 60, rank: 1, status: "approved" }],
    video_candidates: [],
    lessons: [{ id: "lesson", topic_id: "topic" }],
    topics: [{ id: "topic", strand_id: "strand" }],
    strands: [{ id: "strand", subject_id: "subject" }],
    subjects: [{ id: "subject", code: "mathematics" }],
    objectives: missingMetadata ? [] : [{ id: "objective", lesson_id: "lesson" }],
    child_daily_summary: [{ id: "stale-day", child_id: childId, local_date: "2026-12-27" }],
    child_objective_summary: [{ id: "stale-obj", child_id: childId, objective_id: "old-objective" }],
  };
  const writes: Operation[] = [];
  const client = {
    from(table: string) {
      const predicates: [string, unknown][] = [];
      let deleting = false;
      const read = () => tables[table].filter(r => predicates.every(([col, val]) => Array.isArray(val) ? val.includes(r[col]) : r[col] === val));
      const chain = {
        select: () => chain, order: () => chain,
        eq: (key: string, value: unknown) => { predicates.push([key, value]); return chain; },
        in: (key: string, value: unknown[]) => { predicates.push([key, value]); return chain; },
        lte: (key: string, value: unknown) => { predicates.push([key, value]); return chain; },
        range: async (from: number, to: number) => failures.includes(table)
          ? { data: null, count: null, error: { message: "backend failure" } }
          : { data: read().slice(from, to + 1), count: read().length, error: null },
        maybeSingle: async () => failures.includes(table)
          ? { data: null, error: { message: "backend failure" } } : { data: read()[0] ?? null, error: null },
        upsert: async (rows: Row[]) => {
          writes.push({ table, operation: "upsert", rows });
          return { error: failures.includes(table + ":upsert") ? { message: "write failure" } : null };
        },
        delete: () => { deleting = true; return chain; },
        then: (resolve: (value: { error: unknown }) => void) => {
          if (!deleting) throw new Error("unexpected unpaginated read");
          writes.push({ table, operation: "delete", predicates: [...predicates] });
          resolve({ error: failures.includes(table + ":delete") ? { message: "delete failure" } : null });
        },
      };
      return chain;
    },
  } as unknown as SupabaseClient;
  return { client, writes };
}

describe("safe projection reconciliation", () => {
  it.each(["children", "parents", "learning_events", "attempts", "objective_mastery", "lesson_resources", "video_candidates", "lessons", "topics", "strands", "subjects", "objectives", "child_daily_summary", "child_objective_summary"])(
    "preserves saved summaries when %s read fails", async (failed) => {
      const { client, writes } = fixture([failed]);
      await expect(buildChildProjections({ supabase: client, childId, now: new Date(date) })).rejects.toThrow();
      expect(writes).toEqual([]);
    }
  );
  it("refuses incomplete curriculum metadata, rather than deleting progress", async () => {
    const { client, writes } = fixture([], true);
    await expect(buildChildProjections({ supabase: client, childId, now: new Date(date) })).rejects.toThrow("Incomplete objective metadata");
    expect(writes).toEqual([]);
  });
  it.each(["child_daily_summary", "child_objective_summary"])(
    "does not delete stale history when %s upsert fails", async table => {
      const { client, writes } = fixture([table + ":upsert"]);
      await expect(buildChildProjections({ supabase: client, childId, now: new Date(date) })).rejects.toThrow();
      expect(writes.every(w => w.operation === "upsert")).toBe(true);
    }
  );
  it("upserts both summaries before scoped, age-bounded stale cleanup", async () => {
    const { client, writes } = fixture();
    expect(await buildChildProjections({ supabase: client, childId, now: new Date(date) })).toMatchObject({ dailyRowsCount: 1, objectiveRowsCount: 1 });
    expect(writes.map(w => [w.table, w.operation])).toEqual([
      ["child_daily_summary", "upsert"], ["child_objective_summary", "upsert"],
      ["child_daily_summary", "delete"], ["child_objective_summary", "delete"],
    ]);
    expect(writes[0].rows?.[0]).toMatchObject({ lessons_completed: 1, questions_answered: 1, correct_count: 1 });
    expect(writes[1].rows?.[0]).toMatchObject({ objective_id: "objective", subject_code: "mathematics" });
    expect(writes[2].predicates).toEqual([["child_id", childId], ["id", ["stale-day"]], ["last_updated_at", date.replace("Z", ".000Z")]]);
  });
  it("reports cleanup failure instead of claiming synchronized", async () => {
    const { client } = fixture(["child_daily_summary:delete"]);
    await expect(buildChildProjections({ supabase: client, childId, now: new Date(date) })).rejects.toThrow("Could not remove stale daily summaries");
  });
});
