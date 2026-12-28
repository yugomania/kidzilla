// Module: rewards
// Event-driven, append-only points ledger, stars, streaks (in parent timezone), and badges.
// Child-safe by design: no leaderboards, no loss framing, no comparison, nothing purchasable.

import type { SupabaseClient } from "@supabase/supabase-js";
import { readCompleteRows } from "@/lib/supabase/complete-read";
import { getLearningRevision } from "@/lib/supabase/learning-revision";
import type { BadgeCode, PointsEventType } from "@/types/database.types";

export const DEFAULT_PARENT_TIMEZONE = "Africa/Lagos";
export const POINTS_PER_STEP = 10;
export const POINTS_PER_STAR = 10;
export const DAILY_STREAK_POINTS = 15;

export interface BadgeDefinition {
  code: BadgeCode;
  title: string;
  description: string;
  bonusPoints: number;
}

export const BADGE_CATALOG: ReadonlyArray<BadgeDefinition> = [
  {
    code: "first_lesson",
    title: "First Explorer",
    description: "Completed your very first lesson!",
    bonusPoints: 25,
  },
  {
    code: "three_day_streak",
    title: "Three-Day Trailblazer",
    description: "Learned on 3 days in a row!",
    bonusPoints: 50,
  },
  {
    code: "first_perfect_assignment",
    title: "Star Scholar",
    description: "Got every assignment question right on a lesson!",
    bonusPoints: 30,
  },
  {
    code: "five_lessons_completed",
    title: "High-Five Learner",
    description: "Completed 5 lessons!",
    bonusPoints: 100,
  },
];

export interface EarnedBadge {
  code: BadgeCode;
  title: string;
  description: string;
  earnedAt: string;
}

export interface RewardSummary {
  childId: string;
  points: number;
  stars: number;
  currentStreakDays: number;
  badges: EarnedBadge[];
}

export interface RewardLearningEvent {
  id: string;
  lesson_id: string;
  event_type: string;
  payload: Record<string, unknown> | null;
  created_at: string;
}

export interface ComputedLedgerEntry {
  event_key: string;
  event_type: PointsEventType;
  lesson_id: string | null;
  points: number;
  stars: number;
  metadata: Record<string, unknown>;
}

/**
 * Formats an instant as YYYY-MM-DD in the parent's configured IANA timezone.
 */
export function getDateStringInTimeZone(
  date: Date = new Date(),
  timeZone: string = DEFAULT_PARENT_TIMEZONE
): string {
  const safeZone = timeZone?.trim() || DEFAULT_PARENT_TIMEZONE;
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
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: DEFAULT_PARENT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const year = parts.find((p) => p.type === "year")?.value ?? "1970";
    const month = parts.find((p) => p.type === "month")?.value ?? "01";
    const day = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${year}-${month}-${day}`;
  }
}

function addDaysToYYYYMMDD(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return utc.toISOString().slice(0, 10);
}

/**
 * Computes stars (1 to 3) from assignment score and total.
 */
export function computeStarsForAssignment(
  assignmentScore: number,
  assignmentTotal: number
): 1 | 2 | 3 {
  if (assignmentTotal <= 0) return 2;
  if (assignmentScore >= assignmentTotal) return 3;
  if (assignmentScore / assignmentTotal >= 0.6) return 2;
  return 1;
}

/**
 * Computes consecutive active day streak without loss framing.
 * Counts backwards from today (or yesterday if today isn't completed yet);
 * missing a day quietly starts a fresh streak from 0/1.
 */
export function computeStreakDays(
  activeDatesYYYYMMDD: ReadonlyArray<string>,
  referenceTodayYYYYMMDD: string
): number {
  const uniqueDates = new Set(activeDatesYYYYMMDD);
  if (uniqueDates.size === 0) return 0;

  let cursor = referenceTodayYYYYMMDD;
  if (!uniqueDates.has(cursor)) {
    const yesterday = addDaysToYYYYMMDD(referenceTodayYYYYMMDD, -1);
    if (!uniqueDates.has(yesterday)) {
      return 0;
    }
    cursor = yesterday;
  }

  let streak = 0;
  while (uniqueDates.has(cursor)) {
    streak += 1;
    cursor = addDaysToYYYYMMDD(cursor, -1);
  }
  return streak;
}

/**
 * Date the learner first reached the requested consecutive-day milestone.
 * Gaps before the streak must not make the earned date appear too early.
 */
function firstConsecutiveMilestoneDate(
  activeDates: ReadonlyArray<string>,
  target: number
): string | null {
  const sorted = Array.from(new Set(activeDates)).sort();
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && addDaysToYYYYMMDD(sorted[i - 1], 1) === sorted[i] ? run + 1 : 1;
    if (run === target) return sorted[i];
  }
  return null;
}

/**
 * Formats streak count for child UI without any loss framing.
 * When a streak quietly restarts (0), shows "Ready Today!" (never "streak lost" or "0").
 */
export function formatStreakDisplay(currentStreakDays: number): string {
  if (currentStreakDays <= 0) return "Ready Today!";
  return `${currentStreakDays} Day${currentStreakDays === 1 ? "" : "s"}`;
}

/**
 * Deterministically computes append-only points_ledger rows, earned badges, stars, and streak
 * strictly from learning_events in the parent's timezone. Running twice—or replaying the same
 * lesson—never double-awards because event_key is scoped by lesson_id.
 */
export function computeRewardsFromEvents(params: {
  childId: string;
  events: ReadonlyArray<RewardLearningEvent>;
  timeZone?: string;
  now?: Date;
}): {
  ledgerEntries: ComputedLedgerEntry[];
  earnedBadges: Array<{ definition: BadgeDefinition; earnedAt: string }>;
  summary: RewardSummary;
} {
  const tz = params.timeZone || DEFAULT_PARENT_TIMEZONE;
  const nowDate = params.now ?? new Date();
  const todayStr = getDateStringInTimeZone(nowDate, tz);

  const ledgerEntries: ComputedLedgerEntry[] = [];
  const seenEventKeys = new Set<string>();
  const activeCompletionDates = new Map<string, string>(); // YYYY-MM-DD -> first created_at
  const completedLessonsByLessonId = new Map<
    string,
    { lessonId: string; createdAt: string; score: number; total: number; bestStars: number }
  >();
  let perfectAssignmentEvent: { lessonId: string; createdAt: string } | null = null;

  // Canonical chronological processing also makes callers with unordered rows deterministic.
  const events = [...params.events].sort((a, b) =>
    new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id.localeCompare(b.id)
  );
  for (const ev of events) {
    if (ev.event_type === "step_transition") {
      const fromStep = String(ev.payload?.fromStep ?? "unknown");
      const toStep = String(ev.payload?.toStep ?? "unknown");
      const stepKey = `step:${ev.lesson_id}:${fromStep}->${toStep}`;
      if (!seenEventKeys.has(stepKey)) {
        seenEventKeys.add(stepKey);
        ledgerEntries.push({
          event_key: stepKey,
          event_type: "step_completed",
          lesson_id: ev.lesson_id,
          points: POINTS_PER_STEP,
          stars: 0,
          metadata: { fromStep, toStep },
        });
      }
    } else if (ev.event_type === "lesson_completed") {
      const score = Number(ev.payload?.assignmentScore ?? 0);
      const total = Number(ev.payload?.assignmentTotal ?? 0);
      const stars = computeStarsForAssignment(score, total);
      const localDate = getDateStringInTimeZone(new Date(ev.created_at), tz);

      if (!activeCompletionDates.has(localDate)) {
        activeCompletionDates.set(localDate, ev.created_at);
      }

      if (!perfectAssignmentEvent && total > 0 && score >= total) {
        perfectAssignmentEvent = { lessonId: ev.lesson_id, createdAt: ev.created_at };
      }

      const prevBest = completedLessonsByLessonId.get(ev.lesson_id);
      if (!prevBest) {
        completedLessonsByLessonId.set(ev.lesson_id, {
          lessonId: ev.lesson_id,
          createdAt: ev.created_at,
          score,
          total,
          bestStars: stars,
        });
      } else if (stars > prevBest.bestStars) {
        completedLessonsByLessonId.set(ev.lesson_id, {
          ...prevBest,
          score,
          total,
          bestStars: stars,
        });
      }

      // Differential star tiers (star_1..star_3) per lesson:
      // keeps each lesson's best star count and awards ONLY the delta on improving replays
      // while remaining 100% append-only and idempotent via UNIQUE(child_id, event_key).
      for (let tier = 1; tier <= stars; tier++) {
        const starTierKey = `lesson_stars:${ev.lesson_id}:star_${tier}`;
        if (!seenEventKeys.has(starTierKey)) {
          seenEventKeys.add(starTierKey);
          ledgerEntries.push({
            event_key: starTierKey,
            event_type: "lesson_stars",
            lesson_id: ev.lesson_id,
            points: POINTS_PER_STAR,
            stars: 1,
            metadata: {
              starTier: tier,
              assignmentScore: score,
              assignmentTotal: total,
              localDate,
            },
          });
        }
      }
    }
  }

  for (const [localDate] of activeCompletionDates.entries()) {
    const streakKey = `streak_day:${localDate}`;
    if (!seenEventKeys.has(streakKey)) {
      seenEventKeys.add(streakKey);
      ledgerEntries.push({
        event_key: streakKey,
        event_type: "daily_streak",
        lesson_id: null,
        points: DAILY_STREAK_POINTS,
        stars: 0,
        metadata: { localDate, timeZone: tz },
      });
    }
  }

  const completedLessons = Array.from(completedLessonsByLessonId.values());
  const allActiveDates = Array.from(activeCompletionDates.keys());
  const currentStreakDays = computeStreakDays(allActiveDates, todayStr);
  const streakMilestoneDate = firstConsecutiveMilestoneDate(allActiveDates, 3);

  const earnedBadges: Array<{ definition: BadgeDefinition; earnedAt: string }> = [];

  const firstLessonDef = BADGE_CATALOG.find((b) => b.code === "first_lesson")!;
  if (completedLessons.length >= 1) {
    earnedBadges.push({
      definition: firstLessonDef,
      earnedAt: completedLessons[0].createdAt,
    });
  }

  const perfectDef = BADGE_CATALOG.find((b) => b.code === "first_perfect_assignment")!;
  if (perfectAssignmentEvent) {
    earnedBadges.push({
      definition: perfectDef,
      earnedAt: perfectAssignmentEvent.createdAt,
    });
  }

  const fiveDef = BADGE_CATALOG.find((b) => b.code === "five_lessons_completed")!;
  if (completedLessons.length >= 5) {
    earnedBadges.push({
      definition: fiveDef,
      earnedAt: completedLessons[4].createdAt,
    });
  }

  const streakDef = BADGE_CATALOG.find((b) => b.code === "three_day_streak")!;
  if (streakMilestoneDate) {
    earnedBadges.push({
      definition: streakDef,
      // A milestone date always comes from an actual completion, not the current clock.
      earnedAt: activeCompletionDates.get(streakMilestoneDate)!,
    });
  }

  for (const b of earnedBadges) {
    ledgerEntries.push({
      event_key: `badge:${b.definition.code}`,
      event_type: "badge_bonus",
      lesson_id: null,
      points: b.definition.bonusPoints,
      stars: 0,
      metadata: { badgeCode: b.definition.code },
    });
  }

  const points = ledgerEntries.reduce((sum, row) => sum + row.points, 0);
  const stars = ledgerEntries.reduce((sum, row) => sum + row.stars, 0);

  return {
    ledgerEntries,
    earnedBadges,
    summary: {
      childId: params.childId,
      points,
      stars,
      currentStreakDays,
      badges: earnedBadges.map((b) => ({
        code: b.definition.code,
        title: b.definition.title,
        description: b.definition.description,
        earnedAt: b.earnedAt,
      })),
    },
  };
}

/**
 * Resolves the child's parent timezone from parents.timezone (defaults to Africa/Lagos).
 */
export async function resolveChildTimeZone(
  supabase: SupabaseClient,
  childId: string
): Promise<string> {
  const { data: childRow, error: childError } = await supabase
    .from("children")
    .select("parent_id")
    .eq("id", childId)
    .maybeSingle();

  if (childError) throw new Error("Could not resolve child rewards timezone.");
  if (!childRow?.parent_id) return DEFAULT_PARENT_TIMEZONE;

  const { data: parentRow, error: parentError } = await supabase
    .from("parents")
    .select("timezone")
    .eq("id", childRow.parent_id)
    .maybeSingle();

  if (parentError) throw new Error("Could not resolve parent rewards timezone.");
  return (parentRow?.timezone as string | undefined) || DEFAULT_PARENT_TIMEZONE;
}

/**
 * Strictly read-only retrieval of a child's canonical rewards summary.
 * Performs ZERO inserts/upserts so client-side pages (child home, subject room,
 * sticker book) work cleanly when direct writes to points_ledger and badges are revoked.
 */
export async function fetchChildRewards(params: {
  supabase: SupabaseClient;
  childId: string;
  timeZone?: string;
  now?: Date;
}): Promise<RewardSummary> {
  const timeZone =
    params.timeZone ?? (await resolveChildTimeZone(params.supabase, params.childId));
  const todayStr = getDateStringInTimeZone(params.now ?? new Date(), timeZone);

  const [savedLedger, savedBadges, completionEvents] = await Promise.all([
    readCompleteRows((from, to) => params.supabase.from("points_ledger")
      .select("id, points, stars", { count: "exact" })
      .eq("child_id", params.childId).order("id").range(from, to), "Could not read saved rewards."),
    readCompleteRows((from, to) => params.supabase.from("badges")
      .select("id, badge_code, title, description, earned_at", { count: "exact" })
      .eq("child_id", params.childId).order("earned_at").order("id").range(from, to), "Could not read saved rewards."),
    readCompleteRows((from, to) => params.supabase.from("learning_events")
      .select("id, created_at", { count: "exact" }).eq("child_id", params.childId)
      .eq("event_type", "lesson_completed").order("created_at").order("id").range(from, to), "Could not read saved rewards."),
  ]);

  const totalPoints = (savedLedger ?? []).reduce((sum, r) => sum + Number(r.points ?? 0), 0);
  const totalStars = (savedLedger ?? []).reduce((sum, r) => sum + Number(r.stars ?? 0), 0);

  const activeDates = (completionEvents ?? []).map((ev) =>
    getDateStringInTimeZone(new Date(ev.created_at as string), timeZone)
  );
  const currentStreakDays = computeStreakDays(activeDates, todayStr);

  return {
    childId: params.childId,
    points: totalPoints,
    stars: totalStars,
    currentStreakDays,
    badges: (savedBadges ?? []).map((b) => ({
      code: b.badge_code as BadgeCode,
      title: b.title as string,
      description: b.description as string,
      earnedAt: b.earned_at as string,
    })),
  };
}

/**
 * Idempotently syncs points_ledger and badges from learning_events for a child.
 * Server-only (requires service_role once direct authenticated writes are revoked).
 * Safe to call repeatedly: UNIQUE(child_id, event_key) and UNIQUE(child_id, badge_code)
 * prevent any double-awarding.
 */
export async function syncChildRewards(params: {
  supabase: SupabaseClient;
  childId: string;
  timeZone?: string;
  now?: Date;
}): Promise<RewardSummary> {
  const timeZone =
    params.timeZone ?? (await resolveChildTimeZone(params.supabase, params.childId));

  const eventRows = await readCompleteRows((from, to) => params.supabase
    .from("learning_events")
    .select("id, lesson_id, event_type, payload, created_at", { count: "exact" })
    .eq("child_id", params.childId)
    .in("event_type", ["step_transition", "lesson_completed"])
    .order("created_at").order("id").range(from, to), "Could not read reward completion events.");

  const computed = computeRewardsFromEvents({
    childId: params.childId,
    events: (eventRows ?? []) as RewardLearningEvent[],
    timeZone,
    now: params.now,
  });

  if (computed.ledgerEntries.length > 0) {
    const ledgerRows = computed.ledgerEntries.map((entry) => ({
      child_id: params.childId,
      event_key: entry.event_key,
      event_type: entry.event_type,
      lesson_id: entry.lesson_id,
      points: entry.points,
      stars: entry.stars,
      metadata: entry.metadata,
    }));

    for (let offset = 0; offset < ledgerRows.length; offset += 500) {
      const { error: ledgerErr } = await params.supabase
        .from("points_ledger")
        .upsert(ledgerRows.slice(offset, offset + 500), { onConflict: "child_id,event_key", ignoreDuplicates: true });
      if (ledgerErr) throw new Error("Failed to record rewards ledger.");
    }
  }

  if (computed.earnedBadges.length > 0) {
    const badgeRows = computed.earnedBadges.map((b) => ({
      child_id: params.childId,
      badge_code: b.definition.code,
      title: b.definition.title,
      description: b.definition.description,
      earned_at: b.earnedAt,
    }));

    const { error: badgeErr } = await params.supabase
      .from("badges")
      .upsert(badgeRows, { onConflict: "child_id,badge_code", ignoreDuplicates: true });

    if (badgeErr) {
      throw new Error(`Failed to record badges: ${badgeErr.message}`);
    }
  }

  // Read canonical totals from append-only Postgres tables
  const [savedLedger, savedBadges] = await Promise.all([
    readCompleteRows((from, to) => params.supabase.from("points_ledger")
      .select("id, points, stars", { count: "exact" })
      .eq("child_id", params.childId).order("id").range(from, to), "Could not verify saved rewards."),
    readCompleteRows((from, to) => params.supabase.from("badges")
      .select("id, badge_code, title, description, earned_at", { count: "exact" })
      .eq("child_id", params.childId).order("earned_at").order("id").range(from, to), "Could not verify saved rewards."),
  ]);

  const totalPoints = (savedLedger ?? []).reduce((sum, r) => sum + Number(r.points ?? 0), 0);
  const totalStars = (savedLedger ?? []).reduce((sum, r) => sum + Number(r.stars ?? 0), 0);

  return {
    childId: params.childId,
    points: totalPoints,
    stars: totalStars,
    currentStreakDays: computed.summary.currentStreakDays,
    badges: (savedBadges ?? []).map((b) => ({
      code: b.badge_code as BadgeCode,
      title: b.title as string,
      description: b.description as string,
      earnedAt: b.earned_at as string,
    })),
  };
}

/** Persist synchronization progress only if the exact source revision remains current. */
export async function syncChildRewardsAndMark(params: {
  supabase: SupabaseClient; childId: string; timeZone?: string; now?: Date;
}): Promise<RewardSummary> {
  const revision = await getLearningRevision(params.supabase, params.childId);
  const summary = await syncChildRewards(params);
  const { data, error } = await params.supabase.rpc("acknowledge_rewards_revision", {
    p_child_id: params.childId, p_revision: revision,
  });
  if (error || data !== true) throw new Error("Reward source changed or acknowledgement failed.");
  return summary;
}

export const REWARDS_MODULE = "rewards";
