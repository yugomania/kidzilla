// Projection job builder for child_daily_summary and child_objective_summary.
// Reads raw learning_events, attempts, and objective_mastery ONLY inside this projection module.

import type { SupabaseClient } from "@supabase/supabase-js";
import { readCompleteRows } from "@/lib/supabase/complete-read";
import { syncChildRewards, type RewardSummary } from "@/modules/rewards";
import {
  calculateActiveTimeSecondsForDay,
  getLocalDateString,
  performLessonTransition,
  type ActiveTimeEventInput,
} from "@/modules/sessions";
import type { MasteryStatus, SubjectCode } from "@/types/database.types";

export interface RawEventForProjection {
  lesson_id: string;
  event_type: string;
  payload: Record<string, unknown> | null;
  created_at: string;
}

export interface RawAttemptForProjection {
  question_id: string;
  is_correct: boolean;
  attempted_at: string;
}

export interface ComputedDailySummary {
  child_id: string;
  local_date: string;
  lessons_completed: number;
  active_minutes: number;
  questions_answered: number;
  correct_count: number;
  last_updated_at: string;
}

export interface RebuildProjectionsResult {
  childrenProcessed: number;
  dailyRowsUpserted: number;
  objectiveRowsUpserted: number;
  lastUpdatedAt: string;
}

/**
 * Pure computation of child_daily_summary rows in the parent's timezone.
 * Safe and deterministic when rerun; changing timezone recomputes day boundaries cleanly.
 */
export function computeDailySummaryRows(params: {
  childId: string;
  events: ReadonlyArray<RawEventForProjection>;
  attempts: ReadonlyArray<RawAttemptForProjection>;
  timeZone: string;
  videoDurationSecondsByLessonId?: ReadonlyMap<string, number>;
  nowIso?: string;
}): ComputedDailySummary[] {
  const updatedIso = params.nowIso ?? new Date().toISOString();
  const dateSet = new Set<string>();

  const activeEvents: ActiveTimeEventInput[] = params.events.map((e) => ({
    lessonId: e.lesson_id,
    eventType: e.event_type,
    payload: e.payload,
    createdAt: e.created_at,
  }));

  const completedLessonsByDate = new Map<string, Set<string>>();
  for (const ev of params.events) {
    const localDate = getLocalDateString(new Date(ev.created_at), params.timeZone);
    dateSet.add(localDate);
    if (ev.event_type === "lesson_completed") {
      if (!completedLessonsByDate.has(localDate)) {
        completedLessonsByDate.set(localDate, new Set<string>());
      }
      completedLessonsByDate.get(localDate)!.add(ev.lesson_id);
    }
  }

  const attemptsStatsByDate = new Map<string, { answered: number; correct: number }>();
  for (const att of params.attempts) {
    const localDate = getLocalDateString(new Date(att.attempted_at), params.timeZone);
    dateSet.add(localDate);
    const current = attemptsStatsByDate.get(localDate) ?? { answered: 0, correct: 0 };
    current.answered += 1;
    if (att.is_correct) current.correct += 1;
    attemptsStatsByDate.set(localDate, current);
  }

  const rows: ComputedDailySummary[] = [];
  for (const localDate of Array.from(dateSet).sort()) {
    const activeSeconds = calculateActiveTimeSecondsForDay({
      events: activeEvents,
      targetDateYYYYMMDD: localDate,
      timeZone: params.timeZone,
      videoDurationSecondsByLessonId: params.videoDurationSecondsByLessonId,
    });
    const attStats = attemptsStatsByDate.get(localDate) ?? { answered: 0, correct: 0 };
    const completedCount = completedLessonsByDate.get(localDate)?.size ?? 0;

    rows.push({
      child_id: params.childId,
      local_date: localDate,
      lessons_completed: completedCount,
      active_minutes: Math.round(activeSeconds / 60),
      questions_answered: attStats.answered,
      correct_count: attStats.correct,
      last_updated_at: updatedIso,
    });
  }

  return rows;
}

/**
 * Idempotent projection builder for one child:
 * - Recomputes child_daily_summary and child_objective_summary
 * - Deletes any stale rows (e.g. shifted dates after a parent timezone change)
 * - Safe to rerun repeatedly with identical output
 */
export async function buildChildProjections(params: {
  supabase: SupabaseClient;
  childId: string;
  now?: Date;
}): Promise<{ dailyRowsCount: number; objectiveRowsCount: number; lastUpdatedAt: string }> {
  const nowIso = (params.now ?? new Date()).toISOString();

  const { supabase, childId } = params;
  const { data: childRow, error: childError } = await supabase
    .from("children").select("id, parent_id").eq("id", childId).maybeSingle();
  if (childError) throw new Error("Could not read learner for projection.");
  if (!childRow) return { dailyRowsCount: 0, objectiveRowsCount: 0, lastUpdatedAt: nowIso };

  const { data: parentRow, error: parentError } = await supabase
    .from("parents").select("timezone").eq("id", childRow.parent_id).maybeSingle();
  if (parentError || !parentRow) throw new Error("Could not read learner timezone.");
  const timeZone = (parentRow.timezone as string | undefined) || "Africa/Lagos";

  // Finish and validate all reads before touching either existing projection.
  // Exact counts and stable ordering prevent PostgREST's row cap from silently
  // dropping history; count changes during a scan fail closed and can be retried.
  const [eventRows, attemptRows, masteryList, existingDaily, existingObjRows] = await Promise.all([
    readCompleteRows((from, to) => supabase.from("learning_events")
      .select("id, lesson_id, event_type, payload, created_at", { count: "exact" })
      .eq("child_id", childId).order("created_at").order("id").range(from, to), "Could not read learning events."),
    readCompleteRows((from, to) => supabase.from("attempts")
      .select("id, question_id, is_correct, attempted_at", { count: "exact" })
      .eq("child_id", childId).order("attempted_at").order("id").range(from, to), "Could not read learning attempts."),
    readCompleteRows((from, to) => supabase.from("objective_mastery")
      .select("id, objective_id, status, attempts_count, recent_attempts_count, recent_correct_count, last_attempted_at", { count: "exact" })
      .eq("child_id", childId).order("id").range(from, to), "Could not read objective mastery."),
    readCompleteRows((from, to) => supabase.from("child_daily_summary")
      .select("id, local_date", { count: "exact" }).eq("child_id", childId).order("id").range(from, to), "Could not read saved daily summaries."),
    readCompleteRows((from, to) => supabase.from("child_objective_summary")
      .select("id, objective_id", { count: "exact" }).eq("child_id", childId).order("id").range(from, to), "Could not read saved objective summaries."),
  ]);
  const rawEvents = eventRows as RawEventForProjection[];
  const rawAttempts = attemptRows as RawAttemptForProjection[];

  const watchedLessonIds = Array.from(new Set(rawEvents
    .filter((e) => e.event_type === "step_transition" && e.payload?.toStep === "watching")
    .map((e) => e.lesson_id)));
  const videoDurationMap = new Map<string, number>();
  for (let offset = 0; offset < watchedLessonIds.length; offset += 100) {
    const ids = watchedLessonIds.slice(offset, offset + 100);
    const [resources, candidates] = await Promise.all([
      readCompleteRows((from, to) => supabase.from("lesson_resources")
        .select("id, lesson_id, duration_seconds, rank", { count: "exact" }).in("lesson_id", ids)
        .eq("status", "approved").order("rank").order("id").range(from, to), "Could not read video durations."),
      readCompleteRows((from, to) => supabase.from("video_candidates")
        .select("id, lesson_id, duration_seconds, rank", { count: "exact" }).in("lesson_id", ids)
        .eq("status", "approved").order("rank").order("id").range(from, to), "Could not read candidate video durations."),
    ]);
    for (const r of resources) {
      if (!videoDurationMap.has(r.lesson_id) && typeof r.duration_seconds === "number") {
        videoDurationMap.set(r.lesson_id, r.duration_seconds);
      }
    }
    const candidateLessons = new Set<string>();
    for (const c of candidates) {
      if (!candidateLessons.has(c.lesson_id) && typeof c.duration_seconds === "number") {
        candidateLessons.add(c.lesson_id);
        videoDurationMap.set(c.lesson_id, c.duration_seconds);
      }
    }
  }

  const dailyRows = computeDailySummaryRows({
    childId, events: rawEvents, attempts: rawAttempts, timeZone,
    videoDurationSecondsByLessonId: videoDurationMap, nowIso,
  });
  const activeDatesSet = new Set(dailyRows.map((d) => d.local_date));
  const staleDailyIds = existingDaily.filter((r) => !activeDatesSet.has(r.local_date)).map((r) => r.id);

  const objIds = masteryList.map((m) => m.objective_id as string);
  const subjectByObjId = new Map<string, SubjectCode>();
  if (objIds.length > 0) {
    const [lessons, topics, strands, subjects] = await Promise.all([
      readCompleteRows((from, to) => supabase.from("lessons").select("id, topic_id", { count: "exact" }).order("id").range(from, to), "Could not read lesson metadata."),
      readCompleteRows((from, to) => supabase.from("topics").select("id, strand_id", { count: "exact" }).order("id").range(from, to), "Could not read topic metadata."),
      readCompleteRows((from, to) => supabase.from("strands").select("id, subject_id", { count: "exact" }).order("id").range(from, to), "Could not read strand metadata."),
      readCompleteRows((from, to) => supabase.from("subjects").select("id, code", { count: "exact" }).order("id").range(from, to), "Could not read subject metadata."),
    ]);
    const subjectCodeMap = new Map(subjects.map((s) => [s.id, s.code as SubjectCode]));
    const strandSubjMap = new Map(strands.map((st) => [st.id, subjectCodeMap.get(st.subject_id)]));
    const topicSubjMap = new Map(topics.map((t) => [t.id, strandSubjMap.get(t.strand_id)]));
    const lessonSubjMap = new Map(lessons.map((l) => [l.id, topicSubjMap.get(l.topic_id)]));
    for (let offset = 0; offset < objIds.length; offset += 100) {
      const ids = objIds.slice(offset, offset + 100);
      const objs = await readCompleteRows((from, to) => supabase.from("objectives")
        .select("id, lesson_id", { count: "exact" }).in("id", ids).order("id").range(from, to), "Could not read objective metadata.");
      for (const o of objs) {
        const code = lessonSubjMap.get(o.lesson_id);
        if (code) subjectByObjId.set(o.id, code);
      }
    }
    if (objIds.some(id => !subjectByObjId.has(id))) throw new Error("Incomplete objective metadata; existing progress retained.");
  }

  const objectiveRows = masteryList.map((m) => ({
    child_id: childId,
    objective_id: m.objective_id as string,
    subject_code: subjectByObjId.get(m.objective_id as string)!,
    mastery_status: m.status as MasteryStatus,
    attempts_count: Number(m.attempts_count ?? 0),
    recent_attempts_count: Number(m.recent_attempts_count ?? 0),
    recent_correct_count: Number(m.recent_correct_count ?? 0),
    last_attempted_at: (m.last_attempted_at as string | null) ?? null,
    last_updated_at: nowIso,
  }));
  const activeObjSet = new Set(objectiveRows.map((o) => o.objective_id));
  const staleObjIds = existingObjRows.filter((r) => !activeObjSet.has(r.objective_id)).map((r) => r.id);

  // Upsert both sets before removing stale rows. An upsert failure may leave
  // a partial refresh (no transaction yet), but it must never delete history.
  for (let offset = 0; offset < dailyRows.length; offset += 500) {
    const { error } = await supabase.from("child_daily_summary")
      .upsert(dailyRows.slice(offset, offset + 500), { onConflict: "child_id,local_date" });
    if (error) throw new Error("Could not save daily summaries.");
  }
  for (let offset = 0; offset < objectiveRows.length; offset += 500) {
    const { error } = await supabase.from("child_objective_summary")
      .upsert(objectiveRows.slice(offset, offset + 500), { onConflict: "child_id,objective_id" });
    if (error) throw new Error("Could not save objective summaries.");
  }

  // Never delete rows written by a newer rebuild. The complete transaction
  // boundary and serialized reconciliation job are separate schema work.
  for (let offset = 0; offset < staleDailyIds.length; offset += 100) {
    const { error } = await supabase.from("child_daily_summary").delete()
      .eq("child_id", childId).in("id", staleDailyIds.slice(offset, offset + 100)).lte("last_updated_at", nowIso);
    if (error) throw new Error("Could not remove stale daily summaries.");
  }
  for (let offset = 0; offset < staleObjIds.length; offset += 100) {
    const { error } = await supabase.from("child_objective_summary").delete()
      .eq("child_id", childId).in("id", staleObjIds.slice(offset, offset + 100)).lte("last_updated_at", nowIso);
    if (error) throw new Error("Could not remove stale objective summaries.");
  }

  return {
    dailyRowsCount: dailyRows.length,
    objectiveRowsCount: objectiveRows.length,
    lastUpdatedAt: nowIso,
  };
}

/**
 * Rebuilds projections for all accessible children (or a provided childIds list).
 */
export async function rebuildAllChildProjections(params: {
  supabase: SupabaseClient;
  childIds?: string[];
  now?: Date;
}): Promise<RebuildProjectionsResult> {
  let targetIds = params.childIds;
  if (!targetIds || targetIds.length === 0) {
    const childrenRows = await readCompleteRows((from, to) => params.supabase.from("children").select("id", { count: "exact" }).order("id").range(from, to), "Could not list children for projection rebuild.");
    targetIds = childrenRows.map((c) => c.id as string);
  }

  let dailyRowsUpserted = 0;
  let objectiveRowsUpserted = 0;
  const lastUpdatedAt = (params.now ?? new Date()).toISOString();

  for (const childId of targetIds) {
    const res = await buildChildProjections({
      supabase: params.supabase,
      childId,
      now: params.now,
    });
    dailyRowsUpserted += res.dailyRowsCount;
    objectiveRowsUpserted += res.objectiveRowsCount;
  }

  return {
    childrenProcessed: targetIds.length,
    dailyRowsUpserted,
    objectiveRowsUpserted,
    lastUpdatedAt,
  };
}

/**
 * Transitions a lesson from 'assignment' -> 'completed' and automatically triggers
 * both idempotent rewards calculation and child_daily_summary / child_objective_summary projections.
 */
export async function completeLessonAndUpdateProjections(params: {
  supabase: SupabaseClient;
  activeChildId: string;
  targetChildId: string;
  lessonId: string;
  assignmentScore: number;
  assignmentTotal: number;
  now?: Date;
}): Promise<{
  rewards: RewardSummary;
  projections: { dailyRowsCount: number; objectiveRowsCount: number; lastUpdatedAt: string };
}> {
  await performLessonTransition({
    supabase: params.supabase,
    activeChildId: params.activeChildId,
    targetChildId: params.targetChildId,
    lessonId: params.lessonId,
    fromStep: "assignment",
    toStep: "completed",
    assignmentScore: params.assignmentScore,
    assignmentTotal: params.assignmentTotal,
  });

  const [rewards, projections] = await Promise.all([
    syncChildRewards({
      supabase: params.supabase,
      childId: params.activeChildId,
      now: params.now,
    }),
    buildChildProjections({
      supabase: params.supabase,
      childId: params.activeChildId,
      now: params.now,
    }),
  ]);

  return { rewards, projections };
}
