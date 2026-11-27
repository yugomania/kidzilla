// Projection job builder for child_daily_summary and child_objective_summary.
// Reads raw learning_events, attempts, and objective_mastery ONLY inside this projection module.

import type { SupabaseClient } from "@supabase/supabase-js";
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

  const { data: childRow } = await params.supabase
    .from("children")
    .select("id, parent_id")
    .eq("id", params.childId)
    .maybeSingle();

  if (!childRow) {
    return { dailyRowsCount: 0, objectiveRowsCount: 0, lastUpdatedAt: nowIso };
  }

  const { data: parentRow } = await params.supabase
    .from("parents")
    .select("timezone")
    .eq("id", childRow.parent_id)
    .maybeSingle();

  const timeZone = (parentRow?.timezone as string | undefined) || "Africa/Lagos";

  const [{ data: eventRows }, { data: attemptRows }, { data: masteryRows }] = await Promise.all([
    params.supabase
      .from("learning_events")
      .select("lesson_id, event_type, payload, created_at")
      .eq("child_id", params.childId)
      .order("created_at", { ascending: true }),
    params.supabase
      .from("attempts")
      .select("question_id, is_correct, attempted_at")
      .eq("child_id", params.childId)
      .order("attempted_at", { ascending: true }),
    params.supabase
      .from("objective_mastery")
      .select("objective_id, status, attempts_count, recent_attempts_count, recent_correct_count, last_attempted_at")
      .eq("child_id", params.childId),
  ]);

  const rawEvents = (eventRows ?? []) as RawEventForProjection[];
  const rawAttempts = (attemptRows ?? []) as RawAttemptForProjection[];

  // Lookup primary video durations for watching steps
  const watchedLessonIds = Array.from(
    new Set(
      rawEvents
        .filter((e) => e.event_type === "step_transition" && e.payload?.toStep === "watching")
        .map((e) => e.lesson_id)
    )
  );
  const videoDurationMap = new Map<string, number>();
  if (watchedLessonIds.length > 0) {
    const [{ data: resources }, { data: candidates }] = await Promise.all([
      params.supabase
        .from("lesson_resources")
        .select("lesson_id, duration_seconds, rank")
        .in("lesson_id", watchedLessonIds)
        .eq("status", "approved")
        .order("rank", { ascending: true }),
      params.supabase
        .from("video_candidates")
        .select("lesson_id, duration_seconds, rank")
        .in("lesson_id", watchedLessonIds)
        .eq("status", "approved")
        .order("rank", { ascending: true }),
    ]);

    for (const r of resources ?? []) {
      const lid = r.lesson_id as string;
      if (!videoDurationMap.has(lid) && typeof r.duration_seconds === "number") {
        videoDurationMap.set(lid, r.duration_seconds);
      }
    }
    for (const c of candidates ?? []) {
      const lid = c.lesson_id as string;
      if (typeof c.duration_seconds === "number") {
        videoDurationMap.set(lid, c.duration_seconds);
      }
    }
  }

  // 1. Build child_daily_summary rows
  const dailyRows = computeDailySummaryRows({
    childId: params.childId,
    events: rawEvents,
    attempts: rawAttempts,
    timeZone,
    videoDurationSecondsByLessonId: videoDurationMap,
    nowIso,
  });

  const activeDatesSet = new Set(dailyRows.map((d) => d.local_date));
  const { data: existingDaily } = await params.supabase
    .from("child_daily_summary")
    .select("id, local_date")
    .eq("child_id", params.childId);

  const staleDailyIds = (existingDaily ?? [])
    .filter((r) => !activeDatesSet.has(r.local_date as string))
    .map((r) => r.id as string);

  if (staleDailyIds.length > 0) {
    await params.supabase.from("child_daily_summary").delete().in("id", staleDailyIds);
  }

  if (dailyRows.length > 0) {
    const { error: dailyUpsertErr } = await params.supabase
      .from("child_daily_summary")
      .upsert(dailyRows, { onConflict: "child_id,local_date" });
    if (dailyUpsertErr) {
      throw new Error(`Failed to upsert child_daily_summary: ${dailyUpsertErr.message}`);
    }
  }

  // 2. Build child_objective_summary rows from objective_mastery + curriculum subject lookup
  const masteryList = masteryRows ?? [];
  const objIds = masteryList.map((m) => m.objective_id as string);
  const subjectByObjId = new Map<string, SubjectCode>();

  if (objIds.length > 0) {
    const [{ data: objs }, { data: lessons }, { data: topics }, { data: strands }, { data: subjects }] =
      await Promise.all([
        params.supabase.from("objectives").select("id, lesson_id").in("id", objIds),
        params.supabase.from("lessons").select("id, topic_id"),
        params.supabase.from("topics").select("id, strand_id"),
        params.supabase.from("strands").select("id, subject_id"),
        params.supabase.from("subjects").select("id, code"),
      ]);

    const subjectCodeMap = new Map((subjects ?? []).map((s) => [s.id as string, s.code as SubjectCode]));
    const strandSubjMap = new Map(
      (strands ?? []).map((st) => [st.id as string, subjectCodeMap.get(st.subject_id as string)])
    );
    const topicSubjMap = new Map(
      (topics ?? []).map((t) => [t.id as string, strandSubjMap.get(t.strand_id as string)])
    );
    const lessonSubjMap = new Map(
      (lessons ?? []).map((l) => [l.id as string, topicSubjMap.get(l.topic_id as string)])
    );

    for (const o of objs ?? []) {
      const code = lessonSubjMap.get(o.lesson_id as string);
      if (code) subjectByObjId.set(o.id as string, code);
    }
  }

  const objectiveRows = masteryList
    .filter((m) => subjectByObjId.has(m.objective_id as string))
    .map((m) => ({
      child_id: params.childId,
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
  const { data: existingObjRows } = await params.supabase
    .from("child_objective_summary")
    .select("id, objective_id")
    .eq("child_id", params.childId);

  const staleObjIds = (existingObjRows ?? [])
    .filter((r) => !activeObjSet.has(r.objective_id as string))
    .map((r) => r.id as string);

  if (staleObjIds.length > 0) {
    await params.supabase.from("child_objective_summary").delete().in("id", staleObjIds);
  }

  if (objectiveRows.length > 0) {
    const { error: objUpsertErr } = await params.supabase
      .from("child_objective_summary")
      .upsert(objectiveRows, { onConflict: "child_id,objective_id" });
    if (objUpsertErr) {
      throw new Error(`Failed to upsert child_objective_summary: ${objUpsertErr.message}`);
    }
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
    const { data: childrenRows } = await params.supabase.from("children").select("id");
    targetIds = (childrenRows ?? []).map((c) => c.id as string);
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
