import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeRewardsFromEvents,
  computeStarsForAssignment,
  getDateStringInTimeZone,
  syncChildRewards,
  type RewardLearningEvent,
} from "./index";

describe("Rewards Module - Event-Driven Points, Stars, Non-UTC Streaks & Idempotency", () => {
  it("computes 1 to 3 stars from assignment score", () => {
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
});
