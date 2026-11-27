// Daily time limit tracking from append-only learning_events.
// Caps any single gap between events so an idle background tab does not inflate active time.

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

/**
 * Sums active time (in seconds) for a child on targetDateYYYYMMDD in parent's timezone,
 * capping every single inter-event gap at gapCapSeconds (default 180s).
 */
export function calculateActiveTimeSecondsForDay(params: {
  eventTimestampsIso: ReadonlyArray<string>;
  targetDateYYYYMMDD: string;
  timeZone?: string;
  gapCapSeconds?: number;
}): number {
  const tz = params.timeZone || DEFAULT_TIME_LIMIT_TIMEZONE;
  const cap = params.gapCapSeconds ?? ACTIVE_TIME_GAP_CAP_SECONDS;

  const dayTimesMs = params.eventTimestampsIso
    .filter((iso) => getLocalDateString(new Date(iso), tz) === params.targetDateYYYYMMDD)
    .map((iso) => new Date(iso).getTime())
    .filter((ms) => !Number.isNaN(ms))
    .sort((a, b) => a - b);

  if (dayTimesMs.length < 2) return 0;

  let totalSeconds = 0;
  for (let i = 1; i < dayTimesMs.length; i++) {
    const gapSeconds = Math.max(0, (dayTimesMs[i] - dayTimesMs[i - 1]) / 1000);
    totalSeconds += Math.min(gapSeconds, cap);
  }

  return Math.floor(totalSeconds);
}

/**
 * Evaluates whether a child has reached their daily time limit in parent's local timezone.
 */
export function evaluateDailyTimeLimit(params: {
  eventTimestampsIso: ReadonlyArray<string>;
  dailyLimitMinutes: number;
  timeZone?: string;
  now?: Date;
  gapCapSeconds?: number;
}): DailyTimeLimitStatus {
  const tz = params.timeZone || DEFAULT_TIME_LIMIT_TIMEZONE;
  const now = params.now ?? new Date();
  const localDate = getLocalDateString(now, tz);
  const activeSeconds = calculateActiveTimeSecondsForDay({
    eventTimestampsIso: params.eventTimestampsIso,
    targetDateYYYYMMDD: localDate,
    timeZone: tz,
    gapCapSeconds: params.gapCapSeconds,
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
 * Fetches today's learning_events, child limit, and parent timezone to evaluate limitReached.
 */
export async function checkChildDailyTimeLimit(params: {
  supabase: SupabaseClient;
  childId: string;
  now?: Date;
}): Promise<DailyTimeLimitStatus> {
  const [{ data: childRow }, { data: eventRows }] = await Promise.all([
    params.supabase
      .from("children")
      .select("parent_id, daily_time_limit_minutes")
      .eq("id", params.childId)
      .maybeSingle(),
    params.supabase
      .from("learning_events")
      .select("created_at")
      .eq("child_id", params.childId)
      .order("created_at", { ascending: true }),
  ]);

  let timeZone = DEFAULT_TIME_LIMIT_TIMEZONE;
  if (childRow?.parent_id) {
    const { data: parentRow } = await params.supabase
      .from("parents")
      .select("timezone")
      .eq("id", childRow.parent_id)
      .maybeSingle();
    if (parentRow?.timezone) {
      timeZone = parentRow.timezone as string;
    }
  }

  const dailyLimitMinutes = Number(childRow?.daily_time_limit_minutes ?? 30);

  return evaluateDailyTimeLimit({
    eventTimestampsIso: (eventRows ?? []).map((e) => e.created_at as string),
    dailyLimitMinutes,
    timeZone,
    now: params.now,
  });
}
