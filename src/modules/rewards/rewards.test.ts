import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeRewardsFromEvents,
  computeStarsForAssignment,
  fetchChildRewards,
  formatStreakDisplay,
  getDateStringInTimeZone,
  syncChildRewards,
  type RewardLearningEvent,
} from "./index";

describe("Rewards Module - Event-Driven Points, Stars, Non-UTC Streaks & Idempotency", () => {
  it("computes 1 to 3 stars from assignment score and awards 2 stars when there are no assignment questions", () => {
    expect(computeStarsForAssignment(0, 0)).toBe(2);
    expect(computeStarsForAssignment(0, 4)).toBe(1);
    expect(computeStarsForAssignment(2, 4)).toBe(1);
    expect(computeStarsForAssignment(3, 4)).toBe(2);
    expect(computeStarsForAssignment(4, 4)).toBe(3);
  });

  it("computes consecutive streaks across day boundaries in non-UTC time zone (Africa/Lagos UTC+1)", () => {
    // Nov 24 22:30 UTC -> Nov 24 23:30 WAT (Africa/Lagos)
    // Nov 24 23:30 UTC -> Nov 25 00:30 WAT (Africa/Lagos) -- next local day despite only 1h later!
    // Nov 26 10:00 UTC -> Nov 26 11:00 WAT (Africa/Lagos) -- day 3
    expect(getDateStringInTimeZone(new Date("2026-11-24T22:30:00Z"), "Africa/Lagos")).toBe(
      "2026-11-24"
    );
    expect(getDateStringInTimeZone(new Date("2026-11-24T23:30:00Z"), "Africa/Lagos")).toBe(
      "2026-11-25"
    );

    const events: RewardLearningEvent[] = [
      {
        id: "ev-1",
        lesson_id: "l1",
        event_type: "lesson_completed",
        payload: { assignmentScore: 3, assignmentTotal: 3 },
        created_at: "2026-11-24T22:30:00Z",
      },
      {
        id: "ev-2",
        lesson_id: "l2",
        event_type: "lesson_completed",
        payload: { assignmentScore: 2, assignmentTotal: 3 },
        created_at: "2026-11-24T23:30:00Z",
      },
      {
        id: "ev-3",
        lesson_id: "l3",
        event_type: "lesson_completed",
        payload: { assignmentScore: 2, assignmentTotal: 3 },
        created_at: "2026-11-26T10:00:00Z",
      },
    ];

    const res = computeRewardsFromEvents({
      childId: "child-1",
      events,
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });

    expect(res.summary.currentStreakDays).toBe(3);
    expect(res.summary.stars).toBe(3 + 2 + 2);
    expect(res.summary.badges.map((b) => b.code)).toContain("first_lesson");
    expect(res.summary.badges.map((b) => b.code)).toContain("first_perfect_assignment");
    expect(res.summary.badges.map((b) => b.code)).toContain("three_day_streak");

    // Same events under UTC collapse Nov 24 22:30Z and 23:30Z into 1 day -> no 3-day streak
    const utcRes = computeRewardsFromEvents({
      childId: "child-1",
      events,
      timeZone: "UTC",
      now: new Date("2026-11-26T12:00:00Z"),
    });
    expect(utcRes.summary.currentStreakDays).toBe(1);
    expect(utcRes.summary.badges.map((b) => b.code)).not.toContain("three_day_streak");
  });

  it("calculates and writes rewards idempotently so running twice never double-awards", async () => {
    const ledgerByKey = new Map<string, { event_key: string; points: number; stars: number }>();
    const badgesByCode = new Map<
      string,
      { badge_code: string; title: string; description: string; earned_at: string }
    >();

    const events: RewardLearningEvent[] = [
      {
        id: "step-1",
        lesson_id: "l1",
        event_type: "step_transition",
        payload: { fromStep: "not_started", toStep: "watching" },
        created_at: "2026-11-26T10:00:00Z",
      },
      {
        id: "done-1",
        lesson_id: "l1",
        event_type: "lesson_completed",
        payload: { assignmentScore: 3, assignmentTotal: 3 },
        created_at: "2026-11-26T10:15:00Z",
      },
    ];

    const mockSupabase = {
      from(table: string) {
        if (table === "learning_events") {
          return {
            select: () => ({
              eq: () => ({
                in: () => ({
                  order: async () => ({ data: events, error: null }),
                }),
              }),
            }),
          };
        }
        if (table === "points_ledger") {
          return {
            upsert: async (rows: Array<{ event_key: string; points: number; stars: number }>) => {
              for (const row of rows) {
                if (!ledgerByKey.has(row.event_key)) {
                  ledgerByKey.set(row.event_key, row);
                }
              }
              return { error: null };
            },
            select: () => ({
              eq: async () => ({ data: Array.from(ledgerByKey.values()), error: null }),
            }),
          };
        }
        if (table === "badges") {
          return {
            upsert: async (
              rows: Array<{
                badge_code: string;
                title: string;
                description: string;
                earned_at: string;
              }>
            ) => {
              for (const row of rows) {
                if (!badgesByCode.has(row.badge_code)) {
                  badgesByCode.set(row.badge_code, row);
                }
              }
              return { error: null };
            },
            select: () => ({
              eq: () => ({
                order: async () => ({ data: Array.from(badgesByCode.values()), error: null }),
              }),
            }),
          };
        }
        return {};
      },
    } as unknown as SupabaseClient;

    const first = await syncChildRewards({
      supabase: mockSupabase,
      childId: "child-1",
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });

    const ledgerCountAfterFirst = ledgerByKey.size;

    const second = await syncChildRewards({
      supabase: mockSupabase,
      childId: "child-1",
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });

    expect(second.points).toBe(first.points);
    expect(second.stars).toBe(first.stars);
    expect(second.badges).toHaveLength(first.badges.length);
    expect(ledgerByKey.size).toBe(ledgerCountAfterFirst);
  });

  it("scopes points event keys by lesson so replaying a lesson earns zero duplicate points without blocking other lessons", () => {
    const firstPlayEvents: RewardLearningEvent[] = [
      {
        id: "uuid-1",
        lesson_id: "lesson-A",
        event_type: "step_transition",
        payload: { fromStep: "not_started", toStep: "watching" },
        created_at: "2026-11-26T10:00:00Z",
      },
      {
        id: "uuid-2",
        lesson_id: "lesson-A",
        event_type: "lesson_completed",
        payload: { assignmentScore: 3, assignmentTotal: 3 },
        created_at: "2026-11-26T10:15:00Z",
      },
    ];

    const firstPlay = computeRewardsFromEvents({
      childId: "child-1",
      events: firstPlayEvents,
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });

    // Replaying lesson-A with brand-new learning_events UUIDs earns zero extra points or stars
    const replayEvents: RewardLearningEvent[] = [
      ...firstPlayEvents,
      {
        id: "uuid-replay-1",
        lesson_id: "lesson-A",
        event_type: "step_transition",
        payload: { fromStep: "not_started", toStep: "watching" },
        created_at: "2026-11-26T11:00:00Z",
      },
      {
        id: "uuid-replay-2",
        lesson_id: "lesson-A",
        event_type: "lesson_completed",
        payload: { assignmentScore: 3, assignmentTotal: 3 },
        created_at: "2026-11-26T11:15:00Z",
      },
    ];

    const afterReplay = computeRewardsFromEvents({
      childId: "child-1",
      events: replayEvents,
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });

    expect(afterReplay.summary.points).toBe(firstPlay.summary.points);
    expect(afterReplay.summary.stars).toBe(firstPlay.summary.stars);

    // Completing lesson-B DOES award step and star points normally
    const withLessonB = computeRewardsFromEvents({
      childId: "child-1",
      events: [
        ...replayEvents,
        {
          id: "uuid-b-1",
          lesson_id: "lesson-B",
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: "2026-11-26T11:30:00Z",
        },
        {
          id: "uuid-b-2",
          lesson_id: "lesson-B",
          event_type: "lesson_completed",
          payload: { assignmentScore: 2, assignmentTotal: 3 },
          created_at: "2026-11-26T11:45:00Z",
        },
      ],
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });

    expect(withLessonB.summary.stars).toBe(firstPlay.summary.stars + 2);
    expect(withLessonB.summary.points).toBe(firstPlay.summary.points + 10 + 20);
  });

  it("keeps each lesson's best star count and awards only the difference when a replay improves it", () => {
    const firstPlayEvents: RewardLearningEvent[] = [
      {
        id: "ev-low",
        lesson_id: "lesson-best",
        event_type: "lesson_completed",
        payload: { assignmentScore: 1, assignmentTotal: 4 }, // 1 star (10 pts) + 25 first_lesson + 15 streak = 50 pts
        created_at: "2026-11-26T10:00:00Z",
      },
    ];

    const firstPlay = computeRewardsFromEvents({
      childId: "child-1",
      events: firstPlayEvents,
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });
    expect(firstPlay.summary.stars).toBe(1);

    // Replay with WORSE/SAME score -> 0 extra stars, 0 extra points
    const sameOrWorseReplay = computeRewardsFromEvents({
      childId: "child-1",
      events: [
        ...firstPlayEvents,
        {
          id: "ev-low-2",
          lesson_id: "lesson-best",
          event_type: "lesson_completed",
          payload: { assignmentScore: 0, assignmentTotal: 4 }, // still 1 star
          created_at: "2026-11-26T10:30:00Z",
        },
      ],
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });
    expect(sameOrWorseReplay.summary.stars).toBe(1);
    expect(sameOrWorseReplay.summary.points).toBe(firstPlay.summary.points);

    // Replay improving to 3 stars (3/4 -> wait, 3/4 = 75% = 2 stars; let's go 4/4 = 3 stars!)
    const improvedReplay = computeRewardsFromEvents({
      childId: "child-1",
      events: [
        ...firstPlayEvents,
        {
          id: "ev-high",
          lesson_id: "lesson-best",
          event_type: "lesson_completed",
          payload: { assignmentScore: 4, assignmentTotal: 4 }, // improves from 1 -> 3 stars (+2 delta stars, +20 star pts + 30 perfect badge)
          created_at: "2026-11-26T11:00:00Z",
        },
      ],
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });

    expect(improvedReplay.summary.stars).toBe(3);
    const starEntries = improvedReplay.ledgerEntries.filter(
      (e) => e.event_type === "lesson_stars"
    );
    expect(starEntries.map((e) => e.event_key)).toEqual([
      "lesson_stars:lesson-best:star_1",
      "lesson_stars:lesson-best:star_2",
      "lesson_stars:lesson-best:star_3",
    ]);
    // Star points increased by exactly +20 (for the 2 added stars) plus 30 perfect badge bonus
    expect(improvedReplay.summary.points).toBe(firstPlay.summary.points + 20 + 30);
  });

  it("shows zero loss framing when a streak resets after a missed day", () => {
    const eventsWithGap: RewardLearningEvent[] = [
      {
        id: "ev-old",
        lesson_id: "lesson-1",
        event_type: "lesson_completed",
        payload: { assignmentScore: 2, assignmentTotal: 2 },
        created_at: "2026-11-20T10:00:00Z",
      },
    ];

    // Checked 3 days later with no activity in between
    const res = computeRewardsFromEvents({
      childId: "child-1",
      events: eventsWithGap,
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-23T10:00:00Z"),
    });

    expect(res.summary.currentStreakDays).toBe(0);
    const display = formatStreakDisplay(res.summary.currentStreakDays);
    expect(display).toBe("Ready Today!");
    expect(display).not.toMatch(/lost|broken|missed|failed|reset|zero|0/i);
  });

  it("fetchChildRewards reads canonical rewards strictly without performing any inserts or upserts", async () => {
    const mockSupabase = {
      from(table: string) {
        const failWrite = () => {
          throw new Error(`fetchChildRewards must never write to ${table}`);
        };
        if (table === "points_ledger") {
          return {
            insert: failWrite,
            upsert: failWrite,
            select: () => ({
              eq: async () => ({
                data: [
                  { points: 10, stars: 0 },
                  { points: 30, stars: 3 },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === "badges") {
          return {
            insert: failWrite,
            upsert: failWrite,
            select: () => ({
              eq: () => ({
                order: async () => ({
                  data: [
                    {
                      badge_code: "first_lesson",
                      title: "First Explorer",
                      description: "Completed your very first lesson!",
                      earned_at: "2026-11-26T10:15:00Z",
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "learning_events") {
          return {
            insert: failWrite,
            upsert: failWrite,
            select: () => ({
              eq: () => ({
                eq: () => ({
                  order: async () => ({
                    data: [
                      { created_at: "2026-11-25T10:00:00Z" },
                      { created_at: "2026-11-26T10:15:00Z" },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    } as unknown as SupabaseClient;

    const summary = await fetchChildRewards({
      supabase: mockSupabase,
      childId: "child-1",
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-26T12:00:00Z"),
    });

    expect(summary).toEqual({
      childId: "child-1",
      points: 40,
      stars: 3,
      currentStreakDays: 2,
      badges: [
        {
          code: "first_lesson",
          title: "First Explorer",
          description: "Completed your very first lesson!",
          earnedAt: "2026-11-26T10:15:00Z",
        },
      ],
    });
  });
});

describe("Reward reliability", () => {
  it("records the real first three-day milestone after gaps, independent of event order", () => {
    const times = ["2026-11-01T08:00:00Z", "2026-11-03T08:00:00Z", "2026-11-10T08:00:00Z", "2026-11-11T08:00:00Z", "2026-11-12T08:00:00Z"];
    const events: RewardLearningEvent[] = times.map((created_at, i) => ({
      id: `ev-${i}`, lesson_id: `lesson-${i}`, event_type: "lesson_completed",
      payload: { assignmentScore: 1, assignmentTotal: 1 }, created_at,
    }));
    const params = { childId: "learner", timeZone: "Africa/Lagos", now: new Date("2026-11-12T10:00:00Z") };
    const forward = computeRewardsFromEvents({ ...params, events });
    const reverse = computeRewardsFromEvents({ ...params, events: [...events].reverse() });
    expect(reverse).toEqual(forward);
    expect(forward.summary.badges.find(b => b.code === "three_day_streak")?.earnedAt).toBe(times[4]);
    expect(forward.summary.currentStreakDays).toBe(3);
  });

  it("does not display a false empty sticker book when the ledger read fails", async () => {
    const supabase = {
      from(table: string) {
        return {
          select: () => ({
            eq: () => table === "points_ledger"
              ? Promise.resolve({ data: null, error: { message: "temporary failure" } })
              : { order: async () => ({ data: [], error: null }),
                  eq: () => ({ order: async () => ({ data: [], error: null }) }) },
          }),
        };
      },
    } as unknown as SupabaseClient;
    await expect(fetchChildRewards({ supabase, childId: "learner", timeZone: "UTC" })).rejects.toThrow("Could not read saved rewards");
  });

  it("fails reward synchronization without writes when the completion-event read fails", async () => {
    const supabase = {
      from(table: string) {
        if (table !== "learning_events") throw new Error("Unexpected rewards write");
        return {
          select: () => ({ eq: () => ({ in: () => ({
            order: async () => ({ data: null, error: { message: "temporary failure" } }),
          }) }) }),
        };
      },
    } as unknown as SupabaseClient;
    await expect(syncChildRewards({ supabase, childId: "learner", timeZone: "UTC" })).rejects.toThrow("Could not read reward completion events");
  });
});
