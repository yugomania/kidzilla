// Daily time limit tracking from append-only learning_events.
// Caps any single gap between events so an idle background tab does not inflate active time.

import {readCompleteRows} from "@/lib/supabase/complete-read";
import type { SupabaseClient } from "@supabase/supabase-js";

export const ACTIVE_TIME_GAP_CAP_SECONDS = 180; // 3 minutes max credit per gap between events
export const DEFAULT_TIME_LIMIT_TIMEZONE = "Africa/Lagos";

export class DailyTimeLimitReachedError extends Error {
  constructor() {
    super("Daily time limit reached. Great work today, see you tomorrow!");
    this.name = "DailyTimeLimitReachedError";
  }
}

export interface DailyTimeLimitStatus {
  localDate: string;
  activeSeconds: number;
  activeMinutes: number;
  dailyLimitMinutes: number;
  limitReached: boolean;
}

export function getLocalDateString(
  date: Date = new Date(),
  timeZone: string = DEFAULT_TIME_LIMIT_TIMEZONE
): string {
  const safeZone = timeZone?.trim() || DEFAULT_TIME_LIMIT_TIMEZONE;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);

    const year = parts.find((p) => p.type === "year")?.value ?? "1970";
    const month = parts.find((p) => p.type === "month")?.value ?? "01";
    const day = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${year}-${month}-${day}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export interface ActiveTimeEventInput {
  lessonId?: string;
  eventType?: string;
  payload?: Record<string, unknown> | null;
  createdAt: string;
}

/**
 * Sums active time (in seconds) for a child on targetDateYYYYMMDD in parent's timezone:
 * - Default gap between events is capped at gapCapSeconds (180s) so idle tabs do not count.
 * - While in the "watching" step for a lesson, allows gaps up to the primary video's known
 *   duration_seconds (from video_candidates / lesson_resources) when greater than 180s.
 */
export function calculateActiveTimeSecondsForDay(params: {
  eventTimestampsIso?: ReadonlyArray<string>;
  events?: ReadonlyArray<ActiveTimeEventInput>;
  targetDateYYYYMMDD: string;
  timeZone?: string;
  gapCapSeconds?: number;
  videoDurationSecondsByLessonId?: ReadonlyMap<string, number>;
}): number {
  const tz = params.timeZone || DEFAULT_TIME_LIMIT_TIMEZONE;
  const defaultCap = params.gapCapSeconds ?? ACTIVE_TIME_GAP_CAP_SECONDS;

  const rawEvents: ActiveTimeEventInput[] =
    params.events && params.events.length > 0
      ? [...params.events]
      : (params.eventTimestampsIso ?? []).map((iso) => ({ createdAt: iso }));

  const dayEvents = rawEvents
    .filter((ev) => getLocalDateString(new Date(ev.createdAt), tz) === params.targetDateYYYYMMDD)
    .map((ev) => ({ ...ev, ms: new Date(ev.createdAt).getTime() }))
    .filter((ev) => !Number.isNaN(ev.ms))
    .sort((a, b) => a.ms - b.ms);

  if (dayEvents.length < 2) return 0;

  let totalSeconds = 0;
  for (let i = 1; i < dayEvents.length; i++) {
    const prev = dayEvents[i - 1];
    const curr = dayEvents[i];
    const gapSeconds = Math.max(0, (curr.ms - prev.ms) / 1000);

    let effectiveCap = defaultCap;
    const isWatchingStep =
      prev.eventType === "step_transition" &&
      prev.payload?.toStep === "watching" &&
      Boolean(prev.lessonId);

    if (isWatchingStep && prev.lessonId) {
      const knownVideoDuration =
        params.videoDurationSecondsByLessonId?.get(prev.lessonId) ?? 0;
      if (knownVideoDuration > effectiveCap) {
        effectiveCap = knownVideoDuration;
      }
    }

    totalSeconds += Math.min(gapSeconds, effectiveCap);
  }

  return Math.floor(totalSeconds);
}

/**
 * Evaluates whether a child has reached their daily time limit in parent's local timezone.
 */
export function evaluateDailyTimeLimit(params: {
  eventTimestampsIso?: ReadonlyArray<string>;
  events?: ReadonlyArray<ActiveTimeEventInput>;
  dailyLimitMinutes: number;
  timeZone?: string;
  now?: Date;
  gapCapSeconds?: number;
  videoDurationSecondsByLessonId?: ReadonlyMap<string, number>;
}): DailyTimeLimitStatus {
  const tz = params.timeZone || DEFAULT_TIME_LIMIT_TIMEZONE;
  const now = params.now ?? new Date();
  const localDate = getLocalDateString(now, tz);
  const activeSeconds = calculateActiveTimeSecondsForDay({
    eventTimestampsIso: params.eventTimestampsIso,
    events: params.events,
    targetDateYYYYMMDD: localDate,
    timeZone: tz,
    gapCapSeconds: params.gapCapSeconds,
    videoDurationSecondsByLessonId: params.videoDurationSecondsByLessonId,
  });

  const activeMinutes = Math.floor(activeSeconds / 60);
  const limitSeconds = Math.max(1, params.dailyLimitMinutes) * 60;

  return {
    localDate,
    activeSeconds,
    activeMinutes,
    dailyLimitMinutes: params.dailyLimitMinutes,
    limitReached: activeSeconds >= limitSeconds,
  };
}

/**
 * Fetches today's learning_events, primary video durations, child limit, and parent timezone.
 */
export async function checkChildDailyTimeLimit(params: {
  supabase: SupabaseClient;
  childId: string;
  now?: Date;
}): Promise<DailyTimeLimitStatus> {
  const [{data:childRow,error:childError},eventRows]=await Promise.all([
    params.supabase.from("children").select("parent_id,daily_time_limit_minutes").eq("id",params.childId).maybeSingle(),
    readCompleteRows((from,to)=>params.supabase.from("learning_events").select("id,lesson_id,event_type,payload,created_at",{count:"exact"})
      .eq("child_id",params.childId).order("created_at").order("id").range(from,to),"Daily learning activity unavailable."),
  ]);
  if(childError||!childRow?.parent_id||!Number.isFinite(Number(childRow.daily_time_limit_minutes))||Number(childRow.daily_time_limit_minutes)<=0)
    throw Error("Daily learning limit unavailable.");
  const {data:parentRow,error:parentError}=await params.supabase.from("parents").select("timezone").eq("id",childRow.parent_id).maybeSingle();
  if(parentError||!parentRow)throw Error("Daily learning timezone unavailable.");
  const timeZone=parentRow.timezone||DEFAULT_TIME_LIMIT_TIMEZONE;
  const mappedEvents: ActiveTimeEventInput[] = (eventRows ?? []).map((e) => ({
    lessonId: (e.lesson_id as string | undefined) ?? undefined,
    eventType: (e.event_type as string | undefined) ?? undefined,
    payload: (e.payload as Record<string, unknown> | null) ?? null,
    createdAt: e.created_at as string,
  }));

  const watchedLessonIds = Array.from(
    new Set(
      mappedEvents
        .filter(
          (e) =>
            e.eventType === "step_transition" &&
            e.payload?.toStep === "watching" &&
            Boolean(e.lessonId)
        )
        .map((e) => e.lessonId!)
    )
  );

  const videoDurationMap = new Map<string, number>();
  if (watchedLessonIds.length > 0) {
    const [resources,candidates]=await Promise.all([
      readCompleteRows((from,to)=>params.supabase.from("lesson_resources").select("id,lesson_id,duration_seconds,rank",{count:"exact"})
        .in("lesson_id",watchedLessonIds).eq("status","approved").order("rank").order("id").range(from,to),"Learning video duration unavailable."),
      readCompleteRows((from,to)=>params.supabase.from("video_candidates").select("id,lesson_id,duration_seconds,rank",{count:"exact"})
        .in("lesson_id",watchedLessonIds).eq("status","approved").order("rank").order("id").range(from,to),"Learning video duration unavailable."),
    ]);

    for (const r of resources ?? []) {
      const lid = r.lesson_id as string;
      if (typeof r.duration_seconds === "number") {
        videoDurationMap.set(lid, Math.max(videoDurationMap.get(lid)??0,r.duration_seconds));
      }
    }
    // Conservatively honor the longest approved duration available to this reader;
    // a shorter backup must not silently shorten the activity-gap cap.
    for (const c of candidates ?? []) {
      const lid = c.lesson_id as string;
      if (typeof c.duration_seconds === "number") {
        videoDurationMap.set(lid,Math.max(videoDurationMap.get(lid)??0,c.duration_seconds));
      }
    }
  }

  const dailyLimitMinutes = Number(childRow.daily_time_limit_minutes);

  return evaluateDailyTimeLimit({
    events: mappedEvents,
    dailyLimitMinutes,
    timeZone,
    now: params.now,
    videoDurationSecondsByLessonId: videoDurationMap,
  });
}
