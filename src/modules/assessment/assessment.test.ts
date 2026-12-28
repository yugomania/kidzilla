import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  evaluateAnswer,
  filterApprovedQuestions,
  calculateAssignmentScore,
  computeObjectiveMasteryStatus,
  evaluateWorkingLevelProposal,
  isProposalInDismissalCooldown,
  type Question,
} from "./index";
import {
  batchGenerateDraftQuestions,
  buildQuestionGenerationPayload,
  generateDraftQuestionsForObjective,
  GeminiQuestionGenerationProvider,
  type QuestionGenerationProvider,
  type QuestionGenerationRequest,
} from "@/modules/tutor";

describe("Assessment Module - Answer Evaluation, Approved Filtering & Scoring", () => {
  it("evaluates multiple choice answers accurately (case and whitespace insensitive)", () => {
    expect(evaluateAnswer("multiple_choice", "3", "3")).toBe(true);
    expect(evaluateAnswer("multiple_choice", " 3 ", "3")).toBe(true);
    expect(evaluateAnswer("multiple_choice", "Blue", "blue")).toBe(true);
    expect(evaluateAnswer("multiple_choice", "Red", "Blue")).toBe(false);
  });

  it("evaluates true/false answers", () => {
    expect(evaluateAnswer("true_false", "True", "true")).toBe(true);
    expect(evaluateAnswer("true_false", "false", "False")).toBe(true);
    expect(evaluateAnswer("true_false", "True", "False")).toBe(false);
  });

  it("evaluates number entry answers numerically including zero", () => {
    expect(evaluateAnswer("number_entry", 0, "0")).toBe(true);
    expect(evaluateAnswer("number_entry", 4, "4")).toBe(true);
    expect(evaluateAnswer("number_entry", "4", "4")).toBe(true);
    expect(evaluateAnswer("number_entry", " 4 ", "4")).toBe(true);
    expect(evaluateAnswer("number_entry", "4.0", "4")).toBe(true);
    expect(evaluateAnswer("number_entry", "5", "4")).toBe(false);
  });

  it.each([
    ["5", "5", true],
    ["5abc", "5", false],
    [" 5 ", "5", true],
    ["5.0", "5", true],
    ["", "0", false],
    ["Infinity", "Infinity", false],
    ["NaN", "NaN", false],
    ["0x10", "16", false],
    ["-2", "-2", true],
    [".5", "0.5", true],
    ["1e2", "100", false],
    ["5 6", "5", false],
    ["5.", "5", true],
    ["+5", "5", true],
    ["6", "5", false],
    ["5", "5abc", false],
    ["", "", false],
  ] as const)("validates decimal answer %s against %s", (given, correct, expected) => {
    expect(evaluateAnswer("number_entry", given, correct)).toBe(expected);
  });

  it("shows only questions with status 'approved'", () => {
    const sampleQuestions: Question[] = [
      {
        id: "q1",
        lessonId: "l1",
        type: "multiple_choice",
        prompt: "Approved Q",
        options: ["A", "B"],
        correctAnswer: "A",
        explanation: "Approved",
        isAssignment: false,
        status: "approved",
        orderIndex: 1,
      },
      {
        id: "q2",
        lessonId: "l1",
        type: "true_false",
        prompt: "Draft Q",
        options: ["True", "False"],
        correctAnswer: "True",
        explanation: "Draft",
        isAssignment: false,
        status: "draft",
        orderIndex: 2,
      },
      {
        id: "q3",
        lessonId: "l1",
        type: "number_entry",
        prompt: "Rejected Q",
        options: [],
        correctAnswer: "5",
        explanation: "Rejected",
        isAssignment: true,
        status: "rejected",
        orderIndex: 3,
      },
    ];

    const visible = filterApprovedQuestions(sampleQuestions);
    expect(visible).toHaveLength(1);
    expect(visible[0].id).toBe("q1");
  });

  it("computes assignment score counts and percentages", () => {
    expect(calculateAssignmentScore([])).toEqual({
      correctCount: 0,
      totalCount: 0,
      percentage: 0,
    });
    expect(
      calculateAssignmentScore([
        { isCorrect: true },
        { isCorrect: false },
        { isCorrect: true },
      ])
    ).toEqual({
      correctCount: 2,
      totalCount: 3,
      percentage: 67,
    });
  });

  it("evaluates tap-to-match pairs order-independently and rejects mismatched or partial pairs", () => {
    const expected = JSON.stringify([
      { left: "1 + 1", right: "2" },
      { left: "2 + 2", right: "4" },
      { left: "3 + 2", right: "5" },
    ]);

    // Same pairs in different order + case/whitespace differences pass
    expect(
      evaluateAnswer(
        "tap_to_match",
        JSON.stringify([
          { left: " 3 + 2 ", right: "5" },
          { left: "1 + 1", right: " 2 " },
          { left: "2 + 2", right: "4" },
        ]),
        expected
      )
    ).toBe(true);

    // Swapped pair fails
    expect(
      evaluateAnswer(
        "tap_to_match",
        JSON.stringify([
          { left: "1 + 1", right: "4" },
          { left: "2 + 2", right: "2" },
          { left: "3 + 2", right: "5" },
        ]),
        expected
      )
    ).toBe(false);

    // Partial pairs fail
    expect(
      evaluateAnswer(
        "tap_to_match",
        JSON.stringify([{ left: "1 + 1", right: "2" }]),
        expected
      )
    ).toBe(false);
  });

  it("enforces mastery thresholds at every boundary (2, 3, 4 of 5, 1 of 5, and rolling window)", () => {
    // Fewer than 3 attempts -> always learning
    expect(computeObjectiveMasteryStatus([]).status).toBe("learning");
    expect(computeObjectiveMasteryStatus([true, true]).status).toBe("learning");
    expect(computeObjectiveMasteryStatus([false, false]).status).toBe("learning");

    // 3 attempts boundaries
    expect(computeObjectiveMasteryStatus([false, false, true]).status).toBe("needs_revision"); // 1 of 3
    expect(computeObjectiveMasteryStatus([true, true, false]).status).toBe("learning"); // 2 of 3
    expect(computeObjectiveMasteryStatus([true, true, true]).status).toBe("learning"); // 3 of 3 (< 4)

    // 4 of 5 and 5 of 5 -> secure
    expect(computeObjectiveMasteryStatus([true, true, true, true]).status).toBe("secure");
    expect(computeObjectiveMasteryStatus([true, false, true, true, true]).status).toBe("secure");

    // 1 of 5 -> needs_revision
    expect(computeObjectiveMasteryStatus([true, false, false, false, false]).status).toBe(
      "needs_revision"
    );

    // Rolling last-5 window ignores older failures when last 5 have 4+ correct
    expect(
      computeObjectiveMasteryStatus([false, false, false, true, true, true, false, true]).status
    ).toBe("secure");
  });

  it("evaluates working-level UP (>=80% secure) and DOWN (>=50% needs_revision + below prereq needs_revision) proposals", () => {
    const level2Objs = ["o2-1", "o2-2", "o2-3", "o2-4", "o2-5"];
    const level1Objs = ["o1-1"];
    const edges = [{ objectiveId: "o2-1", prerequisiteObjectiveId: "o1-1" }];

    // 3/5 (60%) secure -> no proposal
    expect(
      evaluateWorkingLevelProposal({
        subjectCode: "mathematics",
        currentLevel: "grade_2",
        currentLevelObjectiveIds: level2Objs,
        belowLevelObjectiveIds: level1Objs,
        prerequisiteEdges: edges,
        masteryByObjectiveId: new Map([
          ["o2-1", "secure"],
          ["o2-2", "secure"],
          ["o2-3", "secure"],
          ["o2-4", "learning"],
          ["o2-5", "learning"],
        ]),
      })
    ).toBeNull();

    // 4/5 (80%) secure -> propose UP to grade_3
    expect(
      evaluateWorkingLevelProposal({
        subjectCode: "mathematics",
        currentLevel: "grade_2",
        currentLevelObjectiveIds: level2Objs,
        belowLevelObjectiveIds: level1Objs,
        prerequisiteEdges: edges,
        masteryByObjectiveId: new Map([
          ["o2-1", "secure"],
          ["o2-2", "secure"],
          ["o2-3", "secure"],
          ["o2-4", "secure"],
          ["o2-5", "learning"],
        ]),
      })
    ).toMatchObject({
      direction: "up",
      currentLevel: "grade_2",
      proposedLevel: "grade_3",
    });

    // 3/5 (60%) needs_revision WITHOUT prereq from level below needs_revision -> no DOWN proposal
    expect(
      evaluateWorkingLevelProposal({
        subjectCode: "mathematics",
        currentLevel: "grade_2",
        currentLevelObjectiveIds: level2Objs,
        belowLevelObjectiveIds: level1Objs,
        prerequisiteEdges: edges,
        masteryByObjectiveId: new Map([
          ["o2-1", "needs_revision"],
          ["o2-2", "needs_revision"],
          ["o2-3", "needs_revision"],
          ["o1-1", "secure"],
        ]),
      })
    ).toBeNull();

    // 3/5 (60%) needs_revision WITH prereq o1-1 needs_revision -> propose DOWN to grade_1
    expect(
      evaluateWorkingLevelProposal({
        subjectCode: "mathematics",
        currentLevel: "grade_2",
        currentLevelObjectiveIds: level2Objs,
        belowLevelObjectiveIds: level1Objs,
        prerequisiteEdges: edges,
        masteryByObjectiveId: new Map([
          ["o2-1", "needs_revision"],
          ["o2-2", "needs_revision"],
          ["o2-3", "needs_revision"],
          ["o1-1", "needs_revision"],
        ]),
      })
    ).toMatchObject({
      direction: "down",
      currentLevel: "grade_2",
      proposedLevel: "grade_1",
    });
  });

  it("generation script passes zero child data to Tutor provider and always inserts drafts", async () => {
    // Rejects any payload leaking child metadata
    expect(() =>
      buildQuestionGenerationPayload({
        lessonTitle: "Counting",
        lessonExplanation: "Count 1 to 10",
        objectiveDescription: "Count objects",
        subjectName: "Mathematics",
        gradeLevel: "Grade 1",
        count: 2,
        ...({ childId: "child-secret-123" } as unknown as Record<string, unknown>),
      } as QuestionGenerationRequest)
    ).toThrow(/Security boundary violation/);

    const providerRequests: QuestionGenerationRequest[] = [];
    const insertedQuestions: Array<Record<string, unknown>> = [];

    const spyProvider: QuestionGenerationProvider = {
      providerName: "stub",
      async generateQuestions(req) {
        providerRequests.push(req);
        return {
          questions: [
            {
              type: "multiple_choice",
              prompt: "Draft prompt",
              options: ["A", "B"],
              correctAnswer: "A",
              explanation: "Kind explanation",
              isAssignment: false,
            },
          ],
          generationSource: "stub",
          generationStatus: "unscored",
          provider: "stub",
          modelUsed: "stub-unscored",
        };
      },
    };

    const mockSupabase = {
      from(table: string) {
        if (table === "lessons") {
          return {
            select: () => ({
              in: () => ({ order: () => ({
                in: async () => ({
                  data: [
                    {
                      id: "lesson-1",
                      topic_id: "topic-1",
                      title: "Counting 1 to 10",
                      short_explanation: "Count one object at a time.",
                    },
                  ],
                  error: null,
                }),
              }), }),
            }),
          };
        }
        if (table === "objectives") {
          return {
            select: () => ({
              in: () => ({
                order: async () => ({
                  data: [
                    {
                      id: "obj-1",
                      lesson_id: "lesson-1",
                      description: "Count 1 to 10 accurately",
                      order_index: 1,
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "questions") {
          return {
            select: () => ({
              in: async () => ({ data: [], error: null }),
            }),
            insert: async (rows: Array<Record<string, unknown>>) => {
              insertedQuestions.push(...rows);
              return { error: null };
            },
          };
        }
        return {
          select: () => Promise.resolve({ data: [], error: null }),
        };
      },
    } as unknown as SupabaseClient;

    const result = await batchGenerateDraftQuestions({
      supabase: mockSupabase,
      lessonIds: ["lesson-1"],
      questionsPerObjective: 1,
      provider: spyProvider,
    });

    expect(result.questionsInserted).toBe(1);
    expect(providerRequests).toHaveLength(1);
    expect(Object.keys(providerRequests[0]).sort()).toEqual([
      "count",
      "gradeLevel",
      "lessonExplanation",
      "lessonTitle",
      "objectiveDescription",
      "subjectName",
    ]);
    expect(insertedQuestions).toHaveLength(1);
    expect(insertedQuestions[0].status).toBe("draft");
    expect(insertedQuestions[0].generation_source).toBe("stub");
    expect(insertedQuestions[0].generation_status).toBe("unscored");
  });

  it("uses optional Gemini provider behind server-only GEMINI_API_KEY and sends only objective and lesson text (mocked)", async () => {
    const capturedUrls: string[] = [];
    const capturedBodies: string[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrls.push(String(input));
      capturedBodies.push(String(init?.body ?? ""));
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify([
                      {
                        type: "true_false",
                        prompt: "3 plus 2 equals 5.",
                        options: ["True", "False"],
                        correctAnswer: "True",
                        explanation: "Counting on from 3 gives 4, 5!",
                        isAssignment: false,
                      },
                    ]),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const gemini = new GeminiQuestionGenerationProvider(
      "test-gemini-key-secret",
      "gemini-2.0-flash",
      mockFetch
    );

    const result = await generateDraftQuestionsForObjective(
      {
        lessonTitle: "Adding Small Sets",
        lessonExplanation: "Put groups together to add.",
        objectiveDescription: "Add numbers up to 10",
        subjectName: "Mathematics",
        gradeLevel: "Grade 1",
        count: 1,
      },
      gemini
    );

    expect(result.generationSource).toBe("ai");
    expect(result.generationStatus).toBe("scored");
    expect(result.questions).toHaveLength(1);
    expect(capturedUrls[0]).toContain(":generateContent");
    expect(capturedBodies[0]).toContain("Add numbers up to 10");
    expect(capturedBodies[0]).toContain("Adding Small Sets");
    expect(capturedBodies[0]).not.toMatch(/child|student|parent|email/i);
  });

  it("blocks re-proposing the same working-level change within 14 days after dismissal", () => {
    const now = new Date("2026-11-27T12:00:00.000Z");

    // Dismissed 13 days ago -> still within 14-day cooldown
    expect(
      isProposalInDismissalCooldown(
        [
          {
            proposedLevel: "grade_2",
            direction: "up",
            resolvedAt: "2026-11-14T12:00:01.000Z",
          },
        ],
        "grade_2",
        "up",
        now
      )
    ).toBe(true);

    // Dismissed 15 days ago -> cooldown expired, can re-propose
    expect(
      isProposalInDismissalCooldown(
        [
          {
            proposedLevel: "grade_2",
            direction: "up",
            resolvedAt: "2026-11-12T11:59:00.000Z",
          },
        ],
        "grade_2",
        "up",
        now
      )
    ).toBe(false);

    // Different direction or level is not blocked
    expect(
      isProposalInDismissalCooldown(
        [
          {
            proposedLevel: "grade_2",
            direction: "up",
            resolvedAt: "2026-11-25T12:00:00.000Z",
          },
        ],
        "grade_3",
        "up",
        now
      )
    ).toBe(false);
  });
});
