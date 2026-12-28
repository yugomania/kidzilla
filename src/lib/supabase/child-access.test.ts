/**
 * Mocked server-side unit & route-handler tests for:
 * - requireAuthorizedChildSession
 * - requireEligibleChildLesson
 * - GET /api/child/lessons/[lessonId] (read-only, never creates a run)
 * - POST /api/child/lessons/[lessonId]/attempt (runId + stage + submissionId)
 * - POST /api/child/lessons/[lessonId]/transition (start/transition/complete RPCs)
 *
 * NOTE: These tests use mocked Supabase clients (no live Postgres).
 * Live Postgres RLS, row locking, and RPC enforcement (including `lesson_runs`
 * and `20261226000002_events_rewards_mastery_access.sql`) are verified via
 * `tests/rls.test.ts` in GitHub Actions CI.
 */
import { describe, expect, it, vi, beforeEach,afterEach } from "vitest";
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
const RUN_OLD = "aaaa1111-1111-4111-8111-111111111111";
const RUN_ACTIVE = "bbbb2222-2222-4222-8222-222222222222";
const SUB_1 = "12121212-1212-4121-8121-121212121212";
const SUB_2 = "13131313-1313-4131-8131-131313131313";
const SUB_3 = "14141414-1414-4141-8141-141414141414";

interface LessonRunRow {
  id: string;
  child_id: string;
  lesson_id: string;
  current_step: string;
  status: string;
  assignment_score: number | null;
  assignment_total: number | null;
  started_at: string;
  completed_at: string | null;
}

interface MockOptions {
  userId?: string | null;
  childOwnerId?: string;
  childGrade?: "grade_1" | "grade_2" | "grade_3";
  workingLevel?: "grade_1" | "grade_2" | "grade_3";
  dailyLimitMinutes?: number;
  consents?: Array<{ id: string; consent_version: string; agreed_at: string }>;
  learningEvents?: Array<{
    lesson_id: string;
    run_id?: string | null;
    event_type: string;
    payload: Record<string, unknown>;
    created_at: string;
  }>;
  lessonRuns?: LessonRunRow[];
  attempts?: Array<{
    question_id: string;
    run_id?: string | null;
    is_correct: boolean;
    attempted_at: string;
    given_answer?: string;
    submission_id?: string;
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
        if (k.startsWith("__in:")) {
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
      state.filters.set("__in:" + col, { col, values });
      return api;
    },
    gte: () => api,
    lte: () => api,
    neq: () => api,
    order: () => api,
    limit: () => api,
    range: async (from: number, to: number) => {
      const data = getFiltered();
      return { data: data.slice(from, to + 1), count: data.length, error: null };
    },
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
    delete: () => {
      const removal = {
        eq: () => removal,
        in: () => removal,
        lte: () => removal,
        then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
      };
      return removal;
    },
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
      publication_state: "legacy",
      order_index: 1,
    },
    {
      id: LESSON_2,
      topic_id: "topic-g1",
      title: "Adding Small Sets",
      short_explanation: "Secret explanation 2",
      publication_state: "legacy",
      order_index: 2,
    },
    {
      id: LESSON_3,
      topic_id: "topic-g1",
      title: "Number Bonds to 5",
      short_explanation: "Secret explanation 3",
      publication_state: "legacy",
      order_index: 3,
    },
    {
      id: GRADE_2_LESSON,
      topic_id: "topic-g2",
      title: "Grade 2 Place Value",
      short_explanation: "Grade 2 secret explanation",
      publication_state: "legacy",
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

  const lessonRuns: LessonRunRow[] = [...(opts.lessonRuns ?? [])];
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
    lesson_runs: lessonRuns,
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
    { lessonId: string; runId: string; questionId: string; givenAnswer: string; isCorrect: boolean }
  >();

  let runSeq = 0;

  const client = {
    auth: {
      getUser: async () => ({
        data: { user: userId ? { id: userId } : null },
        error: null,
      }),
    },
    from: (table: string) => buildChain(tables[table] ?? []),
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "learner_session_lock_mode_enabled") return {data:false,error:null};
      if (name === "consent_runtime_is_approved") return {data:true,error:null};
      if (name === "learner_legacy_curriculum_enabled") return {data:true,error:null};
      if (name === "ensure_learning_revision") return {data:1,error:null};
      if (name === "acknowledge_rewards_revision") return {data:true,error:null};
      if (name === "apply_learning_projections") {
        const daily = args.p_daily as unknown[], objectives = args.p_objectives as unknown[];
        return {data:[{out_daily_count:daily.length,out_objective_count:objectives.length,out_updated_at:new Date().toISOString()}],error:null};
      }
      if (name === "start_lesson_run") {
        const existing = lessonRuns.find(
          (r) =>
            r.child_id === args.p_child_id &&
            r.lesson_id === args.p_lesson_id &&
            r.status === "active"
        );
        if (existing) {
          return {
            data: [
              {
                out_run_id: existing.id,
                out_current_step: existing.current_step,
                out_status: existing.status,
                out_created: false,
              },
            ],
            error: null,
          };
        }
        runSeq += 1;
        const created: LessonRunRow = {
          id: `00000000-0000-4000-8000-00000000000${runSeq}`,
          child_id: args.p_child_id as string,
          lesson_id: args.p_lesson_id as string,
          current_step: "watching",
          status: "active",
          assignment_score: null,
          assignment_total: null,
          started_at: new Date().toISOString(),
          completed_at: null,
        };
        lessonRuns.push(created);
        tables.learning_events.push({
          child_id: args.p_child_id,
          lesson_id: args.p_lesson_id,
          run_id: created.id,
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching", runId: created.id },
          created_at: new Date().toISOString(),
        });
        return {
          data: [
            {
              out_run_id: created.id,
              out_current_step: created.current_step,
              out_status: created.status,
              out_created: true,
            },
          ],
          error: null,
        };
      }

      if (name === "transition_lesson_run") {
        const run = lessonRuns.find(
          (r) =>
            r.id === args.p_run_id &&
            r.child_id === args.p_child_id &&
            r.lesson_id === args.p_lesson_id
        );
        if (!run || run.status !== "active") {
          return { data: null, error: { message: "Invalid or inactive lesson run" } };
        }
        if (run.current_step !== args.p_from_step) {
          return {
            data: null,
            error: { message: `Lesson step mismatch: expected ${run.current_step}` },
          };
        }
        run.current_step = args.p_to_step as string;
        return {
          data: [
            {
              out_run_id: run.id,
              out_current_step: run.current_step,
              out_status: run.status,
            },
          ],
          error: null,
        };
      }

      if (name === "save_verified_run_attempt") {
        const run = lessonRuns.find(
          (r) =>
            r.id === args.p_run_id &&
            r.child_id === args.p_child_id &&
            r.lesson_id === args.p_lesson_id
        );
        if (!run || run.status !== "active") {
          return { data: null, error: { message: "Invalid or inactive lesson run" } };
        }
        const q = questions.find(
          (item) =>
            item.id === args.p_question_id &&
            item.lesson_id === args.p_lesson_id &&
            item.status === "approved"
        );
        if (!q) {
          return { data: null, error: { message: "Question unavailable" } };
        }
        const expected = q.is_assignment ? "assignment" : "practising";
        if (run.current_step !== expected) {
          return { data: null, error: { message: "Incorrect assessment stage" } };
        }
        const key = `${args.p_child_id}:${args.p_submission_id}`;
        const existing = submissions.get(key);
        if (existing) {
          if (
            existing.lessonId !== args.p_lesson_id ||
            existing.runId !== args.p_run_id ||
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
          runId: args.p_run_id as string,
          questionId: args.p_question_id as string,
          givenAnswer: args.p_given_answer as string,
          isCorrect: args.p_is_correct as boolean,
        });
        tables.attempts.push({
          child_id: args.p_child_id,
          lesson_id: args.p_lesson_id,
          run_id: args.p_run_id,
          question_id: args.p_question_id,
          given_answer: args.p_given_answer,
          is_correct: args.p_is_correct,
          attempted_at: new Date().toISOString(),
        });
        return { data: args.p_is_correct, error: null };
      }

      if (name === "complete_verified_lesson_run") {
        const run = lessonRuns.find(
          (r) =>
            r.id === args.p_run_id &&
            r.child_id === args.p_child_id &&
            r.lesson_id === args.p_lesson_id
        );
        if (!run) {
          return { data: null, error: { message: "Invalid or inactive lesson run" } };
        }
        if (run.status === "completed") {
          const newerExists = lessonRuns.some(
            (r2) =>
              r2.child_id === args.p_child_id &&
              r2.lesson_id === args.p_lesson_id &&
              r2.id !== run.id &&
              r2.started_at > run.started_at
          );
          if (newerExists) {
            return { data: null, error: { message: "Stale lesson run" } };
          }
          return {
            data: [
              {
                out_run_id: run.id,
                out_assignment_score: run.assignment_score ?? 0,
                out_assignment_total: run.assignment_total ?? 0,
                out_already_completed: true,
              },
            ],
            error: null,
          };
        }
        if (run.status !== "active") {
          return { data: null, error: { message: "Invalid or inactive lesson run" } };
        }
        if (run.current_step !== "assignment") {
          return {
            data: null,
            error: { message: `Lesson step mismatch: expected ${run.current_step}` },
          };
        }
        const assignQs = questions.filter(
          (q) => q.lesson_id === args.p_lesson_id && q.is_assignment && q.status === "approved"
        );
        const runAttempts = (
          tables.attempts as Array<{
            child_id: string;
            lesson_id: string;
            run_id?: string | null;
            question_id: string;
            is_correct: boolean;
          }>
        ).filter(
          (a) =>
            a.child_id === args.p_child_id &&
            a.lesson_id === args.p_lesson_id &&
            a.run_id === args.p_run_id
        );
        const firstByQ = new Map<string, boolean>();
        for (const a of runAttempts) {
          if (!firstByQ.has(a.question_id)) firstByQ.set(a.question_id, a.is_correct);
        }
        const answered = assignQs.filter((q) => firstByQ.has(q.id)).length;
        if (answered < assignQs.length) {
          return {
            data: null,
            error: {
              message: `Incomplete assignment: ${assignQs.length - answered} question(s) remaining`,
            },
          };
        }
        const score = assignQs.filter((q) => firstByQ.get(q.id) === true).length;
        run.status = "completed";
        run.current_step = "completed";
        run.assignment_score = score;
        run.assignment_total = assignQs.length;
        run.completed_at = new Date().toISOString();
        tables.learning_events.push({
          child_id: args.p_child_id,
          lesson_id: args.p_lesson_id,
          run_id: run.id,
          event_type: "lesson_completed",
          payload: { assignmentScore: score, assignmentTotal: assignQs.length, runId: run.id },
          created_at: new Date().toISOString(),
        });
        return {
          data: [
            {
              out_run_id: run.id,
              out_assignment_score: score,
              out_assignment_total: assignQs.length,
              out_already_completed: false,
            },
          ],
          error: null,
        };
      }

      return { data: null, error: { message: "Unknown RPC" } };
    },
  } as unknown as SupabaseClient;

  return { client, tables, lessonRuns };
}

afterEach(()=>vi.unstubAllEnvs());
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","http://127.0.0.1:54321");
  mockAuthSupabase = null;
  mockServiceSupabase = null;
});

describe("Unified child-access guards & verified lesson run API routes (mocked — live Postgres in tests/rls.test.ts)", () => {
  it("strips correctAnswer and explanation and stays strictly read-only on GET (never creates a lesson_run)", async () => {
    const { client, lessonRuns } = createMockSupabase({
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
    expect(body.sessionProgress.runId).toBeNull();
    expect(body.sessionProgress.currentStep).toBe("not_started");
    expect(body.nextRecommendedLesson).toEqual({
      id: LESSON_3,
      title: "Number Bonds to 5",
      subjectCode: "mathematics",
      href: `/child/lesson/${LESSON_3}`,
    });
    expect(lessonRuns).toHaveLength(0);
    const raw = JSON.stringify(body);
    expect(raw).not.toContain("SECRET_PRACTICE_EXPLANATION");
    expect(raw).not.toContain("SECRET_ASSIGN_EXPLANATION_1");
    expect(body.lesson.practiceQuestions[0].correctAnswer).toBe("");
    expect(body.lesson.assignmentQuestions[0].correctAnswer).toBe("");
  });

  it("blocks direct URL access to locked and wrong working-level lessons without leaking content", async () => {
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

  it("refuses child requests using placeholder consent against a non-loopback endpoint",async()=>{
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://synthetic-project.supabase.co");
    const {client}=createMockSupabase();
    const response=await requireAuthorizedChildSession(makeRequest("/api/child/active-child",{cookieChildId:CHILD_A}),{supabase:client});
    expect(response.ok).toBe(false);
    if(!response.ok){
      expect(response.response.status).toBe(403);
      expect(await response.response.json()).toMatchObject({code:"CONSENT_REQUIRED",consentStatus:"review_pending",requiredVersion:"review-pending"});
      expect(response.response.headers.get("set-cookie")).toBeNull();
    }
  });
  it("denies cross-child access (clears cookie) and preserves cookie when consent needs renewal", async () => {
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

  it("requires valid active runId, enforces practice/assignment stages, and validates submissionId idempotency/conflicts", async () => {
    const { client } = createMockSupabase({
      learningEvents: [
        {
          lesson_id: LESSON_1,
          event_type: "lesson_completed",
          payload: { toStep: "completed" },
          created_at: "2026-12-26T08:00:00Z",
        },
      ],
      lessonRuns: [
        {
          id: RUN_OLD,
          child_id: CHILD_A,
          lesson_id: LESSON_2,
          current_step: "completed",
          status: "completed",
          assignment_score: 2,
          assignment_total: 2,
          started_at: "2026-12-20T09:00:00Z",
          completed_at: "2026-12-20T09:10:00Z",
        },
        {
          id: RUN_ACTIVE,
          child_id: CHILD_A,
          lesson_id: LESSON_2,
          current_step: "practising",
          status: "active",
          assignment_score: null,
          assignment_total: null,
          started_at: "2026-12-26T09:00:00Z",
          completed_at: null,
        },
      ],
    });
    mockAuthSupabase = client;
    mockServiceSupabase = client;

    // Missing runId -> 400
    const missingRunRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { questionId: Q_PRACTICE, givenAnswer: "3", submissionId: SUB_1 },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(missingRunRes.status).toBe(400);

    // Stale/completed runId -> 409 INVALID_RUN
    const staleRunRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: {
          runId: RUN_OLD,
          questionId: Q_PRACTICE,
          givenAnswer: "3",
          submissionId: SUB_1,
        },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(staleRunRes.status).toBe(409);
    expect((await staleRunRes.json()).code).toBe("INVALID_RUN");

    // Assignment question submitted during 'practising' stage -> 409 INVALID_STAGE
    const wrongStageRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: {
          runId: RUN_ACTIVE,
          questionId: Q_ASSIGN_1,
          givenAnswer: "4",
          submissionId: SUB_3,
        },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(wrongStageRes.status).toBe(409);
    expect((await wrongStageRes.json()).code).toBe("INVALID_STAGE");

    // Draft & other-lesson questions -> 404
    for (const qId of [Q_DRAFT, Q_OTHER_LESSON]) {
      const missingRes = await postAttemptRoute(
        makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
          method: "POST",
          cookieChildId: CHILD_A,
          body: {
            runId: RUN_ACTIVE,
            questionId: qId,
            givenAnswer: "5",
            submissionId: SUB_2,
          },
        }),
        { params: Promise.resolve({ lessonId: LESSON_2 }) }
      );
      expect(missingRes.status).toBe(404);
    }

    // Malformed decimal answer graded false server-side + idempotent retry + conflict 409
    const malformedRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: {
          runId: RUN_ACTIVE,
          questionId: Q_PRACTICE,
          givenAnswer: "3abc",
          submissionId: SUB_1,
        },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(malformedRes.status).toBe(200);
    expect((await malformedRes.json()).isCorrect).toBe(false);

    const retryRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: {
          runId: RUN_ACTIVE,
          questionId: Q_PRACTICE,
          givenAnswer: "3abc",
          submissionId: SUB_1,
        },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(retryRes.status).toBe(200);
    expect((await retryRes.json()).isCorrect).toBe(false);

    const conflictRes = await postAttemptRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/attempt`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: {
          runId: RUN_ACTIVE,
          questionId: Q_PRACTICE,
          givenAnswer: "3",
          submissionId: SUB_1,
        },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(conflictRes.status).toBe(409);
    expect((await conflictRes.json()).code).toBe("SUBMISSION_CONFLICT");
  });

  it("isolates previous run attempts, ignores forged scores, rejects incomplete assignments, and completes idempotently", async () => {
    const { client, tables } = createMockSupabase({
      learningEvents: [
        {
          lesson_id: LESSON_1,
          event_type: "lesson_completed",
          payload: { toStep: "completed" },
          created_at: "2026-12-20T08:00:00Z",
        },
      ],
      lessonRuns: [
        {
          id: RUN_OLD,
          child_id: CHILD_A,
          lesson_id: LESSON_2,
          current_step: "completed",
          status: "completed",
          assignment_score: 2,
          assignment_total: 2,
          started_at: "2026-12-20T09:00:00Z",
          completed_at: "2026-12-20T09:10:00Z",
        },
        {
          id: RUN_ACTIVE,
          child_id: CHILD_A,
          lesson_id: LESSON_2,
          current_step: "assignment",
          status: "active",
          assignment_score: null,
          assignment_total: null,
          started_at: "2026-12-26T10:00:00Z",
          completed_at: null,
        },
      ],
      attempts: [
        // Prior run perfect attempts — MUST NOT satisfy RUN_ACTIVE
        {
          question_id: Q_ASSIGN_1,
          run_id: RUN_OLD,
          is_correct: true,
          attempted_at: "2026-12-20T09:07:00Z",
        },
        {
          question_id: Q_ASSIGN_2,
          run_id: RUN_OLD,
          is_correct: true,
          attempted_at: "2026-12-20T09:08:00Z",
        },
        // Current run: only Q_ASSIGN_1 answered (wrong)
        {
          question_id: Q_ASSIGN_1,
          run_id: RUN_ACTIVE,
          is_correct: false,
          attempted_at: "2026-12-26T10:06:00Z",
        },
      ],
    });
    mockAuthSupabase = client;
    mockServiceSupabase = client;

    // Incomplete assignment blocked even with forged score
    const incompleteRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: {
          runId: RUN_ACTIVE,
          fromStep: "assignment",
          toStep: "completed",
          assignmentScore: 99,
        },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(incompleteRes.status).toBe(400);
    expect((await incompleteRes.json()).code).toBe("INCOMPLETE_ASSIGNMENT");

    // Stale completed RUN_OLD rejected once newer RUN_ACTIVE exists
    const staleCompleteRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { runId: RUN_OLD, fromStep: "assignment", toStep: "completed" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(staleCompleteRes.status).toBe(409);
    expect((await staleCompleteRes.json()).code).toBe("INVALID_RUN");

    // Add Q_ASSIGN_2 correct attempt in RUN_ACTIVE
    tables.attempts.push({
      child_id: CHILD_A,
      lesson_id: LESSON_2,
      run_id: RUN_ACTIVE,
      question_id: Q_ASSIGN_2,
      is_correct: true,
      attempted_at: "2026-12-26T10:07:00Z",
    });

    // Complete RUN_ACTIVE ignoring forged assignmentScore: 99 -> server computes 1/2
    const completeRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: {
          runId: RUN_ACTIVE,
          fromStep: "assignment",
          toStep: "completed",
          assignmentScore: 99,
        },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(completeRes.status).toBe(200);
    const completeBody = await completeRes.json();
    expect(completeBody.assignmentScore).toBe(1);
    expect(completeBody.assignmentTotal).toBe(2);
    expect(completeBody.alreadyCompleted).toBe(false);

    // Repeating completion with same active runId is idempotent (alreadyCompleted: true)
    const dupRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { runId: RUN_ACTIVE, fromStep: "assignment", toStep: "completed" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(dupRes.status).toBe(200);
    const dupBody = await dupRes.json();
    expect(dupBody.alreadyCompleted).toBe(true);
    expect(dupBody.assignmentScore).toBe(1);
    expect(dupBody.syncPending).toBe(false);
  });

  it("returns 200 completed with syncPending=true when rewards or projection sync fails after verified completion, and reconciles idempotently on retry", async () => {
    const { client, tables } = createMockSupabase({
      learningEvents: [
        {
          lesson_id: LESSON_1,
          event_type: "lesson_completed",
          payload: { toStep: "completed" },
          created_at: "2026-12-20T08:00:00Z",
        },
      ],
      lessonRuns: [
        {
          id: RUN_ACTIVE,
          child_id: CHILD_A,
          lesson_id: LESSON_2,
          current_step: "assignment",
          status: "active",
          assignment_score: null,
          assignment_total: null,
          started_at: "2026-12-26T10:00:00Z",
          completed_at: null,
        },
      ],
      attempts: [
        {
          question_id: Q_ASSIGN_1,
          run_id: RUN_ACTIVE,
          is_correct: true,
          attempted_at: "2026-12-26T10:06:00Z",
        },
        {
          question_id: Q_ASSIGN_2,
          run_id: RUN_ACTIVE,
          is_correct: true,
          attempted_at: "2026-12-26T10:07:00Z",
        },
      ],
    });

    const originalFrom = client.from.bind(client);
    let failLedgerUpsert = true;
    (client as unknown as { from: (table: string) => unknown }).from = (table: string) => {
      const chain = originalFrom(table) as unknown as Record<string, unknown>;
      if (table === "points_ledger" && failLedgerUpsert) {
        return {
          ...chain,
          upsert: async () => ({ error: { message: "transient rewards outage" } }),
        };
      }
      return chain;
    };

    mockAuthSupabase = client;
    mockServiceSupabase = client;

    // 1. Completion succeeds, but reward sync throws -> 200 completed with syncPending=true
    const firstRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { runId: RUN_ACTIVE, fromStep: "assignment", toStep: "completed" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(firstRes.status).toBe(200);
    const firstBody = await firstRes.json();
    expect(firstBody.nextStep).toBe("completed");
    expect(firstBody.assignmentScore).toBe(2);
    expect(firstBody.assignmentTotal).toBe(2);
    expect(firstBody.rewardsSynced).toBe(false);
    expect(firstBody.syncPending).toBe(true);
    expect(firstBody.nextRecommendedLesson?.id).toBe(LESSON_3);

    const completionEventsBefore = (
      tables.learning_events as Array<{ lesson_id: string; event_type: string }>
    ).filter((e) => e.lesson_id === LESSON_2 && e.event_type === "lesson_completed");
    expect(completionEventsBefore).toHaveLength(1);

    // 2. Rewards service recovers; retry with the exact same completed runId reconciles idempotently
    failLedgerUpsert = false;
    const retryRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { runId: RUN_ACTIVE, fromStep: "assignment", toStep: "completed" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(retryRes.status).toBe(200);
    const retryBody = await retryRes.json();
    expect(retryBody.alreadyCompleted).toBe(true);
    expect(retryBody.rewardsSynced).toBe(true);
    expect(retryBody.projectionsSynced).toBe(true);
    expect(retryBody.syncPending).toBe(false);
    expect(retryBody.rewards).not.toBeNull();

    const completionEventsAfter = (
      tables.learning_events as Array<{ lesson_id: string; event_type: string }>
    ).filter((e) => e.lesson_id === LESSON_2 && e.event_type === "lesson_completed");
    expect(completionEventsAfter).toHaveLength(1);
  });

  it("allows safe idempotent reward-sync retry for an already-completed run after the daily limit is reached, without starting a new lesson or changing verified score", async () => {
    const nowMs = Date.now();
    const { client, lessonRuns, tables } = createMockSupabase({
      dailyLimitMinutes: 1,
      learningEvents: [
        {
          lesson_id: LESSON_1,
          event_type: "lesson_completed",
          payload: { toStep: "completed" },
          created_at: new Date(nowMs - 120_000).toISOString(),
        },
        {
          lesson_id: LESSON_2,
          event_type: "step_transition",
          payload: { fromStep: "practising", toStep: "assignment" },
          created_at: new Date(nowMs - 10_000).toISOString(),
        },
      ],
      lessonRuns: [
        {
          id: RUN_ACTIVE,
          child_id: CHILD_A,
          lesson_id: LESSON_2,
          current_step: "assignment",
          status: "active",
          assignment_score: null,
          assignment_total: null,
          started_at: new Date(nowMs - 60_000).toISOString(),
          completed_at: null,
        },
      ],
      attempts: [
        {
          question_id: Q_ASSIGN_1,
          run_id: RUN_ACTIVE,
          is_correct: true,
          attempted_at: new Date(nowMs - 5_000).toISOString(),
        },
        {
          question_id: Q_ASSIGN_2,
          run_id: RUN_ACTIVE,
          is_correct: false,
          attempted_at: new Date(nowMs - 4_000).toISOString(),
        },
      ],
    });

    const originalFrom = client.from.bind(client);
    let failLedgerUpsert = true;
    (client as unknown as { from: (table: string) => unknown }).from = (table: string) => {
      const chain = originalFrom(table) as unknown as Record<string, unknown>;
      if (table === "points_ledger" && failLedgerUpsert) {
        return {
          ...chain,
          upsert: async () => ({ error: { message: "transient rewards outage" } }),
        };
      }
      return chain;
    };

    mockAuthSupabase = client;
    mockServiceSupabase = client;

    // 1. Complete RUN_ACTIVE while rewards sync fails -> 200 completed (1/2) with syncPending=true
    const finishRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { runId: RUN_ACTIVE, fromStep: "assignment", toStep: "completed" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(finishRes.status).toBe(200);
    const finishBody = await finishRes.json();
    expect(finishBody.assignmentScore).toBe(1);
    expect(finishBody.syncPending).toBe(true);
    expect(lessonRuns).toHaveLength(1);

    // 2. Starting a new lesson (LESSON_3) is strictly blocked by daily_limit_reached (0 new runs)
    const startNextRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_3}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { fromStep: "not_started", toStep: "watching" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_3 }) }
    );
    expect(startNextRes.status).toBe(403);
    expect((await startNextRes.json()).code).toBe("daily_limit_reached");
    expect(lessonRuns).toHaveLength(1);

    // 3. Starting a replay of LESSON_2 is also blocked by daily_limit_reached
    const replayRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { fromStep: "not_started", toStep: "watching" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(replayRes.status).toBe(403);
    expect((await replayRes.json()).code).toBe("daily_limit_reached");
    expect(lessonRuns).toHaveLength(1);

    // 4. Retrying reward sync for the exact completed RUN_ACTIVE succeeds even under daily limit
    failLedgerUpsert = false;
    const retryRes = await postTransitionRoute(
      makeRequest(`/api/child/lessons/${LESSON_2}/transition`, {
        method: "POST",
        cookieChildId: CHILD_A,
        body: { runId: RUN_ACTIVE, fromStep: "assignment", toStep: "completed" },
      }),
      { params: Promise.resolve({ lessonId: LESSON_2 }) }
    );
    expect(retryRes.status).toBe(200);
    const retryBody = await retryRes.json();
    expect(retryBody.alreadyCompleted).toBe(true);
    expect(retryBody.assignmentScore).toBe(1);
    expect(retryBody.assignmentTotal).toBe(2);
    expect(retryBody.syncPending).toBe(false);
    expect(retryBody.rewards).not.toBeNull();
    expect(lessonRuns).toHaveLength(1);
    const completedForLesson2 = (
      tables.learning_events as Array<{ lesson_id: string; event_type: string }>
    ).filter((e) => e.lesson_id === LESSON_2 && e.event_type === "lesson_completed");
    expect(completedForLesson2).toHaveLength(1);
  });
});
