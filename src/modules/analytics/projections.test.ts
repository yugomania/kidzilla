import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildChildProjections } from "./projections";

type Row = Record<string, unknown>;
const childId = "synthetic-child";
const date = "2026-12-28T12:00:00Z";
type Operation = { childId: string; revision: number; daily: Row[]; objectives: Row[] };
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
    rpc: async (name: string, args: Record<string, unknown>) => {
      if(name==="ensure_learning_revision") return failures.includes("revision") ? {data:null,error:{message:"unavailable"}} : {data:7,error:null};
      if(name!=="apply_learning_projections") throw new Error("Unknown RPC");
      const daily=args.p_daily as Row[], objectives=args.p_objectives as Row[];
      if(failures.includes("atomic-write")) return {data:null,error:{message:"transaction rollback"}};
      writes.push({childId:args.p_child_id as string,revision:args.p_revision as number,daily,objectives});
      return {data:[{out_daily_count:daily.length,out_objective_count:objectives.length,out_updated_at:new Date(date).toISOString()}],error:null};
    },
    from(table: string) {
      const predicates: [string, unknown][] = [];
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
        upsert: () => { throw new Error("direct upsert must not be used"); },
        delete: () => { throw new Error("direct delete must not be used"); },
      };
      return chain;
    },
  } as unknown as SupabaseClient;
  return { client, writes };
}

describe("safe projection reconciliation", () => {
  it.each(["children", "parents", "learning_events", "attempts", "objective_mastery", "lesson_resources", "video_candidates", "lessons", "topics", "strands", "subjects", "objectives" , "revision"])(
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
  it("does not claim synchronized or issue direct writes when the atomic transaction fails", async () => {
    const {client,writes}=fixture(["atomic-write"]);
    await expect(buildChildProjections({supabase:client,childId,now:new Date(date)})).rejects.toThrow("Could not atomically save learning projections");
    expect(writes).toEqual([]);
  });
  it("submits one revision-checked scoped transaction containing both summary sets",async()=>{
    const {client,writes}=fixture();
    expect(await buildChildProjections({supabase:client,childId,now:new Date(date)})).toMatchObject({dailyRowsCount:1,objectiveRowsCount:1});
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({childId,revision:7});
    expect(writes[0].daily[0]).toMatchObject({lessons_completed:1,questions_answered:1,correct_count:1});
    expect(writes[0].objectives[0]).toMatchObject({objective_id:"objective",subject_code:"mathematics"});
  });

});
