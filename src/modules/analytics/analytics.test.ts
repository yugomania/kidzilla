import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computeDailySummaryRows,
  computeRevisionSuggestions,
  fetchParentDashboardData,
  type CurriculumObjectiveMeta,
} from "./index";
import type { ChildObjectiveSummaryRow } from "@/types/database.types";

describe("Analytics Module - Projections, Revision Suggestions, Dashboard Isolation & Empty States", () => {
  it("computes accurate daily summaries in non-UTC timezones and shifts boundaries when timezone changes", () => {
    const events = [
      {
        lesson_id: "lesson-1",
        event_type: "step_transition",
        payload: { fromStep: "not_started", toStep: "watching" },
        created_at: "2026-11-26T23:20:00.000Z", // 00:20 WAT on Nov 27 | 18:20 EST on Nov 26
      },
      {
        lesson_id: "lesson-1",
        event_type: "lesson_completed",
        payload: { assignmentScore: 3, assignmentTotal: 4 },
        created_at: "2026-11-26T23:22:00.000Z", // +120s = 2 min active
      },
    ];
    const attempts = [
      {
        question_id: "q-1",
        is_correct: true,
        attempted_at: "2026-11-26T23:21:00.000Z",
      },
      {
        question_id: "q-2",
        is_correct: false,
        attempted_at: "2026-11-26T23:21:30.000Z",
      },
    ];

    const lagosRows = computeDailySummaryRows({
      childId: "child-1",
      events,
      attempts,
      timeZone: "Africa/Lagos",
      nowIso: "2026-11-27T00:00:00.000Z",
    });

    expect(lagosRows).toHaveLength(1);
    expect(lagosRows[0]).toMatchObject({
      local_date: "2026-11-27",
      lessons_completed: 1,
      active_minutes: 2,
      questions_answered: 2,
      correct_count: 1,
    });

    const nyRows = computeDailySummaryRows({
      childId: "child-1",
      events,
      attempts,
      timeZone: "America/New_York",
      nowIso: "2026-11-27T00:00:00.000Z",
    });
    expect(nyRows).toHaveLength(1);
    expect(nyRows[0].local_date).toBe("2026-11-26");
  });

  it("picks the earliest unsecured prerequisite objective for revision suggestions", () => {
    const curriculumObjectivesById = new Map<string, CurriculumObjectiveMeta>([
      [
        "obj-count",
        {
          id: "obj-count",
          description: "Count 1 to 10",
          lessonId: "lesson-count",
          lessonTitle: "Counting 1 to 10 (Sample)",
          lessonOrderIndex: 1,
          subjectCode: "mathematics",
          levelCode: "grade_1",
        },
      ],
      [
        "obj-add-g1",
        {
          id: "obj-add-g1",
          description: "Add small sets",
          lessonId: "lesson-add-g1",
          lessonTitle: "Adding Small Sets (Sample)",
          lessonOrderIndex: 2,
          subjectCode: "mathematics",
          levelCode: "grade_1",
        },
      ],
      [
        "obj-add-g2",
        {
          id: "obj-add-g2",
          description: "Add two-digit numbers",
          lessonId: "lesson-add-g2",
          lessonTitle: "2-Digit Addition (Sample)",
          lessonOrderIndex: 1,
          subjectCode: "mathematics",
          levelCode: "grade_2",
        },
      ],
    ]);

    const edges = [
      { objectiveId: "obj-add-g1", prerequisiteObjectiveId: "obj-count" },
      { objectiveId: "obj-add-g2", prerequisiteObjectiveId: "obj-add-g1" },
    ];

    // Case A: obj-count is NOT secure -> suggests earliest root (Counting 1 to 10 before 2-Digit Addition)
    const summariesA: ChildObjectiveSummaryRow[] = [
      {
        id: "s1",
        child_id: "c1",
        objective_id: "obj-count",
        subject_code: "mathematics",
        mastery_status: "learning",
        attempts_count: 2,
        recent_attempts_count: 2,
        recent_correct_count: 1,
        last_attempted_at: null,
        last_updated_at: "2026-11-27T00:00:00.000Z",
      },
      {
        id: "s2",
        child_id: "c1",
        objective_id: "obj-add-g2",
        subject_code: "mathematics",
        mastery_status: "needs_revision",
        attempts_count: 4,
        recent_attempts_count: 4,
        recent_correct_count: 1,
        last_attempted_at: null,
        last_updated_at: "2026-11-27T00:00:00.000Z",
      },
    ];

    const resA = computeRevisionSuggestions({
      objectiveSummaries: summariesA,
      curriculumObjectivesById,
      prerequisiteEdges: edges,
    });
    expect(resA).toHaveLength(1);
    expect(resA[0].suggestedObjectiveId).toBe("obj-count");
    expect(resA[0].suggestedLessonId).toBe("lesson-count");
    expect(resA[0].explanation).toBe("Practise Counting 1 to 10 before 2-Digit Addition");
    expect(resA[0].evidence).toBe("1 of the last 4 answers correct");

    // Case B: obj-count IS secure, obj-add-g1 is needs_revision -> suggests Adding Small Sets
    const summariesB: ChildObjectiveSummaryRow[] = [
      { ...summariesA[0], mastery_status: "secure", recent_correct_count: 4 },
      { ...summariesA[1] },
    ];
    const resB = computeRevisionSuggestions({
      objectiveSummaries: summariesB,
      curriculumObjectivesById,
      prerequisiteEdges: edges,
    });
    expect(resB).toHaveLength(1);
    expect(resB[0].suggestedObjectiveId).toBe("obj-add-g1");
    expect(resB[0].explanation).toBe("Practise Adding Small Sets before 2-Digit Addition");
  });

  it("returns honest empty states when a child has no summaries or fewer than 3 attempts", async () => {
    const emptyQuery = {
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { timezone: "Africa/Lagos" }, error: null }),
          order: async () => ({
            data: [
              {
                id: "child-new",
                first_name: "Amara",
                avatar: "avatar_owl",
                grade_level: "grade_1",
                daily_time_limit_minutes: 20,
              },
            ],
            error: null,
          }),
        }),
        in: () => ({
          order: async () => ({ data: [], error: null }),
          eq: () => ({ order: async () => ({ data: [], error: null }) }),
          then: (cb: (val: { data: unknown[] }) => unknown) => cb({ data: [] }),
        }),
        then: (cb: (val: { data: unknown[] }) => unknown) => cb({ data: [] }),
      }),
    };

    const mockSupabase = {
      from(table: string) {
        if (table === "child_objective_summary") {
          return {
            select: () => ({
              in: async () => ({ data: [], error: null }),
            }),
          };
        }
        return emptyQuery;
      },
    } as unknown as SupabaseClient;

    const dash = await fetchParentDashboardData({
      supabase: mockSupabase,
      parentId: "parent-1",
    });

    expect(dash.children).toHaveLength(1);
    const child = dash.children[0];
    expect(child.lessonsCompletedTotal).toBe(0);
    expect(child.starsTotal).toBe(0);
    expect(child.pointsTotal).toBe(0);
    expect(child.badges).toEqual([]);
    expect(child.strengths).toHaveLength(0);
    expect(child.areasToPractise).toHaveLength(0);
    expect(child.revisionSuggestions).toHaveLength(0);
    expect(child.lastUpdatedAt).toBeNull();
    expect(child.subjectScores.every((s) => s.hasEnoughData === false && s.accuracyPercent === null)).toBe(true);
  });

  it("enforces dashboard isolation rule: dashboard code never queries learning_events, attempts, or objective_mastery", () => {
    const dashboardTargets = [
      path.join(process.cwd(), "src/app/dashboard"),
      path.join(process.cwd(), "src/modules/analytics/dashboard.ts"),
    ];

    function collectFiles(target: string): string[] {
      if (!fs.existsSync(target)) return [];
      const stat = fs.statSync(target);
      if (stat.isFile()) return [target];
      const out: string[] = [];
      for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
        const full = path.join(target, entry.name);
        if (entry.isDirectory()) out.push(...collectFiles(full));
        else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(full);
      }
      return out;
    }

    const forbiddenPatterns = [
      /learning_events/,
      /objective_mastery/,
      /from\s*\(\s*["'`]attempts["'`]\s*\)/,
      /\.attempts\b/,
      /@\/modules\/assessment/,
    ];

    const files = dashboardTargets.flatMap(collectFiles);
    expect(files.length).toBeGreaterThanOrEqual(2);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      for (const pattern of forbiddenPatterns) {
        expect(content).not.toMatch(pattern);
      }
    }
  });
});
