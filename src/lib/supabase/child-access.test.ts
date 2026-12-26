/**
 * Mocked server-side unit & route-handler tests for:
 * - requireAuthorizedChildSession
 * - requireEligibleChildLesson
 * - GET /api/child/lessons/[lessonId]
 * - POST /api/child/lessons/[lessonId]/attempt
 * - POST /api/child/lessons/[lessonId]/transition
 *
 * NOTE: These tests use mocked Supabase clients (no live Postgres).
 * Live Postgres RLS & RPC enforcement (including `save_verified_attempt` and
 * `20261217000002_assessment_access.sql`) is verified via `tests/rls.test.ts`
 * in GitHub Actions CI.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ACTIVE_CHILD_COOKIE } from "@/lib/supabase/admin-auth";
import {
  requireAuthorizedChildSession,
  requireEligibleChildLesson,
} from "@/lib/supabase/child-access";
import { CURRENT_CONSENT_VERSION } from "@/modules/identity";

let mockAuthSupabase: SupabaseClient | null = null;
let mockServiceSupabase: SupabaseClient | null = null;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => mockAuthSupabase,
}));

vi.mock("@/lib/supabase/admin-auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/admin-auth")>(
    "@/lib/supabase/admin-auth"
  );
  return {
    ...actual,
    createServiceRoleClient: () => mockServiceSupabase,
  };
});

import { GET as getLessonRoute } from "@/app/api/child/lessons/[lessonId]/route";
import { POST as postAttemptRoute } from "@/app/api/child/lessons/[lessonId]/attempt/route";
import { POST as postTransitionRoute } from "@/app/api/child/lessons/[lessonId]/transition/route";

const PARENT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PARENT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CHILD_A = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const LESSON_1 = "11111111-1111-4111-8111-111111111111";
const LESSON_2 = "22222222-2222-4222-8222-222222222222";
const LESSON_3 = "33333333-3333-4333-8333-333333333333";
const GRADE_2_LESSON = "44444444-4444-4444-8444-444444444444";
const Q_PRACTICE = "55555555-5555-4555-8555-555555555555";
const Q_ASSIGN_1 = "66666666-6666-4666-8666-666666666666";
const Q_ASSIGN_2 = "77777777-7777-4777-8777-777777777777";
const Q_DRAFT = "88888888-8888-4888-8888-888888888888";
const Q_OTHER_LESSON = "99999999-9999-4999-8999-999999999999";
const SUB_1 = "12121212-1212-4121-8121-121212121212";
const SUB_2 = "13131313-1313-4131-8131-131313131313";

interface MockOptions {
  userId?: string | null;
  childOwnerId?: string;
  childGrade?: "grade_1" | "grade_2" | "grade_3";
  workingLevel?: "grade_1" | "grade_2" | "grade_3";
  dailyLimitMinutes?: number;
  consents?: Array<{ id: string; consent_version: string; agreed_at: string }>;
  learningEvents?: Array<{
    lesson_id: string;
    event_type: string;
    payload: Record<string, unknown>;
    created_at: string;
  }>;
  attempts?: Array<{
    question_id: string;
    is_correct: boolean;
    attempted_at: string;
  }>;
}

function makeRequest(
  path = `/api/child/lessons/${LESSON_1}`,
  opts?: { method?: string; cookieChildId?: string; body?: object; origin?: string }
) {
  const headers: Record<string, string> = {};
  if (opts?.cookieChildId) {
    headers.cookie = `${ACTIVE_CHILD_COOKIE}=${opts.cookieChildId}`;
  }
  if (opts?.method === "POST") {
    headers["content-type"] = "application/json";
    headers.origin = opts.origin ?? "http://localhost:3000";
  }
  return new NextRequest(`http://localhost:3000${path}`, {
    method: opts?.method ?? "GET",
    headers,
    ...(opts?.body ? { body: JSON.stringify(opts.body) } : {}),
  });
}

function buildChain(rows: unknown[]) {
  const state = { filters: new Map<string, unknown>() };
  const getFiltered = () =>
    rows.filter((row) => {
      const r = row as Record<string, unknown>;
      for (const [k, v] of state.filters.entries()) {
        if (k === "__in") {
          const { col, values } = v as { col: string; values: unknown[] };
          if (!values.includes(r[col])) return false;
        } else if (r[k] !== v) {
          return false;
        }
      }
      return true;
    });

  const api = {
    select: () => api,
    eq: (col: string, val: unknown) => {
      state.filters.set(col, val);
      return api;
    },
    in: (col: string, values: unknown[]) => {
      state.filters.set("__in", { col, values });
      return api;
    },
    gte: () => api,
    lte: () => api,
    neq: () => api,
    order: () => api,
    limit: () => api,
    insert: async (payload: unknown) => {
      const list = Array.isArray(payload) ? payload : [payload];
      for (const item of list) {
        rows.push({
          ...(item as Record<string, unknown>),
          created_at: new Date().toISOString(),
        });
      }
      return { error: null };
    },
    upsert: async () => ({ error: null }),
    delete: () => ({
      in: async () => ({ error: null }),
      eq: async () => ({ error: null }),
    }),
    maybeSingle: async () => ({ data: getFiltered()[0] ?? null, error: null }),
    then: (resolve: (v: { data: unknown[]; error: null }) => void) =>
      resolve({ data: getFiltered(), error: null }),
  };
  return api;
}

function createMockSupabase(opts: MockOptions = {}) {
  const userId = opts.userId === undefined ? PARENT_A : opts.userId;
  const childOwnerId = opts.childOwnerId ?? PARENT_A;
  const childGrade = opts.childGrade ?? "grade_1";
  const workingLevel = opts.workingLevel ?? "grade_1";
  const consents =
    opts.consents ??
    [
      {
        id: "consent-1",
        parent_id: PARENT_A,
        consent_version: CURRENT_CONSENT_VERSION,
        agreed_at: "2026-12-20T09:00:00Z",
      },
    ];

  const bundles = [
    {
      id: LESSON_1,
      topic_id: "topic-g1",
      title: "Counting Objects 1 to 10",
      short_explanation: "Secret explanation 1",
      order_index: 1,
    },
    {
      id: LESSON_2,
      topic_id: "topic-g1",
      title: "Adding Small Sets",
      short_explanation: "Secret explanation 2",
      order_index: 2,
    },
    {
      id: LESSON_3,
      topic_id: "topic-g1",
      title: "Number Bonds to 5",
      short_explanation: "Secret explanation 3",
      order_index: 3,
    },
    {
      id: GRADE_2_LESSON,
      topic_id: "topic-g2",
      title: "Grade 2 Place Value",
      short_explanation: "Grade 2 secret explanation",
      order_index: 1,
    },
  ];

  const questions = [
    {
      id: Q_PRACTICE,
      lesson_id: LESSON_2,
      objective_id: null,
      type: "number_entry",
      prompt: "2 + 1 = ?",
      options: [],
      correct_answer: "3",
      explanation: "SECRET_PRACTICE_EXPLANATION",
      is_assignment: false,
      status: "approved",
      order_index: 1,
    },
    {
      id: Q_ASSIGN_1,
      lesson_id: LESSON_2,
      objective_id: null,
      type: "number_entry",
      prompt: "2 + 2 = ?",
      options: [],
      correct_answer: "4",
      explanation: "SECRET_ASSIGN_EXPLANATION_1",
      is_assignment: true,
      status: "approved",
      order_index: 2,
    },
    {
      id: Q_ASSIGN_2,
      lesson_id: LESSON_2,
      objective_id: null,
      type: "multiple_choice",
      prompt: "3 + 1 = ?",
      options: ["3", "4", "5"],
      correct_answer: "4",
      explanation: "SECRET_ASSIGN_EXPLANATION_2",
      is_assignment: true,
      status: "approved",
      order_index: 3,
    },
    {
      id: Q_DRAFT,
      lesson_id: LESSON_2,
      objective_id: null,
      type: "number_entry",
      prompt: "Draft question",
      options: [],
      correct_answer: "9",
      explanation: "Draft secret",
      is_assignment: false,
      status: "draft",
      order_index: 4,
    },
    {
      id: Q_OTHER_LESSON,
      lesson_id: LESSON_3,
      objective_id: null,
      type: "number_entry",
      prompt: "Other lesson question",
      options: [],
      correct_answer: "5",
      explanation: "Other secret",
      is_assignment: true,
      status: "approved",
      order_index: 1,
    },
  ];

  const tables: Record<string, unknown[]> = {
    children: [
      {
        id: CHILD_A,
        parent_id: childOwnerId,
        first_name: "Zainab",
        avatar: "avatar_lion",
        grade_level: childGrade,
        daily_time_limit_minutes: opts.dailyLimitMinutes ?? 20,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ],
    parents: [
      { id: PARENT_A, timezone: "Africa/Lagos" },
      { id: PARENT_B, timezone: "Africa/Lagos" },
    ],
    consents: consents.map((c) => ({ ...c, parent_id: userId })),
    child_subject_levels: [
      {
        child_id: CHILD_A,
        subject_code: "mathematics",
        working_level: workingLevel,
      },
    ],
    levels: [
      { id: "lvl-g1", code: "grade_1" },
      { id: "lvl-g2", code: "grade_2" },
    ],
    subjects: [
      { id: "subj-math-g1", level_id: "lvl-g1", code: "mathematics" },
      { id: "subj-math-g2", level_id: "lvl-g2", code: "mathematics" },
    ],
    strands: [
      { id: "strand-g1", subject_id: "subj-math-g1", title: "Number Sense", order_index: 1 },
      { id: "strand-g2", subject_id: "subj-math-g2", title: "Place Value", order_index: 1 },
    ],
    topics: [
      { id: "topic-g1", strand_id: "strand-g1", title: "Counting", description: "", order_index: 1 },
      { id: "topic-g2", strand_id: "strand-g2", title: "Tens & Ones", description: "", order_index: 1 },
    ],
    lessons: bundles,
    lesson_resources: bundles.map((b) => ({
      lesson_id: b.id,
      primary_youtube_id: "dQw4w9WgXcQ",
      fallback_youtube_id: null,
      duration_seconds: 180,
      status: "approved",
      rank: 1,
    })),
    objectives: [],
    questions,
    learning_events: (opts.learningEvents ?? []).map((e) => ({
      ...e,
      child_id: CHILD_A,
    })),
    attempts: (opts.attempts ?? []).map((a) => ({
      ...a,
      child_id: CHILD_A,
      lesson_id: LESSON_2,
    })),
    points_ledger: [],
    badges: [],
    objective_mastery: [],
    child_daily_summary: [],
    child_objective_summary: [],
    video_candidates: [],
  };

  const submissions = new Map<
    string,
    { lessonId: string; questionId: string; givenAnswer: string; isCorrect: boolean }
  >();

  const client = {
    auth: {
      getUser: async () => ({
        data: { user: userId ? { id: userId } : null },
        error: null,
      }),
    },
    from: (table: string) => buildChain(tables[table] ?? []),
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name !== "save_verified_attempt") {
        return { data: null, error: { message: "Unknown RPC" } };
      }
      const key = `${args.p_child_id}:${args.p_submission_id}`;
      const existing = submissions.get(key);
      if (existing) {
        if (
          existing.lessonId !== args.p_lesson_id ||
          existing.questionId !== args.p_question_id ||
          existing.givenAnswer !== args.p_given_answer
        ) {
          return {
            data: null,
            error: { message: "Submission identifier already used" },
          };
        }
        return { data: existing.isCorrect, error: null };
      }
      submissions.set(key, {
        lessonId: args.p_lesson_id as string,
        questionId: args.p_question_id as string,
        givenAnswer: args.p_given_answer as string,
        isCorrect: args.p_is_correct as boolean,
      });
      tables.attempts.push({
        child_id: args.p_child_id,
        lesson_id: args.p_lesson_id,
        question_id: args.p_question_id,
        given_answer: args.p_given_answer,
        is_correct: args.p_is_correct,
        attempted_at: new Date().toISOString(),
      });
      return { data: args.p_is_correct, error: null };
    },
  } as unknown as SupabaseClient;

  return { client, tables };
}

beforeEach(() => {
  mockAuthSupabase = null;
  mockServiceSupabase = null;
});

describe("Unified child-access guards & API routes (mocked unit/route tests — live RLS in tests/rls.test.ts)", () => {
  it("strips correctAnswer and explanation in GET /api/child/lessons/[lessonId]", async () => {
    const { client } = createMockSupabase({
      learningEvents: [
        {
          lesson_id: LESSON_1,
          event_type: "lesson_completed",
          payload: { toStep: "completed" },
          created_at: "2026-12-26T08:00:00Z",
        },
      ],
    });
    mockAuthSupabase = client;
    mockServiceSupabase = client;

    const res = await getLessonRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}`, { cookieChildId: CHILD_A }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    const raw = JSON.stringify(body);
    expect(raw).not.toContain("SECRET_PRACTICE_EXPLANATION");
    expect(raw).not.toContain("SECRET_ASSIGN_EXPLANATION_1");
    expect(body.lesson.practiceQuestions[0].correctAnswer).toBe("");
    expect(body.lesson.assignmentQuestions[0].correctAnswer).toBe("");
    expect(body.lesson.practiceQuestions[0].explanation).toBe("");
  });

  it("blocks direct URL access to a locked lesson and wrong working-level lesson without leaking content", async () => {
    const { client } = createMockSupabase({
      learningEvents: [
        {
          lesson_id: LESSON_1,
          event_type: "lesson_completed",
          payload: { toStep: "completed" },
          created_at: "2026-12-26T08:00:00Z",
        },
      ],
    });

    const locked = await requireEligibleChildLesson({
      request: makeRequest(`/api/child/lessons/${LESSON_3}`, { cookieChildId: CHILD_A }),
      lessonId: LESSON_3,
      deps: { supabase: client, serviceSupabase: client },
    });
    expect(locked.ok).toBe(false);
    if (!locked.ok) {
      expect(locked.response.status).toBe(403);
      const body = await locked.response.json();
      expect(body.code).toBe("lesson_locked");
      expect(JSON.stringify(body)).not.toContain("Secret explanation 3");
    }

    const wrongLevel = await requireEligibleChildLesson({
      request: makeRequest(`/api/child/lessons/${GRADE_2_LESSON}`, { cookieChildId: CHILD_A }),
      lessonId: GRADE_2_LESSON,
      deps: { supabase: client, serviceSupabase: client },
    });
    expect(wrongLevel.ok).toBe(false);
    if (!wrongLevel.ok) {
      expect(wrongLevel.response.status).toBe(403);
      const body = await wrongLevel.response.json();
      expect(body.code).toBe("wrong_working_level");
      expect(JSON.stringify(body)).not.toContain("Grade 2 secret explanation");
    }
  });

  it("denies cross-child access attempts (clears cookie) and preserves cookie when consent is missing/outdated", async () => {
    const cross = createMockSupabase({ userId: PARENT_B, childOwnerId: PARENT_A }).client;
    const crossRes = await requireAuthorizedChildSession(
      makeRequest("/api/child/active-child", { cookieChildId: CHILD_A }),
      { supabase: cross }
    );
    expect(crossRes.ok).toBe(false);
    if (!crossRes.ok) {
      expect(crossRes.response.status).toBe(403);
      expect(crossRes.response.headers.get("set-cookie")).toContain("Max-Age=0");
    }

    const outdated = createMockSupabase({
      consents: [
        { id: "old", consent_version: "placeholder-0.0", agreed_at: "2026-10-01T00:00:00Z" },
      ],
    }).client;
    const consentRes = await requireAuthorizedChildSession(
      makeRequest("/api/child/active-child", { cookieChildId: CHILD_A }),
      { supabase: outdated }
    );
    expect(consentRes.ok).toBe(false);
    if (!consentRes.ok) {
      expect(consentRes.response.status).toBe(403);
      expect((await consentRes.response.json()).code).toBe("CONSENT_REQUIRED");
      expect(consentRes.response.headers.get("set-cookie")).toBeNull();
    }
  });

  it("validates attempts strictly, rejects draft/other-lesson questions, and enforces submissionId idempotency & conflict detection", async () => {
    const { client } = createMockSupabase({
      learningEvents: [
        {
          lesson_id: LESSON_1,
          event_type: "lesson_completed",
          payload: { toStep: "completed" },
          created_at: "2026-12-26T08:00:00Z",
        },
      ],
    });
    mockAuthSupabase = client;
    mockServiceSupabase = client;

    // Malformed submissionId / empty answer -> 400
    const badRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { questionId: Q_PRACTICE, givenAnswer: " ", submissionId: "bad" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(badRes.status).toBe(400);

    // Draft question & other-lesson question -> 404
    for (const qId of [Q_DRAFT, Q_OTHER_LESSON]) {
      const missingRes = await postAttemptRoute(
        makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
          method: "POST",
          cookieChildId: CHILD_A,
          body: { questionId: qId, givenAnswer: "5", submissionId: SUB_2 },
        }),
        { params: Promise.resolve({ lessonId: LESSON_2 }) }
      );
      expect(missingRes.status).toBe(404);
    }

    // Malformed decimal answer ("3abc") is graded false server-side (never parseFloat -> 3)
    const malformedRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { questionId: Q_PRACTICE, givenAnswer: "3abc", submissionId: SUB_1 },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(malformedRes.status).toBe(200);
    const malformedBody = await malformedRes.json();
    expect(malformedBody.isCorrect).toBe(false);
    expect(malformedBody.explanation).toBe("SECRET_PRACTICE_EXPLANATION");

    // Identical submissionId retry -> idempotent 200 returning saved false
    const retryRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { questionId: Q_PRACTICE, givenAnswer: "3abc", submissionId: SUB_1 },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(retryRes.status).toBe(200);
    expect((await retryRes.json()).isCorrect).toBe(false);

    // Conflicting reuse of same submissionId with a different answer -> 409
    const conflictRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { questionId: Q_PRACTICE, givenAnswer: "3", submissionId: SUB_1 },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(conflictRes.status).toBe(409);
    expect((await conflictRes.json()).code).toBe("SUBMISSION_CONFLICT");
  });

  it("ignores client-supplied scores, blocks incomplete assignments, isolates historical replay attempts, and blocks duplicate completion", async () => {
    const { client, tables } = createMockSupabase({
      learningEvents: [
        // Prior completed Run 1 of LESSON_1 (keeps LESSON_2 unlocked)
        {
          lesson_id: LESSON_1,
          event_type: "lesson_completed",
          payload: { toStep: "completed" },
          created_at: "2026-12-20T08:00:00Z",
        },
        // Prior completed Run 1 of LESSON_2 with historical attempts
        {
          lesson_id: LESSON_2,
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: "2026-12-20T09:00:00Z",
        },
        {
          lesson_id: LESSON_2,
          event_type: "lesson_completed",
          payload: { assignmentScore: 2, assignmentTotal: 2 },
          created_at: "2026-12-20T09:10:00Z",
        },
        // Current replay Run 2 in 'assignment'
        {
          lesson_id: LESSON_2,
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: "2026-12-26T10:00:00Z",
        },
        {
          lesson_id: LESSON_2,
          event_type: "step_transition",
          payload: { fromStep: "practising", toStep: "assignment" },
          created_at: "2026-12-26T10:05:00Z",
        },
      ],
      attempts: [
        // Historical Run 1 perfect answers — MUST NOT count in Run 2
        { question_id: Q_ASSIGN_1, is_correct: true, attempted_at: "2026-12-20T09:07:00Z" },
        { question_id: Q_ASSIGN_2, is_correct: true, attempted_at: "2026-12-20T09:08:00Z" },
        // Run 2: only Q_ASSIGN_1 answered (wrong)
        { question_id: Q_ASSIGN_1, is_correct: false, attempted_at: "2026-12-26T10:06:00Z" },
      ],
    });
    mockAuthSupabase = client;
    mockServiceSupabase = client;

    // Incomplete assignment blocked even if attacker passes fake assignmentScore: 99
    const incompleteRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { fromStep: "assignment", toStep: "completed", assignmentScore: 99 },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(incompleteRes.status).toBe(400);
    expect((await incompleteRes.json()).code).toBe("INCOMPLETE_ASSIGNMENT");

    // Answer Q_ASSIGN_2 correctly in Run 2
    tables.attempts.push({
      child_id: CHILD_A,
      lesson_id: LESSON_2,
      question_id: Q_ASSIGN_2,
      is_correct: true,
      attempted_at: "2026-12-26T10:07:00Z",
    });

    // Complete Run 2 while still sending forged assignmentScore: 99 -> server computes 1/2!
    const completeRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { fromStep: "assignment", toStep: "completed", assignmentScore: 99 },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(completeRes.status).toBe(200);
    const completeBody = await completeRes.json();
    expect(completeBody.assignmentScore).toBe(1);
    expect(completeBody.assignmentTotal).toBe(2);

    // Duplicate completion attempt -> 409 STEP_MISMATCH (no duplicate completion event/reward)
    const dupRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { fromStep: "assignment", toStep: "completed" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(dupRes.status).toBe(409);
    expect((await dupRes.json()).code).toBe("STEP_MISMATCH");
  });
});
