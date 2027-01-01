import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { middleware, ACTIVE_CHILD_COOKIE } from "../src/middleware";
import {
  extractCompletedLessonIds,
  fetchLessonBundle,
  fetchLessonsForChildSubject,
} from "../src/modules/curriculum";
import {
  performLessonTransition,
  fetchLessonSessionProgress,
  getNextStep,
  DailyTimeLimitReachedError,
  type LessonStep,
} from "../src/modules/sessions";
import {
  recordQuestionAttempt,
  evaluateWorkingLevelProposal,
  updateObjectiveMasteryAndProposeLevel,
} from "../src/modules/assessment";
import { fetchChildRewards, syncChildRewards, syncChildRewardsAndMark } from "../src/modules/rewards";
import {
  buildChildProjections,
  completeLessonAndUpdateProjections,
  fetchParentDashboardData,
} from "../src/modules/analytics";
import { runLearningReconciliation } from "../src/modules/reconciliation";
import {retrieveReviewedAnswer} from "../src/modules/tutor/reviewed-bank";
import { POST as proposalPostRoute } from "../src/app/api/family/proposals/[id]/route";
import { POST as workingLevelPostRoute } from "../src/app/api/family/working-level/route";
import { PATCH as settingsPatchRoute } from "../src/app/api/family/settings/route";
import { DELETE as deleteChildRoute } from "../src/app/api/family/children/[id]/route";
import { POST as exitChildModePostRoute } from "../src/app/api/family/exit-child-mode/route";
import { POST as enterChildModePostRoute } from "../src/app/api/family/enter-child-mode/route";
import { GET as childRewardsGetRoute } from "../src/app/api/child/rewards/route";
import { GET as adminTutorGetRoute } from "../src/app/api/admin/tutor/route";
import { GET as adminCurriculumGetRoute } from "../src/app/api/admin/curriculum/route";
import { POST as adminTutorPurgeRoute } from "../src/app/api/admin/tutor/purge/route";
import {
  batchGenerateDraftQuestions,
  loadPublishedTutorGrounding,
  runDryTutorEvalCase,
  processTutorHintRequest,
  purgeExpiredTutorMessageContent,
} from "../src/modules/tutor";
import {
  addManualCandidate,
  approveCandidate,
  reorderLessonCandidates,
  runDiscoveryJob,
  runRevalidationJob,
  type YouTubeClient,
} from "../src/modules/content";
import type { Database } from "../src/types/database.types";

interface LocalSupabaseConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

function parseEnvLines(output: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function resolveLocalSupabaseConfig(): LocalSupabaseConfig {
  let url = process.env.SUPABASE_URL;
  let anonKey = process.env.SUPABASE_ANON_KEY;
  let serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceRoleKey) {
    try {
      const statusOutput = execFileSync(
        process.platform === "win32"
          ? "node_modules\\.bin\\supabase.cmd"
          : "node_modules/.bin/supabase",
        ["status", "-o", "env"],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        }
      );
      const parsed = parseEnvLines(statusOutput);
      url = url || parsed.API_URL;
      anonKey = anonKey || parsed.ANON_KEY || parsed.PUBLISHABLE_KEY;
      serviceRoleKey = serviceRoleKey || parsed.SERVICE_ROLE_KEY || parsed.SECRET_KEY;
    } catch {
      // Fall back to explicit error below if env vars are also unset
    }
  }

  if (!url || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Could not resolve local Supabase connection details. Start local Supabase with `npx supabase start` or set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  const parsedUrl = new URL(url);
  if (parsedUrl.hostname !== "127.0.0.1" && parsedUrl.hostname !== "localhost") {
    throw new Error(
      `Refusing to run RLS tests against non-local Supabase host: ${parsedUrl.hostname}`
    );
  }

  return { url, anonKey, serviceRoleKey };
}

async function createTestUserClient(
  config: LocalSupabaseConfig,
  serviceClient: SupabaseClient<Database>,
  email: string,
  role: "parent" | "admin",
  cleanupUserIds: string[]
): Promise<{ userId: string; client: SupabaseClient<Database> }> {
  const password = "TestPassword123!";
  const { data: created, error: createUserErr } = await serviceClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  expect(createUserErr).toBeNull();
  const userId = created.user!.id;
  cleanupUserIds.push(userId);

  const { error: parentInsertErr } = await serviceClient
    .from("parents")
    .upsert({ id: userId, email, role }, { onConflict: "id" });
  expect(parentInsertErr).toBeNull();

  const client = createClient<Database>(config.url, config.anonKey, {
    auth: { persistSession: false },
  });
  const { data: signedIn, error: signInErr } = await client.auth.signInWithPassword({
    email,
    password,
  });
  expect(signInErr).toBeNull();
  expect(signedIn.session).toBeDefined();

  return { userId, client };
}

describe("Milestone 2 Part A: Database & Row-Level Security (RLS) Tests", () => {
  let config: LocalSupabaseConfig;
  let serviceClient: SupabaseClient<Database>;
  const cleanupUserIds: string[] = [];

  beforeAll(async () => {
    config = resolveLocalSupabaseConfig();

    const res = await fetch(`${config.url}/rest/v1/`, {
      headers: { apikey: config.anonKey },
    });
    if (!res.ok && res.status !== 200 && res.status !== 401) {
      throw new Error(
        `Local Supabase at ${config.url} returned unexpected status ${res.status}. Run 'npx supabase start' first.`
      );
    }

    serviceClient = createClient<Database>(config.url, config.serviceRoleKey, {
      auth: { persistSession: false },
    });
  }, 30000);

  afterAll(async () => {
    for (const userId of cleanupUserIds) {
      await serviceClient.auth.admin.deleteUser(userId);
    }
  });

  it("verifies seeded Grades 1-3 curriculum, sample lessons, objectives, and prerequisites", async () => {
    const anonClient = createClient<Database>(config.url, config.anonKey, {
      auth: { persistSession: false },
    });

    const { data: levels, error: levelsErr } = await anonClient
      .from("levels")
      .select("code")
      .order("code");
    expect(levelsErr).toBeNull();
    expect(levels?.map((l) => l.code)).toEqual(["grade_1", "grade_2", "grade_3"]);

    const { data: subjects, error: subjectsErr } = await anonClient
      .from("subjects")
      .select("code");
    expect(subjectsErr).toBeNull();
    expect(subjects).toHaveLength(6);

    const { data: sampleLessons, error: lessonsErr } = await anonClient
      .from("lessons")
      .select("id, is_sample")
      .eq("is_sample", true);
    expect(lessonsErr).toBeNull();
    expect(sampleLessons).toHaveLength(10);

    const { data: objectives, error: objErr } = await anonClient
      .from("objectives")
      .select("id");
    expect(objErr).toBeNull();
    expect((objectives ?? []).length).toBeGreaterThanOrEqual(20);

    const { data: prereqs, error: prereqErr } = await anonClient
      .from("objective_prerequisites")
      .select("objective_id, prerequisite_objective_id");
    expect(prereqErr).toBeNull();
    expect((prereqs ?? []).length).toBeGreaterThan(0);

    // Verify counting before addition link exists in seed
    expect(prereqs).toContainEqual({
      objective_id: "e0000002-0000-0000-0000-000000000001",
      prerequisite_objective_id: "e0000001-0000-0000-0000-000000000001",
    });

    const { data: resources, error: resErr } = await anonClient
      .from("lesson_resources")
      .select("id, status");
    expect(resErr).toBeNull();
    expect(resources).toHaveLength(10);
  });

  it("prevents cycles in objective_prerequisites (A needs B and B needs A is rejected)", async () => {
    const runId = `${Date.now()}_cycles`;
    const adminUser = await createTestUserClient(
      config,
      serviceClient,
      `cycle_admin_${runId}@test.local`,
      "admin",
      cleanupUserIds
    );

    // Create 3 isolated test objectives on Lesson 1 so seed edges are untouched
    const { data: tempObjectives, error: tempObjErr } = await adminUser.client
      .from("objectives")
      .insert([
        {
          lesson_id: "00000001-0000-0000-0000-000000000001",
          description: "Temp Objective A",
          order_index: 101,
        },
        {
          lesson_id: "00000001-0000-0000-0000-000000000001",
          description: "Temp Objective B",
          order_index: 102,
        },
        {
          lesson_id: "00000001-0000-0000-0000-000000000001",
          description: "Temp Objective C",
          order_index: 103,
        },
      ])
      .select("id, description");
    expect(tempObjErr).toBeNull();
    expect(tempObjectives).toHaveLength(3);

    const objA = tempObjectives!.find((o) => o.description === "Temp Objective A")!.id;
    const objB = tempObjectives!.find((o) => o.description === "Temp Objective B")!.id;
    const objC = tempObjectives!.find((o) => o.description === "Temp Objective C")!.id;

    try {
      // 1. Self-dependency rejected
      const { error: selfErr } = await adminUser.client
        .from("objective_prerequisites")
        .insert({ objective_id: objA, prerequisite_objective_id: objA });
      expect(selfErr).not.toBeNull();

      // 2. A needs B succeeds
      const { error: abErr } = await adminUser.client
        .from("objective_prerequisites")
        .insert({ objective_id: objA, prerequisite_objective_id: objB });
      expect(abErr).toBeNull();

      // 3. Direct 2-cycle: B needs A MUST be rejected
      const { error: baErr } = await adminUser.client
        .from("objective_prerequisites")
        .insert({ objective_id: objB, prerequisite_objective_id: objA });
      expect(baErr).not.toBeNull();

      // 4. B needs C succeeds (chain A -> B -> C)
      const { error: bcErr } = await adminUser.client
        .from("objective_prerequisites")
        .insert({ objective_id: objB, prerequisite_objective_id: objC });
      expect(bcErr).toBeNull();

      // 5. Transitive 3-cycle: C needs A MUST be rejected
      const { error: caErr } = await adminUser.client
        .from("objective_prerequisites")
        .insert({ objective_id: objC, prerequisite_objective_id: objA });
      expect(caErr).not.toBeNull();

      // 6. Valid diamond DAG edge (A also needs C) succeeds
      const { error: acErr } = await adminUser.client
        .from("objective_prerequisites")
        .insert({ objective_id: objA, prerequisite_objective_id: objC });
      expect(acErr).toBeNull();
    } finally {
      await serviceClient
        .from("objectives")
        .delete()
        .in("id", [objA, objB, objC]);
    }
  });

  it("enforces strict parent isolation and immutability on consents and children", async () => {
    const runId = `${Date.now()}_children_consents`;
    const parentA = await createTestUserClient(
      config,
      serviceClient,
      `parent_a_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );
    const parentB = await createTestUserClient(
      config,
      serviceClient,
      `parent_b_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );

    // An own-parent direct JWT cannot forge consent. Service inserts a
    // legacy fixture for isolation checks, not a real consent action.
    const { error: forged } = await parentA.client.from("consents").insert({
      parent_id: parentA.userId, consent_version: "placeholder-0.1",
    });
    expect(forged).not.toBeNull();
    const { data: consentA, error: consentErr } = await serviceClient
      .from("consents")
      .insert({
        parent_id: parentA.userId,
        consent_version: "v1.0-pilot",
      })
      .select()
      .single();
    expect(consentErr).toBeNull();
    expect(consentA).toBeDefined();

    // Parent A CANNOT update or delete their own consent rows
    const { error: selfUpdateConsent } = await parentA.client
      .from("consents")
      .update({ consent_version: "tampered" })
      .eq("id", consentA!.id)
      .select();
    expect(selfUpdateConsent).not.toBeNull();

    const { error: selfDeleteConsent } = await parentA.client
      .from("consents")
      .delete()
      .eq("id", consentA!.id)
      .select();
    expect(selfDeleteConsent).not.toBeNull();

    // Parent B cannot read, insert, update, or delete Parent A's consent
    const { data: parentBConsents } = await parentB.client.from("consents").select("*");
    expect(parentBConsents).toHaveLength(0);

    const { error: crossConsentInsertErr } = await parentB.client.from("consents").insert({
      parent_id: parentA.userId,
      consent_version: "v1.0-pilot",
    });
    expect(crossConsentInsertErr).not.toBeNull();

    const { error: crossConsentUpdate } = await parentB.client
      .from("consents")
      .update({ consent_version: "tampered" })
      .eq("id", consentA!.id)
      .select();
    expect(crossConsentUpdate).not.toBeNull();

    const { error: crossConsentDelete } = await parentB.client
      .from("consents")
      .delete()
      .eq("id", consentA!.id)
      .select();
    expect(crossConsentDelete).not.toBeNull();

    // Parent A's consent record remains unchanged
    const { data: verifiedConsentA } = await parentA.client
      .from("consents")
      .select("consent_version")
      .eq("id", consentA!.id)
      .single();
    expect(verifiedConsentA?.consent_version).toBe("v1.0-pilot");

    // Historical consent alone no longer permits creating a learner.
    const { error: outdatedChild } = await parentA.client.from("children").insert({
      parent_id: parentA.userId, first_name: "Blocked", avatar: "avatar_owl", grade_level: "grade_1",
    });
    expect(outdatedChild).not.toBeNull();
    const current = await serviceClient.rpc("record_parent_consent", { p_parent_id: parentA.userId });
    expect(current.error).toBeNull();
    // Parent A creates Child A with current verified consent.
    const { data: childA, error: childInsertErr } = await parentA.client
      .from("children")
      .insert({
        parent_id: parentA.userId,
        first_name: "Chiamaka",
        avatar: "avatar_lion",
        grade_level: "grade_1",
        daily_time_limit_minutes: 20,
      })
      .select()
      .single();
    expect(childInsertErr).toBeNull();
    expect(childA!.first_name).toBe("Chiamaka");

    // Parent A can read their own child
    const { data: parentAChildren } = await parentA.client.from("children").select("*");
    expect(parentAChildren).toHaveLength(1);
    expect(parentAChildren![0].id).toBe(childA!.id);

    // Parent B cannot read Parent A's child
    const { data: parentBChildren } = await parentB.client.from("children").select("*");
    expect(parentBChildren).toHaveLength(0);

    const { data: parentBDirect } = await parentB.client
      .from("children")
      .select("*")
      .eq("id", childA!.id);
    expect(parentBDirect).toHaveLength(0);

    // Parent B cannot insert a child under Parent A's parent_id
    const { error: crossInsertErr } = await parentB.client.from("children").insert({
      parent_id: parentA.userId,
      first_name: "Intruder",
      avatar: "avatar_fox",
      grade_level: "grade_1",
      daily_time_limit_minutes: 15,
    });
    expect(crossInsertErr).not.toBeNull();

    // Parent B cannot update or delete Parent A's child
    const { data: updateAttempt } = await parentB.client
      .from("children")
      .update({ first_name: "Tampered" })
      .eq("id", childA!.id)
      .select();
    expect(updateAttempt).toHaveLength(0);

    const { data: deleteAttempt } = await parentB.client
      .from("children")
      .delete()
      .eq("id", childA!.id)
      .select();
    expect(deleteAttempt).toHaveLength(0);
  });

  it("blocks child creation at the database level until a consent row exists for that parent", async () => {
    const runId = `${Date.now()}_consent_gate`;
    const parentUser = await createTestUserClient(
      config,
      serviceClient,
      `consent_gate_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );

    // 1. Verify auth sign-up created the parents row automatically
    const { data: parentRow, error: parentReadErr } = await parentUser.client
      .from("parents")
      .select("id, role")
      .eq("id", parentUser.userId)
      .single();
    expect(parentReadErr).toBeNull();
    expect(parentRow?.role).toBe("parent");

    // 2. Attempting to insert a child BEFORE consent MUST fail at DB RLS level
    const { error: blockedChildErr } = await parentUser.client.from("children").insert({
      parent_id: parentUser.userId,
      first_name: "Blocked",
      avatar: "avatar_lion",
      grade_level: "grade_1",
      daily_time_limit_minutes: 20,
    });
    expect(blockedChildErr).not.toBeNull();

    // 3. Record current consent through the service-only lifecycle RPC
    const { error: consentErr } = await serviceClient.rpc("record_parent_consent", { p_parent_id: parentUser.userId });
    expect(consentErr).toBeNull();

    // 4. Child creation now succeeds
    const { data: allowedChild, error: allowedErr } = await parentUser.client
      .from("children")
      .insert({
        parent_id: parentUser.userId,
        first_name: "Ada",
        avatar: "avatar_owl",
        grade_level: "grade_1",
        daily_time_limit_minutes: 20,
      })
      .select()
      .single();
    expect(allowedErr).toBeNull();
    expect(allowedChild?.first_name).toBe("Ada");
  });

  it("stores school grade and per-subject working level separately and blocks cross-parent access to child_subject_levels", async () => {
    const runId = `${Date.now()}_levels`;
    const parentA = await createTestUserClient(
      config,
      serviceClient,
      `parent_a_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );
    const parentB = await createTestUserClient(
      config,
      serviceClient,
      `parent_b_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );

    await serviceClient.from("consents").insert({
      parent_id: parentA.userId,
      consent_version: "placeholder-0.1",
    });
    await serviceClient.from("consents").insert({
      parent_id: parentB.userId,
      consent_version: "placeholder-0.1",
    });

    // Child A is in Grade 3 at school, working at Grade 2 in Mathematics and Grade 3 in English
    const { data: childA, error: childAErr } = await parentA.client
      .from("children")
      .insert({
        parent_id: parentA.userId,
        first_name: "Tunde",
        avatar: "avatar_owl",
        grade_level: "grade_3",
        daily_time_limit_minutes: 25,
      })
      .select()
      .single();
    expect(childAErr).toBeNull();

    const { data: childB, error: childBErr } = await parentB.client
      .from("children")
      .insert({
        parent_id: parentB.userId,
        first_name: "Amina",
        avatar: "avatar_rabbit",
        grade_level: "grade_2",
        daily_time_limit_minutes: 20,
      })
      .select()
      .single();
    expect(childBErr).toBeNull();

    // Parent A sets working levels per subject
    const { data: insertedLevelsA, error: insertLevelsErr } = await parentA.client
      .from("child_subject_levels")
      .insert([
        {
          child_id: childA!.id,
          subject_code: "mathematics",
          working_level: "grade_2",
          source: "parent",
        },
        {
          child_id: childA!.id,
          subject_code: "english",
          working_level: "grade_3",
          source: "assessment",
        },
      ])
      .select();
    expect(insertLevelsErr).toBeNull();
    expect(insertedLevelsA).toHaveLength(2);

    // Parent B sets a working level for Child B
    const { data: insertedLevelB, error: insertLevelBErr } = await parentB.client
      .from("child_subject_levels")
      .insert({
        child_id: childB!.id,
        subject_code: "mathematics",
        working_level: "grade_2",
        source: "parent",
      })
      .select()
      .single();
    expect(insertLevelBErr).toBeNull();

    // Parent A reads their own child's working levels (distinct from school grade_level = grade_3)
    const { data: readA } = await parentA.client
      .from("child_subject_levels")
      .select("*")
      .eq("child_id", childA!.id);
    expect(readA).toHaveLength(2);
    expect(readA?.find((r) => r.subject_code === "mathematics")?.working_level).toBe("grade_2");
    expect(readA?.find((r) => r.subject_code === "english")?.source).toBe("assessment");

    // Parent B CANNOT read Parent A's child_subject_levels
    const { data: readBAll } = await parentB.client.from("child_subject_levels").select("*");
    expect(readBAll).toHaveLength(1);
    expect(readBAll![0].child_id).toBe(childB!.id);

    const { data: readBTargetA } = await parentB.client
      .from("child_subject_levels")
      .select("*")
      .eq("child_id", childA!.id);
    expect(readBTargetA).toHaveLength(0);

    // Parent B CANNOT insert child_subject_levels for Parent A's child
    const { error: crossInsertErr } = await parentB.client
      .from("child_subject_levels")
      .insert({
        child_id: childA!.id,
        subject_code: "mathematics",
        working_level: "grade_1",
        source: "parent",
      });
    expect(crossInsertErr).not.toBeNull();

    // Parent B CANNOT update Parent A's child_subject_levels
    const mathRowA = insertedLevelsA!.find((r) => r.subject_code === "mathematics")!;
    const { data: crossUpdateData } = await parentB.client
      .from("child_subject_levels")
      .update({ working_level: "grade_1", source: "assessment" })
      .eq("id", mathRowA.id)
      .select();
    expect(crossUpdateData).toHaveLength(0);

    // Parent B CANNOT reassign their own row's child_id to Parent A's child
    const { error: reassignErr } = await parentB.client
      .from("child_subject_levels")
      .update({ child_id: childA!.id })
      .eq("id", insertedLevelB!.id);
    expect(reassignErr).not.toBeNull();

    // Parent B CANNOT delete Parent A's child_subject_levels
    const { data: crossDeleteData } = await parentB.client
      .from("child_subject_levels")
      .delete()
      .eq("id", mathRowA.id)
      .select();
    expect(crossDeleteData).toHaveLength(0);

    // Confirm Parent A's mathematics working level is still intact
    const { data: verifyA } = await parentA.client
      .from("child_subject_levels")
      .select("*")
      .eq("id", mathRowA.id)
      .single();
    expect(verifyA?.working_level).toBe("grade_2");
    expect(verifyA?.source).toBe("parent");
  });

  it("blocks non-admins from writing curriculum tables and hides draft questions and unapproved lesson_resources", async () => {
    const runId = `${Date.now()}_curriculum`;
    const parentUser = await createTestUserClient(
      config,
      serviceClient,
      `non_admin_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );
    const adminUser = await createTestUserClient(
      config,
      serviceClient,
      `admin_${runId}@test.local`,
      "admin",
      cleanupUserIds
    );

    // Admin creates a temporary lesson with a draft question and an unapproved lesson_resource
    const { data: tempLesson, error: tempLessonErr } = await adminUser.client
      .from("lessons")
      .insert({
          publication_state: "legacy",
        topic_id: "d0000000-0000-0000-0000-000000000001",
        title: "Admin Temporary Lesson",
        short_explanation: "Created by admin in RLS test",
        is_sample: true,
      })
      .select()
      .single();
    expect(tempLessonErr).toBeNull();

    try {
      const { data: draftQuestion, error: draftQErr } = await adminUser.client
        .from("questions")
        .insert({
          lesson_id: tempLesson!.id,
          type: "true_false",
          prompt: "Draft question should be hidden from non-admins",
          options: ["True", "False"],
          correct_answer: "True",
          explanation: "Draft explanation",
          status: "draft",
        })
        .select()
        .single();
      expect(draftQErr).toBeNull();

      const { data: unapprovedResource, error: unapprovedResErr } = await adminUser.client
        .from("lesson_resources")
        .insert({
          lesson_id: tempLesson!.id,
          primary_youtube_id: "dQw4w9WgXcQ",
          duration_seconds: 120,
          status: "pending_review",
        })
        .select()
        .single();
      expect(unapprovedResErr).toBeNull();

      // Admin CAN see draft question and unapproved lesson_resource
      const { data: adminSeenQ } = await adminUser.client
        .from("questions")
        .select("id, status")
        .eq("id", draftQuestion!.id);
      expect(adminSeenQ).toHaveLength(1);

      const { data: adminSeenRes } = await adminUser.client
        .from("lesson_resources")
        .select("id, status")
        .eq("id", unapprovedResource!.id);
      expect(adminSeenRes).toHaveLength(1);

      // Non-admin / child CANNOT see draft questions or unapproved lesson_resources
      const { data: parentSeenDraftQ } = await parentUser.client
        .from("questions")
        .select("id")
        .eq("id", draftQuestion!.id);
      expect(parentSeenDraftQ).toHaveLength(0);

      const { data: parentSeenPendingRes } = await parentUser.client
        .from("lesson_resources")
        .select("id")
        .eq("id", unapprovedResource!.id);
      expect(parentSeenPendingRes).toHaveLength(0);

      // Non-admin cannot read question keys; approved questions are retrieved by the server.
      const { data: approvedQuestions, error: readQErr } = await parentUser.client
        .from("questions")
        .select("id, status");
      expect(readQErr).toBeNull();
      expect(approvedQuestions).toHaveLength(0);
      const { data: serverQuestions, error: serverQuestionError } = await serviceClient
        .from("questions").select("id, status").eq("status", "approved");
      expect(serverQuestionError).toBeNull();
      expect((serverQuestions ?? []).length).toBeGreaterThanOrEqual(6);
      expect(serverQuestions?.every((q) => q.status === "approved")).toBe(true);

      const { error: readPrereqErr } = await parentUser.client
        .from("objective_prerequisites")
        .select("*")
        .limit(5);
      expect(readPrereqErr).toBeNull();

      // Non-admin CANNOT insert into any curriculum table
      const { error: levelInsertErr } = await parentUser.client.from("levels").insert({
        code: "grade_1",
        name: "Fake Grade",
        target_age_range: "5-6",
      });
      expect(levelInsertErr).not.toBeNull();

      const { error: subjectInsertErr } = await parentUser.client.from("subjects").insert({
        level_id: "11111111-1111-1111-1111-111111111111",
        code: "english",
        name: "Unauthorized Subject",
      });
      expect(subjectInsertErr).not.toBeNull();

      const { error: strandInsertErr } = await parentUser.client.from("strands").insert({
        subject_id: "10000000-0000-0000-0000-000000000001",
        title: "Unauthorized Strand",
      });
      expect(strandInsertErr).not.toBeNull();

      const { error: topicInsertErr } = await parentUser.client.from("topics").insert({
        strand_id: "a0000000-0000-0000-0000-000000000001",
        title: "Unauthorized Topic",
      });
      expect(topicInsertErr).not.toBeNull();

      const { error: lessonInsertErr } = await parentUser.client.from("lessons").insert({
          publication_state: "legacy",
        topic_id: "d0000000-0000-0000-0000-000000000001",
        title: "Unauthorized Lesson",
        short_explanation: "This should be blocked",
      });
      expect(lessonInsertErr).not.toBeNull();

      const { error: objInsertErr } = await parentUser.client.from("objectives").insert({
        lesson_id: "00000001-0000-0000-0000-000000000001",
        description: "Unauthorized Objective",
      });
      expect(objInsertErr).not.toBeNull();

      const { error: prereqInsertErr } = await parentUser.client
        .from("objective_prerequisites")
        .insert({
          objective_id: "e0000003-0000-0000-0000-000000000001",
          prerequisite_objective_id: "e0000001-0000-0000-0000-000000000001",
        });
      expect(prereqInsertErr).not.toBeNull();

      const { error: resourceInsertErr } = await parentUser.client
        .from("lesson_resources")
        .insert({
          lesson_id: "00000001-0000-0000-0000-000000000001",
          primary_youtube_id: "dQw4w9WgXcQ",
          duration_seconds: 120,
          status: "approved",
        });
      expect(resourceInsertErr).not.toBeNull();

      const { error: questionInsertErr } = await parentUser.client
        .from("questions")
        .insert({
          lesson_id: "00000001-0000-0000-0000-000000000001",
          type: "true_false",
          prompt: "Unauthorized question",
          options: ["True", "False"],
          correct_answer: "True",
          explanation: "Blocked",
          status: "approved",
        });
      expect(questionInsertErr).not.toBeNull();

      // Non-admin CANNOT update or delete existing curriculum rows
      const { data: lessonUpdateData } = await parentUser.client
        .from("lessons")
        .update({ title: "Hacked Lesson" })
        .eq("id", "00000001-0000-0000-0000-000000000001")
        .select();
      expect(lessonUpdateData).toHaveLength(0);

      const { data: prereqDeleteData } = await parentUser.client
        .from("objective_prerequisites")
        .delete()
        .eq("objective_id", "e0000002-0000-0000-0000-000000000001")
        .select();
      expect(prereqDeleteData).toHaveLength(0);
    } finally {
      await adminUser.client.from("lessons").delete().eq("id", tempLesson!.id);
    }
  });

  it("enforces parent isolation on attempts and append-only learning_events", async () => {
    const runId = `${Date.now()}_attempts_events`;
    const parentA = await createTestUserClient(
      config,
      serviceClient,
      `parent_a_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );
    const parentB = await createTestUserClient(
      config,
      serviceClient,
      `parent_b_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );

    await serviceClient.from("consents").insert({
      parent_id: parentA.userId,
      consent_version: "placeholder-0.1",
    });

    const { data: childA } = await parentA.client
      .from("children")
      .insert({
        parent_id: parentA.userId,
        first_name: "Kofi",
        avatar: "avatar_fox",
        grade_level: "grade_1",
        daily_time_limit_minutes: 20,
      })
      .select()
      .single();

    const sampleLessonId = "00000001-0000-0000-0000-000000000001";
    const sampleQuestionId = "f0000001-0000-0000-0000-000000000001";

    // Direct client writes to learning_events and attempts are blocked; only the server writes them.
    const { error: directTransitionErr } = await parentA.client
      .from("learning_events")
      .insert({
        child_id: childA!.id,
        lesson_id: sampleLessonId,
        event_type: "step_transition",
        payload: { fromStep: "not_started", toStep: "watching" },
      });
    expect(directTransitionErr).not.toBeNull();

    const { data: eventRow, error: evErr } = await serviceClient
      .from("learning_events")
      .insert({
        child_id: childA!.id,
        lesson_id: sampleLessonId,
        event_type: "step_transition",
        payload: { fromStep: "not_started", toStep: "watching" },
      })
      .select()
      .single();
    expect(evErr).toBeNull();

    const { error: forgedAttempt } = await parentA.client.from("attempts").insert({ child_id: childA!.id, lesson_id: sampleLessonId, question_id: sampleQuestionId, given_answer: "3", is_correct: true });
    expect(forgedAttempt).not.toBeNull();
    const { error: forgedEvent } = await parentA.client.from("learning_events").insert({ child_id: childA!.id, lesson_id: sampleLessonId, event_type: "practice_attempt", payload: { isCorrect: true } });
    expect(forgedEvent).not.toBeNull();
    const { data: hiddenQuestions } = await parentA.client.from("questions").select("correct_answer").eq("id", sampleQuestionId);
    expect(hiddenQuestions).toHaveLength(0);
    const { data: attemptRow, error: attErr } = await serviceClient
      .from("attempts")
      .insert({
        child_id: childA!.id,
        lesson_id: sampleLessonId,
        question_id: sampleQuestionId,
        given_answer: "3",
        is_correct: true,
      })
      .select()
      .single();
    expect(attErr).toBeNull();
    expect(attemptRow?.is_correct).toBe(true);

    // learning_events and attempts are immutable: Parent A cannot update or delete them
    // (UPDATE/DELETE privileges are revoked from authenticated on learning_events)
    const { data: updateEvData, error: updateEvErr } = await parentA.client
      .from("learning_events")
      .update({ event_type: "tampered" })
      .eq("id", eventRow!.id)
      .select();
    expect(updateEvErr).not.toBeNull();
    expect(updateEvData ?? []).toHaveLength(0);

    const { data: deleteEvData, error: deleteEvErr } = await parentA.client
      .from("learning_events")
      .delete()
      .eq("id", eventRow!.id)
      .select();
    expect(deleteEvErr).not.toBeNull();
    expect(deleteEvData ?? []).toHaveLength(0);

    const { data: updateAttData } = await parentA.client
      .from("attempts")
      .update({ is_correct: false })
      .eq("id", attemptRow!.id)
      .select();
    expect(updateAttData).toHaveLength(0);

    // Parent B cannot read or insert Parent A's learning_events or attempts
    const { data: parentBEvents } = await parentB.client
      .from("learning_events")
      .select("*")
      .eq("child_id", childA!.id);
    expect(parentBEvents).toHaveLength(0);

    const { data: parentBAttempts } = await parentB.client
      .from("attempts")
      .select("*")
      .eq("child_id", childA!.id);
    expect(parentBAttempts).toHaveLength(0);

    const { error: crossEventErr } = await parentB.client.from("learning_events").insert({
      child_id: childA!.id,
      lesson_id: sampleLessonId,
      event_type: "step_transition",
      payload: { fromStep: "watching", toStep: "explained" },
    });
    expect(crossEventErr).not.toBeNull();

    const { error: crossAttemptErr } = await parentB.client.from("attempts").insert({
      child_id: childA!.id,
      lesson_id: sampleLessonId,
      question_id: sampleQuestionId,
      given_answer: "3",
      is_correct: true,
    });
    expect(crossAttemptErr).not.toBeNull();
  });

  it("prevents non-admins from escalating their role to admin in parents", async () => {
    const runId = `${Date.now()}_escalation`;
    const parentUser = await createTestUserClient(
      config,
      serviceClient,
      `escalator_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );

    // Parent cannot update their own role to admin
    const { error: escalateErr } = await parentUser.client
      .from("parents")
      .update({ role: "admin" })
      .eq("id", parentUser.userId);
    expect(escalateErr).not.toBeNull();

    // Confirm role is still 'parent'
    const { data: selfRow } = await parentUser.client
      .from("parents")
      .select("role")
      .eq("id", parentUser.userId)
      .single();
    expect(selfRow?.role).toBe("parent");

    // Brand new authenticated user without a parents row cannot self-insert as admin
    const password = "TestPassword123!";
    const freshEmail = `fresh_${runId}@test.local`;
    const { data: freshAuth } = await serviceClient.auth.admin.createUser({
      email: freshEmail,
      password,
      email_confirm: true,
    });
    cleanupUserIds.push(freshAuth.user!.id);

    // Remove trigger-created parents row so freshClient tests INSERT RLS directly
    await serviceClient.from("parents").delete().eq("id", freshAuth.user!.id);

    const freshClient = createClient<Database>(config.url, config.anonKey, {
      auth: { persistSession: false },
    });
    await freshClient.auth.signInWithPassword({ email: freshEmail, password });

    const { error: selfAdminInsertErr } = await freshClient.from("parents").insert({
      id: freshAuth.user!.id,
      email: freshEmail,
      role: "admin",
    });
    expect(selfAdminInsertErr).not.toBeNull();
  });

  it("enforces child profile data minimisation constraints at the DB level", async () => {
    const runId = `${Date.now()}_constraints`;
    const parentUser = await createTestUserClient(
      config,
      serviceClient,
      `constraints_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );

    await serviceClient.from("consents").insert({
      parent_id: parentUser.userId,
      consent_version: "placeholder-0.1",
    });

    const { error: longNameErr } = await parentUser.client.from("children").insert({
      parent_id: parentUser.userId,
      first_name: "A".repeat(31),
      avatar: "avatar_1",
      grade_level: "grade_1",
      daily_time_limit_minutes: 20,
    });
    expect(longNameErr).not.toBeNull();

    const { error: badGradeErr } = await parentUser.client.from("children").insert({
      parent_id: parentUser.userId,
      first_name: "Bola",
      avatar: "avatar_1",
      grade_level: "grade_9",
      daily_time_limit_minutes: 20,
    });
    expect(badGradeErr).not.toBeNull();

    const { error: badLimitErr } = await parentUser.client.from("children").insert({
      parent_id: parentUser.userId,
      first_name: "Bola",
      avatar: "avatar_1",
      grade_level: "grade_1",
      daily_time_limit_minutes: 200,
    });
    expect(badLimitErr).not.toBeNull();
  });

  it("enforces server-side route protection in middleware so a parent cannot open another parent's child", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = config.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = config.anonKey;

    try {
      const runId = `${Date.now()}_middleware`;
      const emailA = `mw_a_${runId}@test.local`;
      const emailB = `mw_b_${runId}@test.local`;
      const password = "TestPassword123!";

      const parentA = await createTestUserClient(
        config,
        serviceClient,
        emailA,
        "parent",
        cleanupUserIds
      );
      const parentB = await createTestUserClient(
        config,
        serviceClient,
        emailB,
        "parent",
        cleanupUserIds
      );

      await serviceClient.from("consents").insert({
        parent_id: parentA.userId,
        consent_version: "placeholder-0.1",
      });
      await serviceClient.from("consents").insert({
        parent_id: parentB.userId,
        consent_version: "placeholder-0.1",
      });

      const { data: childA } = await parentA.client
        .from("children")
        .insert({
          parent_id: parentA.userId,
          first_name: "Simi",
          avatar: "avatar_owl",
          grade_level: "grade_1",
          daily_time_limit_minutes: 20,
        })
        .select("id")
        .single();

      const { data: childB } = await parentB.client
        .from("children")
        .insert({
          parent_id: parentB.userId,
          first_name: "Zain",
          avatar: "avatar_lion",
          grade_level: "grade_2",
          daily_time_limit_minutes: 25,
        })
        .select("id")
        .single();

      // 1. Unauthenticated requests to /family and /child/home redirect to /auth/login
      const unauthFamilyRes = await middleware(new NextRequest("http://127.0.0.1:3000/family"));
      expect(unauthFamilyRes.status).toBe(307);
      expect(unauthFamilyRes.headers.get("location")).toContain("/auth/login");

      const unauthChildRes = await middleware(new NextRequest("http://127.0.0.1:3000/child/home"));
      expect(unauthChildRes.status).toBe(307);
      expect(unauthChildRes.headers.get("location")).toContain("/auth/login");

      // 2. Sign in Parent B via @supabase/ssr to obtain real server auth cookies
      const cookieJar = new Map<string, string>();
      const ssrClientB = createServerClient<Database>(config.url, config.anonKey, {
        cookies: {
          getAll() {
            return Array.from(cookieJar.entries()).map(([name, value]) => ({ name, value }));
          },
          setAll(cookiesToSet: Array<{ name: string; value: string }>) {
            for (const { name, value } of cookiesToSet) {
              if (value) {
                cookieJar.set(name, value);
              } else {
                cookieJar.delete(name);
              }
            }
          },
        },
      });
      const { error: ssrLoginErr } = await ssrClientB.auth.signInWithPassword({
        email: emailB,
        password,
      });
      expect(ssrLoginErr).toBeNull();

      const formatCookies = (extra: Record<string, string>) => {
        const merged = new Map(cookieJar);
        for (const [k, v] of Object.entries(extra)) merged.set(k, v);
        return Array.from(merged.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join("; ");
      };

      // 3. Parent B trying to open Parent A's child at /child/home MUST be redirected to /family
      const crossChildReq = new NextRequest("http://127.0.0.1:3000/child/home", {
        headers: {
          cookie: formatCookies({ [ACTIVE_CHILD_COOKIE]: childA!.id }),
        },
      });
      const crossChildRes = await middleware(crossChildReq);
      expect(crossChildRes.status).toBe(307);
      expect(new URL(crossChildRes.headers.get("location")!).pathname).toBe("/family");

      // 4. Parent B opening their own child at /child/home passes server-side protection
      const ownChildReq = new NextRequest("http://127.0.0.1:3000/child/home", {
        headers: {
          cookie: formatCookies({ [ACTIVE_CHILD_COOKIE]: childB!.id }),
        },
      });
      const ownChildRes = await middleware(ownChildReq);
      expect(ownChildRes.status).toBe(200);
      expect(ownChildRes.headers.get("location")).toBeNull();
    } finally {
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
    }
  });

  it("serves lessons by working level, filters out unapproved questions, and completes a full seeded lesson with events", async () => {
    const runId = `${Date.now()}_lesson_loop`;
    const parentUser = await createTestUserClient(
      config,
      serviceClient,
      `loop_parent_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );
    const adminUser = await createTestUserClient(
      config,
      serviceClient,
      `loop_admin_${runId}@test.local`,
      "admin",
      cleanupUserIds
    );

    await serviceClient.from("consents").insert({
      parent_id: parentUser.userId,
      consent_version: "placeholder-0.1",
    });

    // Child is Grade 3 at school, working at Grade 1 in Mathematics and Grade 2 in English
    const { data: child } = await parentUser.client
      .from("children")
      .insert({
        parent_id: parentUser.userId,
        first_name: "Lola",
        avatar: "avatar_turtle",
        grade_level: "grade_3",
        daily_time_limit_minutes: 20,
      })
      .select("id")
      .single();

    await parentUser.client.from("child_subject_levels").insert([
      {
        child_id: child!.id,
        subject_code: "mathematics",
        working_level: "grade_1",
        source: "parent",
      },
      {
        child_id: child!.id,
        subject_code: "english",
        working_level: "grade_2",
        source: "parent",
      },
    ]);

    // 1. Lessons offered come from working level (grade_1 math, grade_2 english), NOT school grade (grade_3)
    const mathCatalog = await fetchLessonsForChildSubject({
      supabase: parentUser.client,
      childId: child!.id,
      subjectCode: "mathematics",
      schoolGrade: "grade_3",
    });
    expect(mathCatalog.workingLevel).toBe("grade_1");
    expect(mathCatalog.topics.flatMap((t) => t.lessons).map((l) => l.id)).toContain(
      "00000001-0000-0000-0000-000000000001"
    );

    const engCatalog = await fetchLessonsForChildSubject({
      supabase: parentUser.client,
      childId: child!.id,
      subjectCode: "english",
      schoolGrade: "grade_3",
    });
    expect(engCatalog.workingLevel).toBe("grade_2");
    expect(engCatalog.topics.flatMap((t) => t.lessons).map((l) => l.id)).toContain(
      "00000001-0000-0000-0000-000000000007"
    );

    // 2. Insert a temporary draft question on Lesson 1 and verify fetchLessonBundle hides it
    const { data: tempDraftQ } = await adminUser.client
      .from("questions")
      .insert({
        lesson_id: "00000001-0000-0000-0000-000000000001",
        type: "true_false",
        prompt: "Hidden draft question",
        options: ["True", "False"],
        correct_answer: "True",
        explanation: "Should not appear",
        is_assignment: false,
        status: "draft",
        order_index: 99,
      })
      .select("id")
      .single();

    try {
      const bundle = await fetchLessonBundle(serviceClient,
        "00000001-0000-0000-0000-000000000001"
      );
      expect(bundle).not.toBeNull();
      expect(bundle!.primaryYoutubeId).toBeNull();
      expect(bundle!.fallbackYoutubeId).toBeNull();
      expect(bundle!.practiceQuestions.some((q) => q.id === tempDraftQ!.id)).toBe(false);
      expect(bundle!.practiceQuestions.every((q) => q.status === "approved")).toBe(true);
      expect(bundle!.assignmentQuestions.every((q) => q.status === "approved")).toBe(true);

      // 3. Complete Lesson 1 end-to-end and verify events + attempts are written
      let step: LessonStep = "not_started";
      while (true) {
        const next = getNextStep(step);
        if (!next) break;
        const { nextStep } = await performLessonTransition({
          supabase: serviceClient,
          activeChildId: child!.id,
          targetChildId: child!.id,
          lessonId: bundle!.id,
          fromStep: step,
          toStep: next,
          assignmentScore: bundle!.assignmentQuestions.length,
          assignmentTotal: bundle!.assignmentQuestions.length,
        });
        step = nextStep;
      }

      for (const q of bundle!.practiceQuestions) {
        await recordQuestionAttempt({
          supabase: serviceClient,
          activeChildId: child!.id,
          targetChildId: child!.id,
          lessonId: bundle!.id,
          questionId: q.id,
          givenAnswer: q.correctAnswer,
          isCorrect: true,
          isAssignment: false,
        });
      }

      for (const q of bundle!.assignmentQuestions) {
        await recordQuestionAttempt({
          supabase: serviceClient,
          activeChildId: child!.id,
          targetChildId: child!.id,
          lessonId: bundle!.id,
          questionId: q.id,
          givenAnswer: q.correctAnswer,
          isCorrect: true,
          isAssignment: true,
        });
      }

      const { data: recordedEvents } = await parentUser.client
        .from("learning_events")
        .select("event_type")
        .eq("child_id", child!.id)
        .eq("lesson_id", bundle!.id);

      const { data: recordedAttempts } = await parentUser.client
        .from("attempts")
        .select("id")
        .eq("child_id", child!.id)
        .eq("lesson_id", bundle!.id);

      expect(recordedEvents?.filter((e) => e.event_type === "step_transition")).toHaveLength(5);
      expect(recordedEvents?.filter((e) => e.event_type === "lesson_completed")).toHaveLength(1);
      expect(recordedAttempts).toHaveLength(
        bundle!.practiceQuestions.length + bundle!.assignmentQuestions.length
      );
    } finally {
      if (tempDraftQ?.id) {
        await adminUser.client.from("questions").delete().eq("id", tempDraftQ.id);
      }
    }
  });

  it("enforces admin-only RLS on content tables and runs discovery, approval, child playback, and stale re-validation", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = config.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = config.anonKey;

    const runId = `${Date.now()}_content_pipeline`;
    const parentEmail = `content_non_admin_${runId}@test.local`;
    const adminEmail = `content_admin_${runId}@test.local`;
    const password = "TestPassword123!";

    const nonAdmin = await createTestUserClient(
      config,
      serviceClient,
      parentEmail,
      "parent",
      cleanupUserIds
    );
    const admin = await createTestUserClient(
      config,
      serviceClient,
      adminEmail,
      "admin",
      cleanupUserIds
    );

    // Create a temporary lesson with NO approved video so discovery picks it up
    const { data: tempLesson, error: tempLessonErr } = await admin.client
      .from("lessons")
      .insert({
          publication_state: "legacy",
        topic_id: "d0000000-0000-0000-0000-000000000001",
        title: "Counting 11 to 20 (Pipeline Test)",
        short_explanation: "Counting past ten!",
        order_index: 99,
        is_sample: true,
      })
      .select("id")
      .single();
    expect(tempLessonErr).toBeNull();

    const testDate = "2099-01-01";
    let videoHealthy = true;

    const mockYoutube: YouTubeClient = {
      async searchVideos() {
        return {
          videoIds: ["vidVal00001", "vidVal00002", "vidBadShort"],
          unitsUsed: 100,
        };
      },
      async getVideoDetails(ids) {
        return {
          unitsUsed: 1,
          items: ids
            .map((id) => {
              if (id === "vidBadShort") {
                return {
                  youtubeId: id,
                  channelId: "UC0000000000000000000001",
                  channelTitle: "Short Channel",
                  title: "Too Short Clip",
                  durationSeconds: 30,
                  madeForKids: true,
                  hasCaptions: true,
                  embeddable: true,
                  privacyStatus: "public",
                };
              }
              return {
                youtubeId: id,
                channelId: "UC0000000000000000000002",
                channelTitle: "Trusted Math Channel",
                title: `Approved Video ${id}`,
                durationSeconds: 180,
                madeForKids: videoHealthy,
                hasCaptions: true,
                embeddable: videoHealthy,
                privacyStatus: videoHealthy ? "public" : "private",
              };
            })
            .filter(Boolean),
        };
      },
    };

    try {
      // 1. Run discovery job as admin -> populates in_review and rejected candidates
      const discovery = await runDiscoveryJob({
        supabase: admin.client,
        youtubeClient: mockYoutube,
        lessonIds: [tempLesson!.id],
        dateStr: testDate,
      });
      expect(discovery.lessonsChecked).toBe(1);
      expect(discovery.candidatesSaved).toBe(3);
      expect(discovery.approvedReadyCount).toBe(2);
      expect(discovery.rejectedCount).toBe(1);
      expect(discovery.unitsSpent).toBe(101);

      // 2. Non-admin CANNOT read or write video_candidates, trusted_channels, api_usage, or youtube_search_cache
      const { data: nonAdminCandidates } = await nonAdmin.client
        .from("video_candidates")
        .select("*");
      expect(nonAdminCandidates).toHaveLength(0);

      const { error: nonAdminInsertCandErr } = await nonAdmin.client
        .from("video_candidates")
        .insert({
          youtube_id: "hack0000001",
          lesson_id: tempLesson!.id,
          channel_id: "UC0000000000000000000099",
          channel_title: "Hack",
          title: "Hack",
          duration_seconds: 120,
          made_for_kids: true,
          has_captions: true,
          embeddable: true,
          status: "approved",
          source: "manual",
        });
      expect(nonAdminInsertCandErr).not.toBeNull();

      const { error: nonAdminChannelErr } = await nonAdmin.client
        .from("trusted_channels")
        .insert({
          channel_id: "UC0000000000000000000099",
          channel_title: "Unauthorized Channel",
        });
      expect(nonAdminChannelErr).not.toBeNull();

      const { data: nonAdminUsage } = await nonAdmin.client.from("api_usage").select("*");
      expect(nonAdminUsage).toHaveLength(0);

      // 3. Middleware blocks non-admins from /admin/content and /api/admin/content/queue
      const cookieJar = new Map<string, string>();
      const ssrNonAdmin = createServerClient<Database>(config.url, config.anonKey, {
        cookies: {
          getAll() {
            return Array.from(cookieJar.entries()).map(([name, value]) => ({ name, value }));
          },
          setAll(cookiesToSet: Array<{ name: string; value: string }>) {
            for (const { name, value } of cookiesToSet) {
              if (value) cookieJar.set(name, value);
              else cookieJar.delete(name);
            }
          },
        },
      });
      await ssrNonAdmin.auth.signInWithPassword({ email: parentEmail, password });
      const nonAdminCookieHeader = Array.from(cookieJar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");

      const adminPageRes = await middleware(
        new NextRequest("http://127.0.0.1:3000/admin/content", {
          headers: { cookie: nonAdminCookieHeader },
        })
      );
      expect(adminPageRes.status).toBe(307);
      expect(new URL(adminPageRes.headers.get("location")!).pathname).toBe("/family");

      const adminApiRes = await middleware(
        new NextRequest("http://127.0.0.1:3000/api/admin/content/queue", {
          headers: { cookie: nonAdminCookieHeader },
        })
      );
      expect(adminApiRes.status).toBe(403);

      // 4. Admin adds a manual candidate (bad link rejected) & approves primary + backup
      await expect(
        addManualCandidate({
          supabase: admin.client,
          lessonId: tempLesson!.id,
          youtubeInput: "https://notyoutube.example/watch?v=123",
          youtubeClient: mockYoutube,
          dateStr: testDate,
        })
      ).rejects.toThrow();

      const { data: cands } = await admin.client
        .from("video_candidates")
        .select("id, youtube_id, status")
        .eq("lesson_id", tempLesson!.id);

      const cand1 = cands!.find((c) => c.youtube_id === "vidVal00001")!;
      const cand2 = cands!.find((c) => c.youtube_id === "vidVal00002")!;
      await approveCandidate({ supabase: admin.client, candidateId: cand1.id });
      // Even if a second candidate has rank=1 pre-set, approving re-ranks it to rank=2 (never duplicates)
      await admin.client.from("video_candidates").update({ rank: 1 }).eq("id", cand2.id);
      await approveCandidate({ supabase: admin.client, candidateId: cand2.id });

      const { data: approvedCands } = await admin.client
        .from("video_candidates")
        .select("id, rank")
        .eq("lesson_id", tempLesson!.id)
        .eq("status", "approved")
        .order("rank", { ascending: true });
      expect(approvedCands?.map((c) => c.rank)).toEqual([1, 2]);

      // DB constraint lesson_resources_lesson_rank_unique rejects direct duplicate (lesson_id, rank) insert
      const { error: dupRankErr } = await admin.client.from("lesson_resources").insert({
        lesson_id: tempLesson!.id,
        primary_youtube_id: "dupRank0001",
        duration_seconds: 120,
        status: "approved",
        rank: 1,
      });
      expect(dupRankErr).not.toBeNull();

      // Child lesson bundle now reads the newly approved primary and backup videos
      const bundle = await fetchLessonBundle(serviceClient, tempLesson!.id);
      expect(bundle?.primaryYoutubeId).toBe("vidVal00001");
      expect(bundle?.fallbackYoutubeId).toBe("vidVal00002");

      // Reordering swaps primary and backup without violating UNIQUE(lesson_id, rank)
      await reorderLessonCandidates({
        supabase: admin.client,
        lessonId: tempLesson!.id,
        orderedCandidateIds: [cand2.id, cand1.id],
      });
      const swappedBundle = await fetchLessonBundle(serviceClient, tempLesson!.id);
      expect(swappedBundle?.primaryYoutubeId).toBe("vidVal00002");
      expect(swappedBundle?.fallbackYoutubeId).toBe("vidVal00001");

      // The denormalized fallback pointer still exists, but revoked candidates
      // and stale resources must not be served, even if only one row changed.
      expect((await admin.client.from("video_candidates").update({status:"rejected"}).eq("id",cand1.id)).error).toBeNull();
      const revokedBackup = await fetchLessonBundle(serviceClient, tempLesson!.id);
      expect(revokedBackup?.primaryYoutubeId).toBe("vidVal00002");
      expect(revokedBackup?.fallbackYoutubeId).toBeNull();
      expect((await admin.client.from("video_candidates").update({status:"approved"}).eq("id",cand1.id)).error).toBeNull();

      expect((await admin.client.from("lesson_resources").update({status:"stale"}).eq("lesson_id",tempLesson!.id).eq("rank",1)).error).toBeNull();
      const safeBackup = await fetchLessonBundle(serviceClient, tempLesson!.id);
      expect(safeBackup?.primaryYoutubeId).toBeNull();
      expect(safeBackup?.fallbackYoutubeId).toBe("vidVal00001");
      expect((await admin.client.from("lesson_resources").update({status:"approved"}).eq("lesson_id",tempLesson!.id).eq("rank",1)).error).toBeNull();

      // 5. Re-validation marks removed/private/non-embeddable videos as stale
      videoHealthy = false;
      const reval = await runRevalidationJob({
        supabase: admin.client,
        youtubeClient: mockYoutube,
        dateStr: testDate,
        lessonIds: [tempLesson!.id],
      });
      expect(reval.markedStaleCount).toBe(2);

      const { data: staleRows } = await admin.client
        .from("video_candidates")
        .select("status")
        .in("id", [cand1.id, cand2.id]);
      expect(staleRows?.every((r) => r.status === "stale")).toBe(true);

      // Child player no longer receives stale videos
      const staleBundle = await fetchLessonBundle(serviceClient, tempLesson!.id);
      expect(staleBundle?.primaryYoutubeId).toBeNull();
      expect(staleBundle?.fallbackYoutubeId).toBeNull();
    } finally {
      await serviceClient.from("api_usage").delete().eq("date", testDate);
      await serviceClient
        .from("youtube_search_cache")
        .delete()
        .eq("query_key", "grade 1 mathematics counting 11 to 20 (pipeline test) for kids");
      await admin.client.from("lessons").delete().eq("id", tempLesson!.id);

      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
    }
  });

  it("enforces Milestone 4A question approval, mastery/proposals without auto-change, idempotent/RLS rewards, and daily time limit", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = config.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = config.anonKey;

    const runId = `${Date.now()}_m4a`;
    const password = "TestPassword123!";
    const parentAEmail = `m4a_parent_a_${runId}@test.local`;

    const admin = await createTestUserClient(
      config,
      serviceClient,
      `m4a_admin_${runId}@test.local`,
      "admin",
      cleanupUserIds
    );
    const parentA = await createTestUserClient(
      config,
      serviceClient,
      parentAEmail,
      "parent",
      cleanupUserIds
    );
    const parentB = await createTestUserClient(
      config,
      serviceClient,
      `m4a_parent_b_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );

    const { data: tempLesson, error: lessonErr } = await admin.client
      .from("lessons")
      .insert({
          publication_state: "legacy",
        topic_id: "d0000000-0000-0000-0000-000000000001",
        title: "Milestone 4A Test Lesson",
        short_explanation: "Practice counting and matching.",
        is_sample: false,
      })
      .select()
      .single();
    expect(lessonErr).toBeNull();

    const { data: tempObj, error: objErr } = await admin.client
      .from("objectives")
      .insert({
        lesson_id: tempLesson!.id,
        description: "Match numbers to words",
        order_index: 1,
      })
      .select()
      .single();
    expect(objErr).toBeNull();

    try {
      // 1. Batch generate drafts -> all land as draft; non-admin sees 0
      const genRes = await batchGenerateDraftQuestions({
        supabase: admin.client,
        lessonIds: [tempLesson!.id],
        questionsPerObjective: 2,
      });
      expect(genRes.questionsInserted).toBe(2);
      expect(genRes.generationStatus).toBe("unscored");

      const { data: adminDrafts } = await admin.client
        .from("questions")
        .select("*")
        .eq("lesson_id", tempLesson!.id);
      const draftRows = (adminDrafts ?? []) as Array<{
        id: string;
        type: string;
        status: string;
        correct_answer: string;
      }>;
      expect(draftRows).toHaveLength(2);
      expect(draftRows.every((q) => q.status === "draft")).toBe(true);

      const { data: parentSeenBeforeApprove } = await parentA.client
        .from("questions")
        .select("id")
        .eq("lesson_id", tempLesson!.id);
      expect(parentSeenBeforeApprove).toHaveLength(0);

      // Middleware blocks non-admin on /admin/questions and /api/admin/questions
      const cookieJar = new Map<string, string>();
      const ssrParentA = createServerClient<Database>(config.url, config.anonKey, {
        cookies: {
          getAll() {
            return Array.from(cookieJar.entries()).map(([name, value]) => ({ name, value }));
          },
          setAll(cookiesToSet: Array<{ name: string; value: string }>) {
            for (const { name, value } of cookiesToSet) {
              if (value) cookieJar.set(name, value);
              else cookieJar.delete(name);
            }
          },
        },
      });
      await ssrParentA.auth.signInWithPassword({
        email: parentAEmail,
        password,
      });
      const parentACookieHeader = Array.from(cookieJar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");

      const adminQuestionsPageRes = await middleware(
        new NextRequest("http://127.0.0.1:3000/admin/questions", {
          headers: { cookie: parentACookieHeader },
        })
      );
      expect(adminQuestionsPageRes.status).toBe(307);

      const adminQuestionsApiRes = await middleware(
        new NextRequest("http://127.0.0.1:3000/api/admin/questions", {
          headers: { cookie: parentACookieHeader },
        })
      );
      expect(adminQuestionsApiRes.status).toBe(403);

      // Admin approves one question (tap_to_match) and rejects the other -> child sees ONLY approved
      const matchQuestion = draftRows.find((q) => q.type === "tap_to_match")!;
      const otherQuestion = draftRows.find((q) => q.id !== matchQuestion.id)!;
      await admin.client
        .from("questions")
        .update({ status: "approved" })
        .eq("id", matchQuestion.id);
      await admin.client
        .from("questions")
        .update({ status: "rejected", rejection_reason: "Too vague" })
        .eq("id", otherQuestion.id);

      const childBundle = await fetchLessonBundle(serviceClient, tempLesson!.id);
      expect(childBundle?.practiceQuestions.length ?? 0).toBe(0);
      expect(childBundle?.assignmentQuestions).toHaveLength(1);
      expect(childBundle?.assignmentQuestions[0].id).toBe(matchQuestion.id);

      // 2. Setup consent + children for Parent A and Parent B
      await Promise.all([
        serviceClient.from("consents").insert({
          parent_id: parentA.userId,
          consent_version: "placeholder-0.1",
        }),
        serviceClient.from("consents").insert({
          parent_id: parentB.userId,
          consent_version: "placeholder-0.1",
        }),
      ]);

      const [{ data: childA }, { data: childB }] = await Promise.all([
        parentA.client
          .from("children")
          .insert({
            parent_id: parentA.userId,
            first_name: "Tunde",
            avatar: "avatar_lion",
            grade_level: "grade_1",
            daily_time_limit_minutes: 1,
          })
          .select()
          .single(),
        parentB.client
          .from("children")
          .insert({
            parent_id: parentB.userId,
            first_name: "Ada",
            avatar: "avatar_owl",
            grade_level: "grade_1",
            daily_time_limit_minutes: 30,
          })
          .select()
          .single(),
      ]);

      await parentA.client.from("child_subject_levels").insert({
        child_id: childA!.id,
        subject_code: "mathematics",
        working_level: "grade_1",
        source: "parent",
      });

      // 3. Recording 4 correct attempts moves mastery to 'secure' without auto-changing working level
      for (let i = 0; i < 4; i++) {
        await recordQuestionAttempt({
          supabase: serviceClient,
          activeChildId: childA!.id,
          targetChildId: childA!.id,
          lessonId: tempLesson!.id,
          questionId: matchQuestion.id,
          givenAnswer: matchQuestion.correct_answer,
          isCorrect: true,
          isAssignment: true,
        });
      }

      const { data: masteryRow } = await parentA.client
        .from("objective_mastery")
        .select("status, attempts_count, recent_correct_count")
        .eq("child_id", childA!.id)
        .eq("objective_id", tempObj!.id)
        .single();
      expect(masteryRow?.status).toBe("secure");
      expect(masteryRow?.recent_correct_count).toBe(4);

      const levelProposal = evaluateWorkingLevelProposal({
        subjectCode: "mathematics",
        currentLevel: "grade_1",
        currentLevelObjectiveIds: [tempObj!.id],
        belowLevelObjectiveIds: [],
        prerequisiteEdges: [],
        masteryByObjectiveId: new Map([[tempObj!.id, "secure"]]),
      });
      expect(levelProposal?.proposedLevel).toBe("grade_2");

      const { error: propErr } = await parentA.client.from("working_level_proposals").insert({
        child_id: childA!.id,
        subject_code: "mathematics",
        current_level: "grade_1",
        proposed_level: "grade_2",
        direction: "up",
        reason: levelProposal!.reason,
        status: "pending",
      });
      expect(propErr).toBeNull();

      // Pending proposal never mutates child_subject_levels automatically
      const { data: cslAfterProposal } = await parentA.client
        .from("child_subject_levels")
        .select("working_level, source")
        .eq("child_id", childA!.id)
        .eq("subject_code", "mathematics")
        .single();
      expect(cslAfterProposal?.working_level).toBe("grade_1");
      expect(cslAfterProposal?.source).toBe("parent");

      // 4. Rewards idempotency & cross-parent / append-only RLS
      await performLessonTransition({
        supabase: serviceClient,
        activeChildId: childA!.id,
        targetChildId: childA!.id,
        lessonId: tempLesson!.id,
        fromStep: "assignment",
        toStep: "completed",
        assignmentScore: 1,
        assignmentTotal: 1,
      });

      const firstRewards = await syncChildRewards({
        supabase: serviceClient,
        childId: childA!.id,
      });
      const secondRewards = await syncChildRewards({
        supabase: serviceClient,
        childId: childA!.id,
      });
      const readOnlyParentRewards = await fetchChildRewards({
        supabase: parentA.client,
        childId: childA!.id,
      });
      expect(firstRewards.stars).toBe(3);
      expect(firstRewards.badges.map((b) => b.code)).toContain("first_lesson");
      expect(firstRewards.badges.map((b) => b.code)).toContain("first_perfect_assignment");
      expect(secondRewards).toEqual(firstRewards);
      expect(readOnlyParentRewards).toEqual(firstRewards);

      // 11G: the sticker book reads only the active cookie's authorised learner.
      // A caller-controlled childId cannot select another learner's saved data.
      const activeRewards = await childRewardsGetRoute(new NextRequest(
        `http://127.0.0.1:3000/api/child/rewards?childId=${childB!.id}`,
        { headers: { cookie: `${parentACookieHeader}; ${ACTIVE_CHILD_COOKIE}=${childA!.id}` } }
      ));
      expect(activeRewards.status).toBe(200);
      expect(activeRewards.headers.get("cache-control")).toBe("no-store");
      const activeRewardsBody = await activeRewards.json();
      expect(activeRewardsBody.child.id).toBe(childA!.id);
      expect(activeRewardsBody.child.parent_id).toBeUndefined();
      expect(activeRewardsBody.rewards).toEqual(firstRewards);

      const otherChildRewards = await childRewardsGetRoute(new NextRequest(
        "http://127.0.0.1:3000/api/child/rewards",
        { headers: { cookie: `${parentACookieHeader}; ${ACTIVE_CHILD_COOKIE}=${childB!.id}` } }
      ));
      expect(otherChildRewards.status).toBe(403);
      expect((await otherChildRewards.json()).rewards).toBeUndefined();
      const noChildRewards = await childRewardsGetRoute(new NextRequest(
        "http://127.0.0.1:3000/api/child/rewards",
        { headers: { cookie: parentACookieHeader } }
      ));
      expect(noChildRewards.status).toBe(403);


      // Cross-parent reward write rejected by RLS
      const { error: crossParentRewardErr } = await parentA.client.from("points_ledger").insert({
        child_id: childB!.id,
        event_key: "hack-key",
        event_type: "step_completed",
        points: 999,
      });
      expect(crossParentRewardErr).not.toBeNull();

      const { error: crossParentBadgeErr } = await parentA.client.from("badges").insert({
        child_id: childB!.id,
        badge_code: "first_lesson",
        title: "Hack",
        description: "Hack",
      });
      expect(crossParentBadgeErr).not.toBeNull();

      // Revoked UPDATE/DELETE privileges block mutations on own child's points_ledger
      const { data: updatedLedger, error: updateLedgerErr } = await parentA.client
        .from("points_ledger")
        .update({ points: 9999 })
        .eq("child_id", childA!.id)
        .select();
      expect(updateLedgerErr).not.toBeNull();
      expect(updatedLedger ?? []).toHaveLength(0);

      // 5. Daily time limit blocks starting another lesson once daily_time_limit_minutes reached
      const nowMs = Date.now();
      await serviceClient.from("learning_events").insert([
        {
          child_id: childA!.id,
          lesson_id: tempLesson!.id,
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: new Date(nowMs - 90_000).toISOString(),
        },
        {
          child_id: childA!.id,
          lesson_id: tempLesson!.id,
          event_type: "step_transition",
          payload: { fromStep: "watching", toStep: "explained" },
          created_at: new Date(nowMs).toISOString(),
        },
      ]);

      await expect(
        performLessonTransition({
          supabase: serviceClient,
          activeChildId: childA!.id,
          targetChildId: childA!.id,
          lessonId: tempLesson!.id,
          fromStep: "not_started",
          toStep: "watching",
          enforceDailyTimeLimit: true,
        })
      ).rejects.toThrow(DailyTimeLimitReachedError);
    } finally {
      await admin.client.from("lessons").delete().eq("id", tempLesson!.id);

      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
    }
  });

  it("enforces Milestone 4B projections idempotency, dashboard RLS isolation, proposal accept/dismiss + 14-day cooldown, best-star replay, timezone recompute, and child delete cascade", async () => {
    const runId = `${Date.now()}_m4b`;
    const parentA = await createTestUserClient(
      config,
      serviceClient,
      `m4b_parent_a_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );
    const parentB = await createTestUserClient(
      config,
      serviceClient,
      `m4b_parent_b_${runId}@test.local`,
      "parent",
      cleanupUserIds
    );

    const { data: adminLesson } = await serviceClient
      .from("lessons")
      .insert({
          publication_state: "legacy",
        topic_id: "d0000000-0000-0000-0000-000000000001",
        title: "Milestone 4B Projection Test Lesson",
        short_explanation: "Counting sets carefully.",
        is_sample: false,
      })
      .select()
      .single();

    const { data: adminObj } = await serviceClient
      .from("objectives")
      .insert({
        lesson_id: adminLesson!.id,
        description: "Count accurately in 4B test",
        order_index: 1,
      })
      .select()
      .single();

    const { data: adminQ } = await serviceClient
      .from("questions")
      .insert({
        lesson_id: adminLesson!.id,
        objective_id: adminObj!.id,
        type: "true_false",
        prompt: "2 + 2 = 4",
        options: ["True", "False"],
        correct_answer: "True",
        explanation: "2 plus 2 makes 4!",
        is_assignment: true,
        status: "approved",
        order_index: 1,
      })
      .select()
      .single();

    try {
      await Promise.all([
        serviceClient.from("consents").insert({
          parent_id: parentA.userId,
          consent_version: "placeholder-0.1",
        }),
        serviceClient.from("consents").insert({
          parent_id: parentB.userId,
          consent_version: "placeholder-0.1",
        }),
      ]);

      const [{ data: childA1 }, { data: childA2 }, { data: childB1 }] = await Promise.all([
        parentA.client
          .from("children")
          .insert({
            parent_id: parentA.userId,
            first_name: "Kofi",
            avatar: "avatar_lion",
            grade_level: "grade_1",
            daily_time_limit_minutes: 25,
          })
          .select()
          .single(),
        parentA.client
          .from("children")
          .insert({
            parent_id: parentA.userId,
            first_name: "Zainab",
            avatar: "avatar_owl",
            grade_level: "grade_2",
            daily_time_limit_minutes: 20,
          })
          .select()
          .single(),
        parentB.client
          .from("children")
          .insert({
            parent_id: parentB.userId,
            first_name: "Chidi",
            avatar: "avatar_lion",
            grade_level: "grade_1",
            daily_time_limit_minutes: 20,
          })
          .select()
          .single(),
      ]);

      await parentA.client.from("child_subject_levels").insert([
        {
          child_id: childA1!.id,
          subject_code: "mathematics",
          working_level: "grade_1",
          source: "parent",
        },
        {
          child_id: childA2!.id,
          subject_code: "mathematics",
          working_level: "grade_2",
          source: "parent",
        },
      ]);

      // Best-star replay fix in Postgres: first completion gets 1 star, improving replay gets +2 delta = 3 stars total
      await serviceClient.from("learning_events").insert([
        {
          child_id: childA1!.id,
          lesson_id: adminLesson!.id,
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: "2026-11-26T23:20:00.000Z", // 00:20 WAT Nov 27 | 18:20 EST Nov 26
        },
        {
          child_id: childA1!.id,
          lesson_id: adminLesson!.id,
          event_type: "lesson_completed",
          payload: { assignmentScore: 1, assignmentTotal: 4 },
          created_at: "2026-11-26T23:22:00.000Z",
        },
        {
          child_id: childA1!.id,
          lesson_id: adminLesson!.id,
          event_type: "lesson_completed",
          payload: { assignmentScore: 4, assignmentTotal: 4 },
          created_at: "2026-11-26T23:25:00.000Z",
        },
      ]);

      const rewardsAfterReplay = await syncChildRewards({
        supabase: serviceClient,
        childId: childA1!.id,
      });
      expect(rewardsAfterReplay.stars).toBe(3);

      // Record attempts -> mastery & run projection twice (idempotent!)
      for (let i = 0; i < 4; i++) {
        await recordQuestionAttempt({
          supabase: serviceClient,
          activeChildId: childA1!.id,
          targetChildId: childA1!.id,
          lessonId: adminLesson!.id,
          questionId: adminQ!.id,
          givenAnswer: "True",
          isCorrect: true,
          isAssignment: true,
        });
      }

      const proj1 = await buildChildProjections({
        supabase: serviceClient,
        childId: childA1!.id,
      });
      const proj2 = await buildChildProjections({
        supabase: serviceClient,
        childId: childA1!.id,
      });
      expect(proj1.dailyRowsCount).toBe(proj2.dailyRowsCount);
      expect(proj1.objectiveRowsCount).toBe(proj2.objectiveRowsCount);

      // Verify projection day boundary shifts when parent changes timezone to America/New_York
      await parentA.client
        .from("parents")
        .update({ timezone: "America/New_York" })
        .eq("id", parentA.userId);
      await buildChildProjections({
        supabase: serviceClient,
        childId: childA1!.id,
      });
      const { data: shiftedDaily } = await parentA.client
        .from("child_daily_summary")
        .select("local_date, lessons_completed")
        .eq("child_id", childA1!.id)
        .eq("local_date", "2026-11-26")
        .single();
      expect(shiftedDaily?.lessons_completed).toBe(1);

      // Parent B CANNOT read Parent A's summaries or proposals (RLS)
      const [{ data: crossDaily }, { data: crossObj }, { data: crossProps }] = await Promise.all([
        parentB.client.from("child_daily_summary").select("*").eq("child_id", childA1!.id),
        parentB.client.from("child_objective_summary").select("*").eq("child_id", childA1!.id),
        parentB.client.from("working_level_proposals").select("*").eq("child_id", childA1!.id),
      ]);
      expect(crossDaily).toHaveLength(0);
      expect(crossObj).toHaveLength(0);
      expect(crossProps).toHaveLength(0);

      // Proposals: dismissing does not change working level & blocks re-proposal; accepting sets source='assessment'
      const { data: dismissedProp } = await parentA.client
        .from("working_level_proposals")
        .insert({
          child_id: childA1!.id,
          subject_code: "mathematics",
          current_level: "grade_1",
          proposed_level: "grade_2",
          direction: "up",
          reason: "Test dismissal cooldown",
          status: "dismissed",
          resolved_at: new Date().toISOString(),
        })
        .select()
        .single();
      expect(dismissedProp?.status).toBe("dismissed");

      // Trigger proposal evaluation -> dismissed proposal must not re-propose
      await updateObjectiveMasteryAndProposeLevel({
        supabase: serviceClient,
        childId: childA1!.id,
        lessonId: adminLesson!.id,
        questionId: adminQ!.id,
      });
      const { data: pendingAfterDismiss } = await parentA.client
        .from("working_level_proposals")
        .select("id")
        .eq("child_id", childA1!.id)
        .eq("status", "pending");
      expect(pendingAfterDismiss).toHaveLength(0);

      // Dashboard loads cleanly from projection tables
      const dashData = await fetchParentDashboardData({
        supabase: parentA.client,
        parentId: parentA.userId,
      });
      const kofiDash = dashData.children.find((c) => c.childId === childA1!.id)!;
      expect(kofiDash.lessonsCompletedTotal).toBe(1);
      expect(kofiDash.strengths).toHaveLength(1);
      expect(kofiDash.lastUpdatedAt).not.toBeNull();

      // Accept a proposal -> updates child_subject_levels with source 'assessment'
      const { data: pendingProp } = await parentA.client
        .from("working_level_proposals")
        .insert({
          child_id: childA1!.id,
          subject_code: "english",
          current_level: "grade_1",
          proposed_level: "grade_2",
          direction: "up",
          reason: "Ready for Grade 2 English",
          status: "pending",
        })
        .select()
        .single();
      await parentA.client.from("child_subject_levels").upsert(
        {
          child_id: childA1!.id,
          subject_code: "english",
          working_level: pendingProp!.proposed_level,
          source: "assessment",
        },
        { onConflict: "child_id,subject_code" }
      );
      await parentA.client
        .from("working_level_proposals")
        .update({ status: "accepted", resolved_at: new Date().toISOString() })
        .eq("id", pendingProp!.id);

      const { data: acceptedLevel } = await parentA.client
        .from("child_subject_levels")
        .select("working_level, source")
        .eq("child_id", childA1!.id)
        .eq("subject_code", "english")
        .single();
      expect(acceptedLevel?.working_level).toBe("grade_2");
      expect(acceptedLevel?.source).toBe("assessment");

      // Delete Child A1 -> removes ALL rows across ALL 9 child tables while A2 & B1 remain untouched
      const { error: delErr } = await parentA.client
        .from("children")
        .delete()
        .eq("id", childA1!.id)
        .eq("parent_id", parentA.userId);
      expect(delErr).toBeNull();

      const childTables = [
        "children",
        "child_subject_levels",
        "attempts",
        "learning_events",
        "objective_mastery",
        "working_level_proposals",
        "points_ledger",
        "badges",
        "child_daily_summary",
        "child_objective_summary",
      ] as const;

      for (const table of childTables) {
        const col = table === "children" ? "id" : "child_id";
        const { data: remaining } = await serviceClient.from(table).select("*").eq(col, childA1!.id);
        expect(remaining, `${table} should have 0 rows left for deleted child`).toHaveLength(0);
      }

      // Sibling A2 & other parent's B1 remain completely untouched
      const [{ data: stillA2 }, { data: stillB1 }] = await Promise.all([
        serviceClient.from("children").select("id").eq("id", childA2!.id),
        serviceClient.from("children").select("id").eq("id", childB1!.id),
      ]);
      expect(stillA2).toHaveLength(1);
      expect(stillB1).toHaveLength(1);
    } finally {
      await serviceClient.from("lessons").delete().eq("id", adminLesson!.id);
    }
  });

  it("blocks /dashboard, /family, and all /api/family/* routes on the server in Child Mode until Parent Gate clears it, and runs projections automatically on lesson completion", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = config.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = config.anonKey;
    process.env.SUPABASE_SERVICE_ROLE_KEY = config.serviceRoleKey;

    const runId = `${Date.now()}_m4b_fixes`;
    const email = `m4b_fix_parent_${runId}@test.local`;
    const password = "TestPassword123!";
    const parent = await createTestUserClient(
      config,
      serviceClient,
      email,
      "parent",
      cleanupUserIds
    );

    const { data: lessonRow } = await serviceClient
      .from("lessons")
      .insert({
          publication_state: "legacy",
        topic_id: "d0000000-0000-0000-0000-000000000001",
        title: "Auto Projection Lesson",
        short_explanation: "Automatic projection check.",
        is_sample: false,
      })
      .select()
      .single();

    try {
      await serviceClient.from("consents").insert({
        parent_id: parent.userId,
        consent_version: "placeholder-0.1",
      });

      const { data: child } = await parent.client
        .from("children")
        .insert({
          parent_id: parent.userId,
          first_name: "Ngozi",
          avatar: "avatar_owl",
          grade_level: "grade_1",
          daily_time_limit_minutes: 20,
        })
        .select()
        .single();

      // Obtain real SSR auth cookies for logged-in parent
      const cookieJar = new Map<string, string>();
      const ssrParent = createServerClient<Database>(config.url, config.anonKey, {
        cookies: {
          getAll() {
            return Array.from(cookieJar.entries()).map(([name, value]) => ({ name, value }));
          },
          setAll(cookiesToSet: Array<{ name: string; value: string }>) {
            for (const { name, value } of cookiesToSet) {
              if (value) cookieJar.set(name, value);
              else cookieJar.delete(name);
            }
          },
        },
      });
      await ssrParent.auth.signInWithPassword({ email, password });

      const buildCookieHeader = (withChildCookie: boolean) => {
        const merged = new Map(cookieJar);
        if (withChildCookie) {
          merged.set(ACTIVE_CHILD_COOKIE, child!.id);
        }
        return Array.from(merged.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join("; ");
      };

      const childModeCookies = buildCookieHeader(true);

      // 1. In Child Mode, ALL parent pages (/dashboard, /family, /onboarding) redirect to /child/home (307)
      for (const pagePath of ["/dashboard", "/family", "/onboarding/consent"]) {
        const pageRes = await middleware(
          new NextRequest(`http://127.0.0.1:3000${pagePath}`, {
            headers: { cookie: childModeCookies },
          })
        );
        expect(pageRes.status, `${pagePath} must redirect in Child Mode`).toBe(307);
        expect(new URL(pageRes.headers.get("location")!).pathname).toBe("/child/home");
      }

      // 2. In Child Mode, ALL /api/family/* routes are refused (403) in middleware AND in direct route calls
      for (const apiPath of [
        "/api/family/settings",
        "/api/family/working-level",
        "/api/family/proposals/00000000-0000-0000-0000-000000000001",
        `/api/family/children/${child!.id}`,
      ]) {
        const mwRes = await middleware(
          new NextRequest(`http://127.0.0.1:3000${apiPath}`, {
            method: "POST",
            headers: { cookie: childModeCookies },
          })
        );
        expect(mwRes.status, `middleware must refuse ${apiPath} in Child Mode`).toBe(403);
      }

      const [directSettings, directWl, directProp, directDel] = await Promise.all([
        settingsPatchRoute(
          new NextRequest("http://127.0.0.1:3000/api/family/settings", {
            method: "PATCH",
            headers: { cookie: childModeCookies, "content-type": "application/json" },
            body: JSON.stringify({ timezone: "UTC" }),
          })
        ),
        workingLevelPostRoute(
          new NextRequest("http://127.0.0.1:3000/api/family/working-level", {
            method: "POST",
            headers: { cookie: childModeCookies, "content-type": "application/json" },
            body: JSON.stringify({
              childId: child!.id,
              subjectCode: "mathematics",
              workingLevel: "grade_2",
            }),
          })
        ),
        proposalPostRoute(
          new NextRequest(
            "http://127.0.0.1:3000/api/family/proposals/00000000-0000-0000-0000-000000000001",
            {
              method: "POST",
              headers: { cookie: childModeCookies, "content-type": "application/json" },
              body: JSON.stringify({ action: "accept" }),
            }
          ),
          { params: Promise.resolve({ id: "00000000-0000-0000-0000-000000000001" }) }
        ),
        deleteChildRoute(
          new NextRequest(`http://127.0.0.1:3000/api/family/children/${child!.id}`, {
            method: "DELETE",
            headers: { cookie: childModeCookies, "content-type": "application/json", origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000" },
            body: JSON.stringify({ confirmName: "Ngozi", password }),
          }),
          { params: Promise.resolve({ id: child!.id }) }
        ),
      ]);

      expect(directSettings.status).toBe(403);
      expect(directWl.status).toBe(403);
      expect(directProp.status).toBe(403);
      expect(directDel.status).toBe(403);

      // 3. Completing a lesson in Child Mode automatically populates projections (without admin rebuild button)
      await serviceClient.from("learning_events").insert({
        child_id: child!.id,
        lesson_id: lessonRow!.id,
        event_type: "step_transition",
        payload: { fromStep: "not_started", toStep: "assignment" },
      });

      const autoCompleted = await completeLessonAndUpdateProjections({
        supabase: serviceClient,
        activeChildId: child!.id,
        targetChildId: child!.id,
        lessonId: lessonRow!.id,
        assignmentScore: 2,
        assignmentTotal: 2,
      });
      expect(autoCompleted.projections.dailyRowsCount).toBe(1);

      const { data: autoDaily } = await parent.client
        .from("child_daily_summary")
        .select("lessons_completed")
        .eq("child_id", child!.id);
      expect(autoDaily).toHaveLength(1);
      expect(autoDaily?.[0].lessons_completed).toBe(1);

      // 4. Parent Gate rejects legacy arithmetic and wrong passwords, then
      // reauthenticates the current parent and clears only Child Mode.
      const gateHeaders = { cookie: childModeCookies, "content-type": "application/json", origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000" };
      const legacyGateRes = await exitChildModePostRoute(new NextRequest("http://127.0.0.1:3000/api/family/exit-child-mode", {
        method: "POST", headers: gateHeaders,
        body: JSON.stringify({ question: "What is 24 + 17?", answer: 41 }),
      }));
      expect(legacyGateRes.status).toBe(400);
      expect(legacyGateRes.cookies.get(ACTIVE_CHILD_COOKIE)).toBeUndefined();

      const badGateRes = await exitChildModePostRoute(new NextRequest("http://127.0.0.1:3000/api/family/exit-child-mode", {
        method: "POST", headers: gateHeaders,
        body: JSON.stringify({ password: "incorrect-synthetic-password" }),
      }));
      expect(badGateRes.status).toBe(403);
      expect(badGateRes.cookies.get(ACTIVE_CHILD_COOKIE)).toBeUndefined();

      const goodGateRes = await exitChildModePostRoute(new NextRequest("http://127.0.0.1:3000/api/family/exit-child-mode", {
        method: "POST", headers: gateHeaders,
        body: JSON.stringify({ password }),
      }));
      expect(goodGateRes.status).toBe(200);
      expect(goodGateRes.cookies.get(ACTIVE_CHILD_COOKIE)?.maxAge).toBe(0);

      // 5. After Parent Gate clears ACTIVE_CHILD_COOKIE, parent pages AND every /api/family/* route succeed
      const unlockedCookies = buildCookieHeader(false);
      for (const pagePath of ["/dashboard", "/family", "/onboarding/consent"]) {
        const unlockedPage = await middleware(
          new NextRequest(`http://127.0.0.1:3000${pagePath}`, {
            headers: { cookie: unlockedCookies },
          })
        );
        expect(unlockedPage.status, `${pagePath} must work after Parent Gate`).toBe(200);
        expect(unlockedPage.headers.get("location")).toBeNull();
      }

      const unlockedWl = await workingLevelPostRoute(
        new NextRequest("http://127.0.0.1:3000/api/family/working-level", {
          method: "POST",
          headers: { cookie: unlockedCookies, "content-type": "application/json" },
          body: JSON.stringify({
            childId: child!.id,
            subjectCode: "mathematics",
            workingLevel: "grade_2",
          }),
        })
      );
      expect(unlockedWl.status).toBe(200);

      // Changing timezone via /api/family/settings succeeds AND automatically rebuilds projections
      const unlockedSettings = await settingsPatchRoute(
        new NextRequest("http://127.0.0.1:3000/api/family/settings", {
          method: "PATCH",
          headers: { cookie: unlockedCookies, "content-type": "application/json" },
          body: JSON.stringify({ timezone: "America/New_York" }),
        })
      );
      expect(unlockedSettings.status).toBe(200);
      const { data: tzDaily } = await parent.client
        .from("child_daily_summary")
        .select("local_date, lessons_completed")
        .eq("child_id", child!.id);
      expect(tzDaily).toHaveLength(1);
      expect(tzDaily?.[0].lessons_completed).toBe(1);

      const { data: createdProp } = await serviceClient
        .from("working_level_proposals")
        .insert({
          child_id: child!.id,
          subject_code: "mathematics",
          current_level: "grade_2",
          proposed_level: "grade_3",
          direction: "up",
          reason: "Unlocked gate route check",
          status: "pending",
        })
        .select()
        .single();

      const unlockedProposal = await proposalPostRoute(
        new NextRequest(`http://127.0.0.1:3000/api/family/proposals/${createdProp!.id}`, {
          method: "POST",
          headers: { cookie: unlockedCookies, "content-type": "application/json" },
          body: JSON.stringify({ action: "dismiss" }),
        }),
        { params: Promise.resolve({ id: createdProp!.id }) }
      );
      expect(unlockedProposal.status).toBe(200);

      const deleteHeaders = { cookie: unlockedCookies, "content-type": "application/json", origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000" };
      const invokeDelete = (body: object) => deleteChildRoute(
        new NextRequest(`http://127.0.0.1:3000/api/family/children/${child!.id}`, {
          method: "DELETE", headers: deleteHeaders, body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ id: child!.id }) }
      );
      expect((await invokeDelete({ confirmName: "Ngozi" })).status).toBe(400);
      expect((await invokeDelete({ confirmName: "Ngozi", password: "wrong-synthetic-password" })).status).toBe(403);
      const { data: stillThere } = await parent.client.from("children").select("id").eq("id", child!.id).single();
      expect(stillThere?.id).toBe(child!.id);
      const unlockedDelete = await invokeDelete({ confirmName: "Ngozi", password });
      expect(unlockedDelete.status).toBe(200);
    } finally {
      await serviceClient.from("lessons").delete().eq("id", lessonRow!.id);
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
      if (prevService === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
    }
  });

  it("enforces Milestone 5A httpOnly/Secure child cookie, append-only service-role tutor logs, family RLS isolation, admin monitor protection, and 90-day content purge", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevNodeEnv = process.env.NODE_ENV;
    const mutableEnv = process.env as Record<string, string | undefined>;
    process.env.NEXT_PUBLIC_SUPABASE_URL = config.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = config.anonKey;
    process.env.SUPABASE_SERVICE_ROLE_KEY = config.serviceRoleKey;

    const suffix = Date.now();
    const pAEmail = `rls-tutor-a-${suffix}@example.com`;
    const pBEmail = `rls-tutor-b-${suffix}@example.com`;
    const adminEmail = `rls-tutor-admin-${suffix}@example.com`;
    const password = "TestPassword123!";

    const pA = await createTestUserClient(
      config,
      serviceClient,
      pAEmail,
      "parent",
      cleanupUserIds
    );
    const pB = await createTestUserClient(
      config,
      serviceClient,
      pBEmail,
      "parent",
      cleanupUserIds
    );
    const adminUser = await createTestUserClient(
      config,
      serviceClient,
      adminEmail,
      "admin",
      cleanupUserIds
    );

    const { data: lessonRow } = await serviceClient
      .from("lessons")
      .insert({
          publication_state: "legacy",
        topic_id: "d0000000-0000-0000-0000-000000000001",
        title: "Tutor Gateway Counting Test",
        short_explanation: "Count small blocks one by one.",
        is_sample: false,
      })
      .select()
      .single();

    try {
      await Promise.all([
        serviceClient.from("consents").insert({ parent_id: pA.userId, consent_version: "placeholder-0.1" }),
        serviceClient.from("consents").insert({ parent_id: pB.userId, consent_version: "placeholder-0.1" }),
        serviceClient
          .from("consents")
          .insert({ parent_id: adminUser.userId, consent_version: "placeholder-0.1" }),
      ]);

      const [{ data: childA }, { data: childB }] = await Promise.all([
        pA.client
          .from("children")
          .insert({
            parent_id: pA.userId,
            first_name: "Tomi",
            avatar: "avatar_owl",
            grade_level: "grade_1",
            daily_time_limit_minutes: 20,
          })
          .select()
          .single(),
        pB.client
          .from("children")
          .insert({
            parent_id: pB.userId,
            first_name: "Chidi",
            avatar: "avatar_lion",
            grade_level: "grade_2",
            daily_time_limit_minutes: 20,
          })
          .select()
          .single(),
      ]);

      // Helper to obtain real SSR cookie headers
      const signInSsr = async (email: string) => {
        const jar = new Map<string, string>();
        const ssr = createServerClient<Database>(config.url, config.anonKey, {
          cookies: {
            getAll: () => Array.from(jar.entries()).map(([name, value]) => ({ name, value })),
            setAll: (list: Array<{ name: string; value: string }>) => {
              for (const { name, value } of list) {
                if (value) jar.set(name, value);
                else jar.delete(name);
              }
            },
          },
        });
        await ssr.auth.signInWithPassword({ email, password });
        return Array.from(jar.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join("; ");
      };

      const pACookieHeader = await signInSsr(pAEmail);
      const adminCookieHeader = await signInSsr(adminEmail);

      // 1. Cookie security check: HttpOnly, SameSite=Lax, and Secure in production
      mutableEnv.NODE_ENV = "production";
      const enterChildRes = await enterChildModePostRoute(
        new NextRequest("http://127.0.0.1:3000/api/family/enter-child-mode", {
          method: "POST",
          headers: { cookie: pACookieHeader, "content-type": "application/json",origin:"http://127.0.0.1:3000",host:"127.0.0.1:3000" },
          body: JSON.stringify({ childId: childA!.id }),
        })
      );
      expect(enterChildRes.status).toBe(200);
      const setCookie = enterChildRes.headers.get("set-cookie") ?? "";
      expect(setCookie).toContain(`${ACTIVE_CHILD_COOKIE}=${childA!.id}`);
      expect(setCookie.toLowerCase()).toContain("httponly");
      expect(setCookie.toLowerCase()).toContain("samesite=lax");
      expect(setCookie.toLowerCase()).toContain("secure");
      mutableEnv.NODE_ENV = prevNodeEnv;

      // 2. Service role writes append-only tutor logs (one normal preset, one flagged)
      const normalRes = await processTutorHintRequest({
        request: {
          childId: childA!.id,
          lessonId: lessonRow!.id,
          mode: "hint",
          presetId: "preset-h0",
          hintLevel: 0,
        },
        lessonContext: {
          gradeBand: "Grade 1 (ages 5-6)",
          subject: "Mathematics",
          lessonTitle: "Tutor Gateway Counting Test",
          lessonExplanation: "Count small blocks one by one.",
          objectiveDescriptions: ["Count objects accurately"],
          currentQuestionText: "How many blocks?",
        },
        serviceSupabase: serviceClient,
        providerOverride: "stub",
        env: { NODE_ENV: "development" },
      });
      expect(normalRes.sessionId).toBeTruthy();

      const flaggedRes = await processTutorHintRequest({
        request: {
          childId: childB!.id,
          lessonId: lessonRow!.id,
          mode: "hint",
          presetId: "preset-free",
          hintLevel: 0,
          freeText: "someone hits me and i am scared at home",
        },
        lessonContext: {
          gradeBand: "Grade 2 (ages 6-7)",
          subject: "Mathematics",
          lessonTitle: "Tutor Gateway Counting Test",
          lessonExplanation: "Count small blocks one by one.",
          objectiveDescriptions: ["Count objects accurately"],
          currentQuestionText: "How many blocks?",
        },
        serviceSupabase: serviceClient,
        providerOverride: "stub",
        env: { NODE_ENV: "development", TUTOR_FREE_TEXT_ENABLED: "true" },
      });
      expect(flaggedRes.flagged).toBe(true);
      expect(flaggedRes.sessionId).toBeTruthy();

      // 3. Client sessions (Parent A AND even Admin JWT) CANNOT insert/update/delete tutor tables
      const clientInsertParent = await pA.client.from("tutor_sessions").insert({
        child_id: childA!.id,
        lesson_id: lessonRow!.id,
        pseudonymous_session_id: "sess_spoof",
        provider: "stub",
        model: "stub-v1",
        prompt_version: "tutor-prompt-v1",
      });
      expect(clientInsertParent.error).not.toBeNull();

      const clientInsertAdmin = await adminUser.client.from("tutor_messages").insert({
        session_id: normalRes.sessionId!,
        role: "tutor",
        content: "Spoofed client message",
      });
      expect(clientInsertAdmin.error).not.toBeNull();

      const clientUpdateParent = await pA.client
        .from("tutor_messages")
        .update({ content: "tampered" })
        .eq("session_id", normalRes.sessionId!);
      expect(clientUpdateParent.error).not.toBeNull();

      const clientDeleteParent = await pA.client
        .from("tutor_sessions")
        .delete()
        .eq("id", normalRes.sessionId!);
      expect(clientDeleteParent.error).not.toBeNull();

      const clientWriteCosts = await adminUser.client.from("usage_costs").insert({
        provider: "stub",
        task: "tutor",
        requests: 99,
        tokens: 99,
        cost: 0,
      });
      expect(clientWriteCosts.error).not.toBeNull();

      // 4. Parent RLS isolation: Parent A reads Child A only; cannot read Child B or usage_costs
      const { data: pASessions } = await pA.client
        .from("tutor_sessions")
        .select("id, child_id");
      expect(
        (pASessions ?? []).every((s: { child_id: string }) => s.child_id === childA!.id)
      ).toBe(true);
      expect(
        (pASessions ?? []).some((s: { id: string }) => s.id === flaggedRes.sessionId)
      ).toBe(false);

      const { data: pAMessages } = await pA.client
        .from("tutor_messages")
        .select("id, session_id");
      expect(
        (pAMessages ?? []).every(
          (m: { session_id: string }) => m.session_id === normalRes.sessionId
        )
      ).toBe(true);

      const { data: pACosts } = await pA.client.from("usage_costs").select("*");
      expect(pACosts).toHaveLength(0);

      // Admin JWT CAN read all tutor logs and usage_costs
      const { data: adminAllSessions } = await adminUser.client
        .from("tutor_sessions")
        .select("id");
      expect((adminAllSessions ?? []).length).toBeGreaterThanOrEqual(2);

      // 5. /admin/tutor and /api/admin/tutor protection (non-admin -> 403, Child Mode -> 307/403, admin -> 200)
      const nonAdminApiRes = await adminTutorGetRoute(
        new NextRequest("http://127.0.0.1:3000/api/admin/tutor", {
          headers: { cookie: pACookieHeader },
        })
      );
      expect(nonAdminApiRes.status).toBe(403);

      // 11H curriculum checklist enforces the same admin and Child Mode gate
      // while returning content metadata only.
      const parentCurriculum = await adminCurriculumGetRoute(new NextRequest(
        "http://127.0.0.1:3000/api/admin/curriculum", { headers: { cookie: pACookieHeader } }
      ));
      expect(parentCurriculum.status).toBe(403);
      const lockedCurriculum = await adminCurriculumGetRoute(new NextRequest(
        "http://127.0.0.1:3000/api/admin/curriculum",
        { headers: { cookie: `${adminCookieHeader}; ${ACTIVE_CHILD_COOKIE}=${childA!.id}` } }
      ));
      expect(lockedCurriculum.status).toBe(403);
      const adminCurriculum = await adminCurriculumGetRoute(new NextRequest(
        "http://127.0.0.1:3000/api/admin/curriculum", { headers: { cookie: adminCookieHeader } }
      ));
      expect(adminCurriculum.status).toBe(200);
      expect(adminCurriculum.headers.get("cache-control")).toBe("no-store");
      const report = await adminCurriculum.json();
      expect(report.totals.lessons).toBeGreaterThan(0);
      expect(report.totals.checklistComplete + report.totals.needsReview).toBe(report.totals.lessons);
      expect(JSON.stringify(report)).not.toContain("correct_answer");
      expect(JSON.stringify(report)).not.toContain(childA!.id);

      const childModeAdminPageRes = await middleware(
        new NextRequest("http://127.0.0.1:3000/admin/tutor", {
          headers: { cookie: `${adminCookieHeader}; ${ACTIVE_CHILD_COOKIE}=${childA!.id}` },
        })
      );
      expect(childModeAdminPageRes.status).toBe(307);
      expect(new URL(childModeAdminPageRes.headers.get("location")!).pathname).toBe("/child/home");

      const adminApiRes = await adminTutorGetRoute(
        new NextRequest("http://127.0.0.1:3000/api/admin/tutor", {
          headers: { cookie: adminCookieHeader },
        })
      );
      expect(adminApiRes.status).toBe(200);
      const adminPayload = (await adminApiRes.json()) as {
        flaggedMessages: Array<{ session_id: string }>;
        recentSessions: Array<{ id: string }>;
        todayUsageCosts: Array<{ provider: string; requests: number }>;
      };
      expect(adminPayload.flaggedMessages.some((m) => m.session_id === flaggedRes.sessionId)).toBe(
        true
      );
      expect(adminPayload.todayUsageCosts.length).toBeGreaterThanOrEqual(1);

      // 6. Tiered retention purge:
      // - 91-day-old message content is nulled while cost/flags & recent content stay
      // - tutor_flags (reason, timestamp, flag type, zero message content) are kept for 12 months (365 days), then purged
      const day91 = new Date(Date.now() - 91 * 86_400_000).toISOString();
      const day366 = new Date(Date.now() - 366 * 86_400_000).toISOString();
      await serviceClient
        .from("tutor_messages")
        .update({ created_at: day91 })
        .eq("session_id", normalRes.sessionId!);

      // Backdate flagged message to 91 days (its content purges, but its tutor_flags row MUST survive at 91 days!)
      await serviceClient
        .from("tutor_messages")
        .update({ created_at: day91 })
        .eq("session_id", flaggedRes.sessionId!);
      await serviceClient
        .from("tutor_flags")
        .update({ created_at: day91 })
        .eq("session_id", flaggedRes.sessionId!);

      // Insert one 366-day-old expired flag row to verify 12-month flag cleanup
      const { data: expiredFlag } = await serviceClient
        .from("tutor_flags")
        .insert({
          session_id: flaggedRes.sessionId!,
          child_id: childB!.id,
          source: "input_moderation",
          reason: "expired_366_days_test",
          created_at: day366,
        })
        .select("id")
        .single();

      const purgeApiRes = await adminTutorPurgeRoute(
        new NextRequest("http://127.0.0.1:3000/api/admin/tutor/purge", {
          method: "POST",
          headers: { cookie: adminCookieHeader },
        })
      );
      expect(purgeApiRes.status).toBe(200);
      const purgeJson = (await purgeApiRes.json()) as {
        purgedCount: number;
        purgedFlagsCount: number;
      };
      expect(purgeJson.purgedCount).toBeGreaterThanOrEqual(4);
      expect(purgeJson.purgedFlagsCount).toBeGreaterThanOrEqual(1);

      // Verify >90d messages content is null & content_purged_at populated, 91d flag survived, 366d flag deleted
      const [{ data: purgedOldMsgs }, { data: activeFlagsAfterPurge }, { data: expiredFlagRow }] =
        await Promise.all([
          serviceClient
            .from("tutor_messages")
            .select("content, content_purged_at, cost_estimate")
            .eq("session_id", normalRes.sessionId!),
          serviceClient
            .from("tutor_flags")
            .select("id, source, reason, created_at")
            .eq("session_id", flaggedRes.sessionId!),
          serviceClient
            .from("tutor_flags")
            .select("id")
            .eq("id", expiredFlag!.id)
            .maybeSingle(),
        ]);
      expect(purgedOldMsgs?.every((m) => m.content === null && m.content_purged_at !== null)).toBe(
        true
      );
      expect(
        (activeFlagsAfterPurge ?? []).some(
          (f: { reason: string }) => f.reason === "distress_or_harm"
        )
      ).toBe(true);
      expect(expiredFlagRow).toBeNull();
      expect(typeof purgeExpiredTutorMessageContent).toBe("function");
    } finally {
      mutableEnv.NODE_ENV = prevNodeEnv;
      await serviceClient.from("lessons").delete().eq("id", lessonRow!.id);
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      if (prevAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
      if (prevService === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
    }
  });

  it("enforces verified assessment migrations, save_verified_attempt RPC idempotency/conflict, and access restrictions", async () => {
    const suffix = Date.now();
    const parentEmail = `rls-verified-attempt-${suffix}@example.com`;
    const parent = await createTestUserClient(
      config,
      serviceClient,
      parentEmail,
      "parent",
      cleanupUserIds
    );

    const { data: lessonRow, error: lessonErr } = await serviceClient
      .from("lessons")
      .insert({
          publication_state: "legacy",
        topic_id: "d0000000-0000-0000-0000-000000000001",
        title: "Verified Attempt RPC Integration Test",
        short_explanation: "Practice and assignment verification.",
        is_sample: false,
      })
      .select()
      .single();
    expect(lessonErr).toBeNull();
    expect(lessonRow).not.toBeNull();

    try {
      const { error: consentErr } = await serviceClient.from("consents").insert({
        parent_id: parent.userId,
        consent_version: "placeholder-0.1",
      });
      expect(consentErr).toBeNull();

      const { data: child, error: childErr } = await parent.client
        .from("children")
        .insert({
          parent_id: parent.userId,
          first_name: "Amara",
          avatar: "avatar_owl",
          grade_level: "grade_1",
          daily_time_limit_minutes: 20,
        })
        .select()
        .single();
      expect(childErr).toBeNull();
      expect(child).not.toBeNull();

      const [{ data: practiceQ, error: pqErr }, { data: assignmentQ, error: aqErr }, { data: draftQ, error: dqErr }] =
        await Promise.all([
          serviceClient
            .from("questions")
            .insert({
              lesson_id: lessonRow!.id,
              type: "number_entry",
              prompt: "What is 2 + 2?",
              options: [],
              correct_answer: "4",
              explanation: "2 + 2 equals 4.",
              is_assignment: false,
              status: "approved",
            })
            .select()
            .single(),
          serviceClient
            .from("questions")
            .insert({
              lesson_id: lessonRow!.id,
              type: "number_entry",
              prompt: "What is 5 - 2?",
              options: [],
              correct_answer: "3",
              explanation: "5 - 2 equals 3.",
              is_assignment: true,
              status: "approved",
            })
            .select()
            .single(),
          serviceClient
            .from("questions")
            .insert({
              lesson_id: lessonRow!.id,
              type: "true_false",
              prompt: "Draft question must be rejected by RPC.",
              options: ["True", "False"],
              correct_answer: "True",
              explanation: "Not approved.",
              is_assignment: false,
              status: "draft",
            })
            .select()
            .single(),
        ]);
      expect(pqErr).toBeNull();
      expect(aqErr).toBeNull();
      expect(dqErr).toBeNull();

      // 1. Non-admin cannot read questions (incl. correct_answer/explanation)
      const { data: hiddenQs, error: hiddenQErr } = await parent.client
        .from("questions")
        .select("id, correct_answer, explanation")
        .eq("lesson_id", lessonRow!.id);
      expect(hiddenQErr).toBeNull();
      expect(hiddenQs).toHaveLength(0);

      // 2. Non-admin cannot insert directly into attempts or forge assessment learning_events
      const { error: directAttemptErr } = await parent.client.from("attempts").insert({
        child_id: child!.id,
        lesson_id: lessonRow!.id,
        question_id: practiceQ!.id,
        given_answer: "4",
        is_correct: true,
      });
      expect(directAttemptErr).not.toBeNull();

      const { error: forgedPracticeEventErr } = await parent.client
        .from("learning_events")
        .insert({
          child_id: child!.id,
          lesson_id: lessonRow!.id,
          event_type: "practice_attempt",
          payload: { questionId: practiceQ!.id, isCorrect: true },
        });
      expect(forgedPracticeEventErr).not.toBeNull();

      const { error: forgedAssignmentEventErr } = await parent.client
        .from("learning_events")
        .insert({
          child_id: child!.id,
          lesson_id: lessonRow!.id,
          event_type: "assignment_completed",
          payload: { questionId: assignmentQ!.id, isCorrect: true },
        });
      expect(forgedAssignmentEventErr).not.toBeNull();

      // 3. Authenticated user cannot execute save_verified_attempt RPC
      const subPractice = crypto.randomUUID();
      const subAssignment = crypto.randomUUID();
      const subDraft = crypto.randomUUID();
      const { error: authRpcErr } = await parent.client.rpc("save_verified_attempt", {
        p_child_id: child!.id,
        p_lesson_id: lessonRow!.id,
        p_question_id: practiceQ!.id,
        p_submission_id: subPractice,
        p_given_answer: "4",
        p_is_correct: true,
      });
      expect(authRpcErr).not.toBeNull();

      // 4. Draft question rejected by RPC with no persisted attempt or event
      const { error: draftRpcErr } = await serviceClient.rpc("save_verified_attempt", {
        p_child_id: child!.id,
        p_lesson_id: lessonRow!.id,
        p_question_id: draftQ!.id,
        p_submission_id: subDraft,
        p_given_answer: "True",
        p_is_correct: true,
      });
      expect(draftRpcErr).not.toBeNull();
      expect(draftRpcErr!.message).toMatch(/Question unavailable/i);

      // 5. Atomic persistence: approved practice question (correct) + assignment question (incorrect)
      const { data: practiceRes, error: practiceRpcErr } = await serviceClient.rpc(
        "save_verified_attempt",
        {
          p_child_id: child!.id,
          p_lesson_id: lessonRow!.id,
          p_question_id: practiceQ!.id,
          p_submission_id: subPractice,
          p_given_answer: "4",
          p_is_correct: true,
        }
      );
      expect(practiceRpcErr).toBeNull();
      expect(practiceRes).toBe(true);

      const { data: assignmentRes, error: assignmentRpcErr } = await serviceClient.rpc(
        "save_verified_attempt",
        {
          p_child_id: child!.id,
          p_lesson_id: lessonRow!.id,
          p_question_id: assignmentQ!.id,
          p_submission_id: subAssignment,
          p_given_answer: "99",
          p_is_correct: false,
        }
      );
      expect(assignmentRpcErr).toBeNull();
      expect(assignmentRes).toBe(false);

      // 6. Duplicate identical submission_id is idempotent (no extra attempt or event)
      const { data: replayRes, error: replayRpcErr } = await serviceClient.rpc(
        "save_verified_attempt",
        {
          p_child_id: child!.id,
          p_lesson_id: lessonRow!.id,
          p_question_id: practiceQ!.id,
          p_submission_id: subPractice,
          p_given_answer: "4",
          p_is_correct: true,
        }
      );
      expect(replayRpcErr).toBeNull();
      expect(replayRes).toBe(true);

      // 7. Conflicting submission_id reuse is rejected with no extra rows
      const { error: conflictRpcErr } = await serviceClient.rpc("save_verified_attempt", {
        p_child_id: child!.id,
        p_lesson_id: lessonRow!.id,
        p_question_id: practiceQ!.id,
        p_submission_id: subPractice,
        p_given_answer: "9",
        p_is_correct: false,
      });
      expect(conflictRpcErr).not.toBeNull();
      expect(conflictRpcErr!.message).toMatch(/Submission identifier already used/i);

      // 8. Verify exact persisted counts and event types
      const [{ data: savedAttempts }, { data: savedEvents }] = await Promise.all([
        serviceClient
          .from("attempts")
          .select("id, question_id, submission_id, given_answer, is_correct")
          .eq("child_id", child!.id)
          .eq("lesson_id", lessonRow!.id),
        serviceClient
          .from("learning_events")
          .select("id, event_type, payload")
          .eq("child_id", child!.id)
          .eq("lesson_id", lessonRow!.id),
      ]);
      expect(savedAttempts).toHaveLength(2);
      expect(
        savedAttempts?.find((a) => a.question_id === practiceQ!.id)?.submission_id
      ).toBe(subPractice);
      expect(
        savedAttempts?.find((a) => a.question_id === assignmentQ!.id)?.is_correct
      ).toBe(false);

      const practiceEvents = (savedEvents ?? []).filter((e) => e.event_type === "practice_attempt");
      const assignmentEvents = (savedEvents ?? []).filter(
        (e) => e.event_type === "assignment_completed"
      );
      expect(practiceEvents).toHaveLength(1);
      expect(assignmentEvents).toHaveLength(1);
    } finally {
      await serviceClient.from("lessons").delete().eq("id", lessonRow!.id);
    }
  });

  it("enforces verified lesson runs, row-locking concurrency, run isolation, reward security, and legacy compatibility (Milestone 11E.4)", async () => {
    const suffix = Date.now();
    const p1Email = `rls-run-p1-${suffix}@example.com`;
    const p2Email = `rls-run-p2-${suffix}@example.com`;
    const [p1, p2] = await Promise.all([
      createTestUserClient(config, serviceClient, p1Email, "parent", cleanupUserIds),
      createTestUserClient(config, serviceClient, p2Email, "parent", cleanupUserIds),
    ]);

    const [{ data: mainLesson }, { data: legacyDoneLesson }, { data: legacyIncompleteLesson }] =
      await Promise.all([
        serviceClient
          .from("lessons")
          .insert({
          publication_state: "legacy",
            topic_id: "d0000000-0000-0000-0000-000000000001",
            title: "Verified Lesson Run Test",
            short_explanation: "Transactional lesson runs.",
            is_sample: false,
          })
          .select()
          .single(),
        serviceClient
          .from("lessons")
          .insert({
          publication_state: "legacy",
            topic_id: "d0000000-0000-0000-0000-000000000001",
            title: "Legacy Completed Lesson",
            short_explanation: "Historical completed event.",
            is_sample: false,
          })
          .select()
          .single(),
        serviceClient
          .from("lessons")
          .insert({
          publication_state: "legacy",
            topic_id: "d0000000-0000-0000-0000-000000000001",
            title: "Legacy Incomplete Lesson",
            short_explanation: "Historical incomplete event.",
            is_sample: false,
          })
          .select()
          .single(),
      ]);

    try {
      await Promise.all([
        serviceClient.from("consents").insert({ parent_id: p1.userId, consent_version: "placeholder-0.1" }),
        serviceClient.from("consents").insert({ parent_id: p2.userId, consent_version: "placeholder-0.1" }),
      ]);

      const [{ data: child1 }, { data: child2 }] = await Promise.all([
        p1.client
          .from("children")
          .insert({
            parent_id: p1.userId,
            first_name: "Nadia",
            avatar: "avatar_owl",
            grade_level: "grade_1",
            daily_time_limit_minutes: 30,
          })
          .select()
          .single(),
        p2.client
          .from("children")
          .insert({
            parent_id: p2.userId,
            first_name: "Musa",
            avatar: "avatar_lion",
            grade_level: "grade_1",
            daily_time_limit_minutes: 30,
          })
          .select()
          .single(),
      ]);

      const [{ data: practiceQ }, { data: assignQ1 }, { data: assignQ2 }] = await Promise.all([
        serviceClient
          .from("questions")
          .insert({
            lesson_id: mainLesson!.id,
            type: "number_entry",
            prompt: "1 + 1 = ?",
            options: [],
            correct_answer: "2",
            explanation: "Two.",
            is_assignment: false,
            status: "approved",
          })
          .select()
          .single(),
        serviceClient
          .from("questions")
          .insert({
            lesson_id: mainLesson!.id,
            type: "number_entry",
            prompt: "2 + 2 = ?",
            options: [],
            correct_answer: "4",
            explanation: "Four.",
            is_assignment: true,
            status: "approved",
          })
          .select()
          .single(),
        serviceClient
          .from("questions")
          .insert({
            lesson_id: mainLesson!.id,
            type: "number_entry",
            prompt: "3 + 3 = ?",
            options: [],
            correct_answer: "6",
            explanation: "Six.",
            is_assignment: true,
            status: "approved",
          })
          .select()
          .single(),
      ]);

      // 1. Direct unauthorized client writes rejected on lesson_runs, learning_events, points_ledger, badges, objective_mastery & all 4 RPCs
      const [
        wRun,
        wEvStep,
        wEvDone,
        wPts,
        wBadge,
        wMastery,
        rpcStartAuth,
        rpcAttemptAuth,
        rpcTransAuth,
        rpcDoneAuth,
      ] = await Promise.all([
        p1.client.from("lesson_runs").insert({
          child_id: child1!.id,
          lesson_id: mainLesson!.id,
          current_step: "watching",
          status: "active",
        }),
        p1.client.from("learning_events").insert({
          child_id: child1!.id,
          lesson_id: mainLesson!.id,
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
        }),
        p1.client.from("learning_events").insert({
          child_id: child1!.id,
          lesson_id: mainLesson!.id,
          event_type: "lesson_completed",
          payload: { assignmentScore: 2, assignmentTotal: 2 },
        }),
        p1.client.from("points_ledger").insert({
          child_id: child1!.id,
          event_key: "forged:pts",
          event_type: "step_completed",
          points: 9999,
        }),
        p1.client.from("badges").insert({
          child_id: child1!.id,
          badge_code: "first_lesson",
          title: "Forged",
          description: "Forged",
        }),
        p1.client.from("objective_mastery").insert({
          child_id: child1!.id,
          objective_id: crypto.randomUUID(),
          status: "secure",
        }),
        p1.client.rpc("start_lesson_run", {
          p_child_id: child1!.id,
          p_lesson_id: mainLesson!.id,
        }),
        p1.client.rpc("save_verified_run_attempt", {
          p_child_id: child1!.id,
          p_lesson_id: mainLesson!.id,
          p_run_id: crypto.randomUUID(),
          p_question_id: practiceQ!.id,
          p_submission_id: crypto.randomUUID(),
          p_given_answer: "2",
          p_is_correct: true,
        }),
        p1.client.rpc("transition_lesson_run", {
          p_child_id: child1!.id,
          p_lesson_id: mainLesson!.id,
          p_run_id: crypto.randomUUID(),
          p_from_step: "watching",
          p_to_step: "explained",
        }),
        p1.client.rpc("complete_verified_lesson_run", {
          p_child_id: child1!.id,
          p_lesson_id: mainLesson!.id,
          p_run_id: crypto.randomUUID(),
        }),
      ]);
      expect(wRun.error).not.toBeNull();
      expect(wEvStep.error).not.toBeNull();
      expect(wEvDone.error).not.toBeNull();
      expect(wPts.error).not.toBeNull();
      expect(wBadge.error).not.toBeNull();
      expect(wMastery.error).not.toBeNull();
      expect(rpcStartAuth.error).not.toBeNull();
      expect(rpcAttemptAuth.error).not.toBeNull();
      expect(rpcTransAuth.error).not.toBeNull();
      expect(rpcDoneAuth.error).not.toBeNull();

      // 2. Parallel start_lesson_run -> exactly 1 run created, 1 step_transition event
      const startResults = await Promise.all([
        serviceClient.rpc("start_lesson_run", { p_child_id: child1!.id, p_lesson_id: mainLesson!.id }),
        serviceClient.rpc("start_lesson_run", { p_child_id: child1!.id, p_lesson_id: mainLesson!.id }),
        serviceClient.rpc("start_lesson_run", { p_child_id: child1!.id, p_lesson_id: mainLesson!.id }),
      ]);
      expect(startResults.every((r) => !r.error)).toBe(true);
      const startRows = startResults.map((r) => (r.data as Array<{ out_run_id: string; out_created: boolean }>)[0]);
      const run1Id = startRows[0].out_run_id;
      expect(startRows.every((r) => r.out_run_id === run1Id)).toBe(true);
      expect(startRows.filter((r) => r.out_created)).toHaveLength(1);
      expect(startRows.filter((r) => !r.out_created)).toHaveLength(2);

      // Owning parent can read own lesson_runs; other parent cannot
      const [{ data: p1Runs }, { data: p2Runs }] = await Promise.all([
        p1.client.from("lesson_runs").select("id").eq("child_id", child1!.id),
        p2.client.from("lesson_runs").select("id").eq("child_id", child1!.id),
      ]);
      expect(p1Runs).toHaveLength(1);
      expect(p2Runs).toHaveLength(0);

      // 3. Incorrect stage rejected: practice during watching
      const { error: stageWatchErr } = await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: practiceQ!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "2",
        p_is_correct: true,
      });
      expect(stageWatchErr?.message).toMatch(/Incorrect assessment stage/i);

      // Advance watching -> explained -> practising
      expect((await serviceClient.rpc("transition_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_from_step: "watching",
        p_to_step: "explained",
      })).error).toBeNull();
      expect((await serviceClient.rpc("transition_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_from_step: "explained",
        p_to_step: "practising",
      })).error).toBeNull();

      // Assignment question during practising rejected
      const { error: stagePracErr } = await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: assignQ1!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "4",
        p_is_correct: true,
      });
      expect(stagePracErr?.message).toMatch(/Incorrect assessment stage/i);

      // 4. Duplicate answer submission idempotency & conflict rejection
      const subP = crypto.randomUUID();
      const firstP = await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: practiceQ!.id,
        p_submission_id: subP,
        p_given_answer: "2",
        p_is_correct: true,
      });
      const dupP = await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: practiceQ!.id,
        p_submission_id: subP,
        p_given_answer: "2",
        p_is_correct: true,
      });
      const conflictP = await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: practiceQ!.id,
        p_submission_id: subP,
        p_given_answer: "99",
        p_is_correct: false,
      });
      expect(firstP.data).toBe(true);
      expect(dupP.data).toBe(true);
      expect(conflictP.error?.message).toMatch(/Submission identifier already used/i);

      // Advance practising -> assignment
      expect((await serviceClient.rpc("transition_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_from_step: "practising",
        p_to_step: "assignment",
      })).error).toBeNull();

      // Practice question during assignment rejected
      const { error: stageAssignErr } = await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: practiceQ!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "2",
        p_is_correct: true,
      });
      expect(stageAssignErr?.message).toMatch(/Incorrect assessment stage/i);

      // Unauthorized child2 / nonexistent runId rejected
      const { error: unauthRunErr } = await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child2!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: assignQ1!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "4",
        p_is_correct: true,
      });
      expect(unauthRunErr?.message).toMatch(/Invalid or inactive lesson run/i);

      // 5. Incomplete assignment rejected
      const { error: incompleteErr } = await serviceClient.rpc("complete_verified_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
      });
      expect(incompleteErr?.message).toMatch(/Incomplete assignment/i);

      // 6. Authoritative server-calculated score: first chronological attempt counts (0/2 -> 1 star)
      await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: assignQ1!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "9",
        p_is_correct: false,
      });
      // Resubmission of assignQ1 as correct MUST NOT inflate Run 1 score
      await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: assignQ1!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "4",
        p_is_correct: true,
      });
      await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: assignQ2!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "9",
        p_is_correct: false,
      });

      // 7. Parallel complete_verified_lesson_run -> 1 completion event, 0/2 score, idempotent rewards
      const completeResults = await Promise.all([
        serviceClient.rpc("complete_verified_lesson_run", {
          p_child_id: child1!.id,
          p_lesson_id: mainLesson!.id,
          p_run_id: run1Id,
        }),
        serviceClient.rpc("complete_verified_lesson_run", {
          p_child_id: child1!.id,
          p_lesson_id: mainLesson!.id,
          p_run_id: run1Id,
        }),
        serviceClient.rpc("complete_verified_lesson_run", {
          p_child_id: child1!.id,
          p_lesson_id: mainLesson!.id,
          p_run_id: run1Id,
        }),
      ]);
      expect(completeResults.every((r) => !r.error)).toBe(true);
      const compRows = completeResults.map(
        (r) =>
          (
            r.data as Array<{
              out_assignment_score: number;
              out_assignment_total: number;
              out_already_completed: boolean;
            }>
          )[0]
      );
      expect(compRows.every((r) => r.out_assignment_score === 0 && r.out_assignment_total === 2)).toBe(true);
      expect(compRows.filter((r) => !r.out_already_completed)).toHaveLength(1);
      expect(compRows.filter((r) => r.out_already_completed)).toHaveLength(2);

      const { data: compEventsRun1 } = await serviceClient
        .from("learning_events")
        .select("id")
        .eq("child_id", child1!.id)
        .eq("lesson_id", mainLesson!.id)
        .eq("run_id", run1Id)
        .eq("event_type", "lesson_completed");
      expect(compEventsRun1).toHaveLength(1);

      const [rSync1, rSync2] = await Promise.all([
        syncChildRewards({ supabase: serviceClient, childId: child1!.id }),
        syncChildRewards({ supabase: serviceClient, childId: child1!.id }),
      ]);
      expect(rSync1.stars).toBe(1);
      expect(rSync2).toEqual(rSync1);

      // Read-only client fetchChildRewards succeeds for parent without any writes
      const clientRewards = await fetchChildRewards({
        supabase: p1.client,
        childId: child1!.id,
      });
      expect(clientRewards).toEqual(rSync1);

      // Completed run1Id rejected for further attempts & transitions
      const { error: afterDoneAttempt } = await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
        p_question_id: assignQ1!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "4",
        p_is_correct: true,
      });
      expect(afterDoneAttempt?.message).toMatch(/Invalid or inactive lesson run/i);

      // 8 & 9. Start Replay Run 2: stale Run 1 rejected, Run 1 attempts isolated, reused submission_id rejected
      const { data: run2Start } = await serviceClient.rpc("start_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
      });
      const run2Id = (run2Start as Array<{ out_run_id: string; out_created: boolean }>)[0].out_run_id;
      expect(run2Id).not.toBe(run1Id);

      const { error: staleCompleteErr } = await serviceClient.rpc("complete_verified_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run1Id,
      });
      expect(staleCompleteErr?.message).toMatch(/Stale lesson run/i);

      await serviceClient.rpc("transition_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run2Id,
        p_from_step: "watching",
        p_to_step: "explained",
      });
      await serviceClient.rpc("transition_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run2Id,
        p_from_step: "explained",
        p_to_step: "practising",
      });
      // Reusing subP from Run 1 in Run 2 rejected
      const { error: crossRunSubErr } = await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run2Id,
        p_question_id: practiceQ!.id,
        p_submission_id: subP,
        p_given_answer: "2",
        p_is_correct: true,
      });
      expect(crossRunSubErr?.message).toMatch(/Submission identifier already used/i);

      await serviceClient.rpc("transition_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run2Id,
        p_from_step: "practising",
        p_to_step: "assignment",
      });

      // Run 1 attempts MUST NOT satisfy Run 2 assignment
      const { error: run2IncompleteErr } = await serviceClient.rpc("complete_verified_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run2Id,
      });
      expect(run2IncompleteErr?.message).toMatch(/Incomplete assignment/i);

      // 10. Replay with SAME/WORSE score (0/2) -> +0 stars, +0 points
      await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run2Id,
        p_question_id: assignQ1!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "9",
        p_is_correct: false,
      });
      await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run2Id,
        p_question_id: assignQ2!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "9",
        p_is_correct: false,
      });
      await serviceClient.rpc("complete_verified_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run2Id,
      });
      const rSyncReplaySame = await syncChildRewards({ supabase: serviceClient, childId: child1!.id });
      expect(rSyncReplaySame.stars).toBe(1);
      expect(rSyncReplaySame.points).toBe(rSync1.points);

      // 11. Replay Run 3 improving score (2/2 -> 3 stars): earns ONLY +2 stars (+20 star pts + 30 perfect badge)
      const { data: run3Start } = await serviceClient.rpc("start_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
      });
      const run3Id = (run3Start as Array<{ out_run_id: string }>)[0].out_run_id;
      await serviceClient.rpc("transition_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run3Id,
        p_from_step: "watching",
        p_to_step: "explained",
      });
      await serviceClient.rpc("transition_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run3Id,
        p_from_step: "explained",
        p_to_step: "practising",
      });
      await serviceClient.rpc("transition_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run3Id,
        p_from_step: "practising",
        p_to_step: "assignment",
      });
      await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run3Id,
        p_question_id: assignQ1!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "4",
        p_is_correct: true,
      });
      await serviceClient.rpc("save_verified_run_attempt", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run3Id,
        p_question_id: assignQ2!.id,
        p_submission_id: crypto.randomUUID(),
        p_given_answer: "6",
        p_is_correct: true,
      });
      await serviceClient.rpc("complete_verified_lesson_run", {
        p_child_id: child1!.id,
        p_lesson_id: mainLesson!.id,
        p_run_id: run3Id,
      });
      const rSyncImproved = await syncChildRewards({ supabase: serviceClient, childId: child1!.id });
      expect(rSyncImproved.stars).toBe(3);
      expect(rSyncImproved.points).toBe(rSync1.points + 20 + 30);
      expect(rSyncImproved.badges.map((b) => b.code)).toContain("first_perfect_assignment");

      // 12. Backward compatibility with historical run_id IS NULL records
      await serviceClient.from("learning_events").insert([
        {
          child_id: child1!.id,
          lesson_id: legacyDoneLesson!.id,
          event_type: "lesson_completed",
          payload: { assignmentScore: 1, assignmentTotal: 1 },
        },
        {
          child_id: child1!.id,
          lesson_id: legacyIncompleteLesson!.id,
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "practising" },
        },
      ]);

      const { data: legacyEvents } = await p1.client
        .from("learning_events")
        .select("lesson_id, event_type, payload")
        .eq("child_id", child1!.id)
        .in("event_type", ["lesson_completed", "step_transition"]);
      const completedIds = extractCompletedLessonIds(legacyEvents ?? []);
      expect(completedIds.has(legacyDoneLesson!.id)).toBe(true);

      // Reading legacy incomplete session returns clean not_started (runId: null) without creating a run
      const legacyProgress = await fetchLessonSessionProgress(
        serviceClient,
        child1!.id,
        legacyIncompleteLesson!.id,
        [],
        []
      );
      expect(legacyProgress.runId).toBeNull();
      expect(legacyProgress.currentStep).toBe("not_started");
      const { data: legacyCreatedRuns } = await serviceClient
        .from("lesson_runs")
        .select("id")
        .eq("child_id", child1!.id)
        .eq("lesson_id", legacyIncompleteLesson!.id);
      expect(legacyCreatedRuns).toHaveLength(0);
    } finally {
      await Promise.all([
        serviceClient.from("lessons").delete().eq("id", mainLesson!.id),
        serviceClient.from("lessons").delete().eq("id", legacyDoneLesson!.id),
        serviceClient.from("lessons").delete().eq("id", legacyIncompleteLesson!.id),
      ]);
    }
  });

  it("reads canonical rewards and parent summary across the real PostgREST 1,000 row cap", async () => {
    const parent = await createTestUserClient(config, serviceClient, `ledger_pagination_${Date.now()}@test.local`, "parent", cleanupUserIds);
    await serviceClient.from("consents").insert({ parent_id: parent.userId, consent_version: "placeholder-0.1" });
    const { data: child, error: childError } = await serviceClient.from("children").insert({
      parent_id: parent.userId, first_name: "Test", avatar: "avatar_owl",
      grade_level: "grade_1", daily_time_limit_minutes: 20,
    }).select("id").single();
    expect(childError).toBeNull();
    expect(child?.id).toBeDefined();
    const total = 1_234;
    const rows = Array.from({ length: total }, (_, i) => ({
      child_id: child!.id, event_key: `synthetic-pagination:${i}`,
      event_type: "step_completed" as const, points: 2, stars: 1,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await serviceClient.from("points_ledger").insert(rows.slice(i, i + 500));
      expect(error).toBeNull();
    }
    const rewards = await fetchChildRewards({ supabase: parent.client, childId: child!.id });
    expect(rewards.points).toBe(total * 2);
    expect(rewards.stars).toBe(total);
    const dashboard = await fetchParentDashboardData({ supabase: parent.client, parentId: parent.userId });
    expect(dashboard.children).toHaveLength(1);
    expect(dashboard.children[0]).toMatchObject({ pointsTotal: total * 2, starsTotal: total });
  });


  it("serializes service-only consent grant/revocation and blocks new learning after withdrawal while preserving deletion", async () => {
    const parent = await createTestUserClient(config, serviceClient, `consent_lifecycle_${Date.now()}@test.local`, "parent", cleanupUserIds);
    const other = await createTestUserClient(config, serviceClient, `consent_other_${Date.now()}@test.local`, "parent", cleanupUserIds);
    const version = await serviceClient.rpc("current_consent_version");
    expect(version.error).toBeNull();
    expect(version.data).toBe("placeholder-0.1");
    expect((await parent.client.rpc("record_parent_consent",{p_parent_id:parent.userId})).error).not.toBeNull();
    expect((await parent.client.rpc("revoke_parent_consent",{p_parent_id:parent.userId})).error).not.toBeNull();
    const old = await serviceClient.from("consents").insert({parent_id:parent.userId,consent_version:"obsolete-fixture"});
    expect(old.error).toBeNull();
    const childInput = {parent_id:parent.userId,first_name:"ConsentTest",grade_level:"grade_1",avatar:"avatar_owl"};
    expect((await parent.client.from("children").insert(childInput)).error).not.toBeNull();

    const concurrent = await Promise.all(Array.from({length:3},()=>serviceClient.rpc("record_parent_consent",{p_parent_id:parent.userId})));
    expect(concurrent.every(r=>r.error===null)).toBe(true);
    const rows = concurrent.map(r=>(r.data as Array<{out_consent_id:string;out_already_recorded:boolean}>)[0]);
    expect(new Set(rows.map(r=>r.out_consent_id)).size).toBe(1);
    expect(rows.filter(r=>!r.out_already_recorded)).toHaveLength(1);
    expect((await serviceClient.from("consents").insert({parent_id:parent.userId,consent_version:version.data})).error).not.toBeNull();
    expect((await other.client.rpc("has_current_parent_consent",{p_parent_id:parent.userId})).data).toBe(false);

    const {data:child,error:childErr}=await parent.client.from("children").insert(childInput).select("id").single();
    expect(childErr).toBeNull();
    const lessonId="00000001-0000-0000-0000-000000000001";
    const run=await serviceClient.rpc("start_lesson_run",{p_child_id:child!.id,p_lesson_id:lessonId});
    expect(run.error).toBeNull();
    const withdrawals=await Promise.all([serviceClient.rpc("revoke_parent_consent",{p_parent_id:parent.userId}),serviceClient.rpc("revoke_parent_consent",{p_parent_id:parent.userId})]);
    expect(withdrawals.every(r=>r.error===null)).toBe(true);
    expect(withdrawals.map(r=>r.data).sort()).toEqual([0,2]);
    expect((await parent.client.rpc("has_current_parent_consent",{p_parent_id:parent.userId})).data).toBe(false);
    const history=await parent.client.from("consents").select("id,revoked_at");
    expect(history.data).toHaveLength(2);
    expect(history.data?.every(row=>Boolean(row.revoked_at))).toBe(true);
    expect((await parent.client.from("children").select("id").eq("id",child!.id).single()).error).toBeNull();
    expect((await parent.client.from("children").update({first_name:"New"}).eq("id",child!.id)).error).not.toBeNull();
    expect((await serviceClient.rpc("start_lesson_run",{p_child_id:child!.id,p_lesson_id:lessonId})).error).not.toBeNull();
    expect((await serviceClient.from("learning_events").insert({child_id:child!.id,lesson_id:lessonId,event_type:"step_transition",payload:{fromStep:"not_started",toStep:"watching"}})).error).not.toBeNull();
    expect((await serviceClient.from("points_ledger").insert({child_id:child!.id,event_key:"revoked-probe",event_type:"step_completed",points:10,stars:0})).error).not.toBeNull();

    const renewed=await serviceClient.rpc("record_parent_consent",{p_parent_id:parent.userId});
    expect(renewed.error).toBeNull();
    expect((renewed.data as Array<{out_consent_id:string}>)[0].out_consent_id).not.toBe(rows[0].out_consent_id);
    expect((await parent.client.rpc("has_current_parent_consent",{p_parent_id:parent.userId})).data).toBe(true);
    expect((await serviceClient.rpc("revoke_parent_consent",{p_parent_id:parent.userId})).data).toBe(1);
    // Withdrawal never blocks the parent's ability to erase their child's data.
    const removed=await parent.client.from("children").delete().eq("id",child!.id).select("id").single();
    expect(removed.error).toBeNull();
    expect(removed.data?.id).toBe(child!.id);
  });


  it("blocks placeholder enrollment and learning when unapproved, while retaining parent withdrawal and erasure",async()=>{
    const parent=await createTestUserClient(config,serviceClient,`launchgate_${Date.now()}@test.local`,"parent",cleanupUserIds);
    expect((await serviceClient.rpc("record_parent_consent",{p_parent_id:parent.userId})).error).toBeNull();
    const input={parent_id:parent.userId,first_name:"LaunchFixture",grade_level:"grade_1"};
    const child=await parent.client.from("children").insert(input).select("id").single();
    expect(child.error).toBeNull();
    expect((await parent.client.from("curriculum_runtime_policy").update({allow_placeholder_consent:true}).eq("singleton",true)).error).not.toBeNull();
    expect((await serviceClient.from("curriculum_runtime_policy").update({allow_placeholder_consent:false}).eq("singleton",true)).error).toBeNull();
    try{
      expect((await parent.client.rpc("consent_runtime_is_approved")).data).toBe(false);
      expect((await parent.client.rpc("has_current_parent_consent",{p_parent_id:parent.userId})).data).toBe(false);
      expect((await serviceClient.rpc("record_parent_consent",{p_parent_id:parent.userId})).error).not.toBeNull();
      expect((await serviceClient.from("consents").insert({parent_id:parent.userId,consent_version:"another-legal-draft"})).error).not.toBeNull();
      expect((await parent.client.from("children").insert(input)).error).not.toBeNull();
      expect((await serviceClient.from("children").update({first_name:"NotAllowed"}).eq("id",child.data!.id)).error).not.toBeNull();
      expect((await serviceClient.rpc("start_lesson_run",{p_child_id:child.data!.id,p_lesson_id:"00000001-0000-0000-0000-000000000001"})).error).not.toBeNull();
      expect((await parent.client.from("children").select("id").eq("id",child.data!.id).single()).error).toBeNull();
      expect((await serviceClient.rpc("revoke_parent_consent",{p_parent_id:parent.userId})).data).toBe(1);
      expect((await parent.client.from("children").delete().eq("id",child.data!.id)).error).toBeNull();
    }finally{
      expect((await serviceClient.from("curriculum_runtime_policy").update({allow_placeholder_consent:true}).eq("singleton",true)).error).toBeNull();
    }
  });

  it("recovers a completed verified lesson after browser exit, expires leases, and updates both projections atomically", async () => {
    const parent = await createTestUserClient(config, serviceClient, `durable_reconcile_${Date.now()}@test.local`, "parent", cleanupUserIds);
    expect((await serviceClient.rpc("record_parent_consent",{p_parent_id:parent.userId})).error).toBeNull();
    const {data:child,error:childError}=await parent.client.from("children").insert({parent_id:parent.userId,first_name:"QueueTest",grade_level:"grade_1",avatar:"avatar_owl"}).select("id").single();
    expect(childError).toBeNull();
    const childId=child!.id, lessonId="00000001-0000-0000-0000-000000000001";
    const started=await serviceClient.rpc("start_lesson_run",{p_child_id:childId,p_lesson_id:lessonId});
    expect(started.error).toBeNull();
    const runId=(started.data as Array<{out_run_id:string}>)[0].out_run_id;
    const transition=(from:string,to:string)=>serviceClient.rpc("transition_lesson_run",{p_child_id:childId,p_lesson_id:lessonId,p_run_id:runId,p_from_step:from,p_to_step:to});
    expect((await transition("watching","explained")).error).toBeNull();
    expect((await transition("explained","practising")).error).toBeNull();
    const questions=await serviceClient.from("questions").select("id,correct_answer,is_assignment").eq("lesson_id",lessonId).eq("status","approved");
    expect(questions.error).toBeNull();
    for(const q of (questions.data??[]).filter(q=>!q.is_assignment)) {
      expect((await serviceClient.rpc("save_verified_run_attempt",{p_child_id:childId,p_lesson_id:lessonId,p_run_id:runId,p_question_id:q.id,p_submission_id:crypto.randomUUID(),p_given_answer:q.correct_answer,p_is_correct:true})).error).toBeNull();
    }
    expect((await transition("practising","assignment")).error).toBeNull();
    for(const q of (questions.data??[]).filter(q=>q.is_assignment)) {
      expect((await serviceClient.rpc("save_verified_run_attempt",{p_child_id:childId,p_lesson_id:lessonId,p_run_id:runId,p_question_id:q.id,p_submission_id:crypto.randomUUID(),p_given_answer:q.correct_answer,p_is_correct:true})).error).toBeNull();
    }
    const completed=await serviceClient.rpc("complete_verified_lesson_run",{p_child_id:childId,p_lesson_id:lessonId,p_run_id:runId});
    expect(completed.error).toBeNull();

    // Simulate browser exit after canonical rewards were written but before
    // the projection phase: the persisted job records the remaining work.
    const initial=await serviceClient.from("child_reconciliation_jobs").select("*").eq("child_id",childId).single();
    expect(initial.error).toBeNull();
    expect(initial.data!.rewards_revision).toBeLessThan(initial.data!.revision);
    const rewarded=await syncChildRewardsAndMark({supabase:serviceClient,childId});
    expect(rewarded.stars).toBe(3);
    const pending=await serviceClient.from("child_reconciliation_jobs").select("*").eq("child_id",childId).single();
    expect(pending.data!.rewards_revision).toBe(pending.data!.revision);
    expect(pending.data!.projections_revision).toBeLessThan(pending.data!.revision);
    const ledgerBefore=await serviceClient.from("points_ledger").select("id",{count:"exact",head:true}).eq("child_id",childId);

    expect((await parent.client.rpc("claim_learning_reconciliation",{p_limit:1})).error).not.toBeNull();
    expect((await parent.client.rpc("apply_learning_projections",{p_child_id:childId,p_revision:pending.data!.revision,p_daily:[],p_objectives:[]})).error).not.toBeNull();
    expect((await parent.client.from("child_daily_summary").insert({child_id:childId,local_date:"2026-12-28",lessons_completed:99})).error).not.toBeNull();
    expect((await serviceClient.from("child_reconciliation_jobs").update({due_at:"1970-01-01T00:00:00Z"}).eq("child_id",childId)).error).toBeNull();
    const claims=await Promise.all([serviceClient.rpc("claim_learning_reconciliation",{p_limit:1}),serviceClient.rpc("claim_learning_reconciliation",{p_limit:1})]);
    expect(claims.every(c=>!c.error)).toBe(true);
    const claimed=(claims.flatMap(c=>c.data??[]) as Array<{out_child_id:string;out_token:string;out_revision:number}>);
    const mine=claimed.filter(c=>c.out_child_id===childId);
    expect(mine).toHaveLength(1);
    for(const c of claimed.filter(c=>c.out_child_id!==childId)) await serviceClient.rpc("finish_learning_reconciliation",{p_child_id:c.out_child_id,p_token:c.out_token,p_claimed_revision:c.out_revision});
    // Simulate crash by allowing first lease to expire; its release cannot
    // interfere with the replacement worker.
    await serviceClient.from("child_reconciliation_jobs").update({lease_until:"1970-01-01T00:00:00Z"}).eq("child_id",childId);
    expect((await serviceClient.rpc("finish_learning_reconciliation",{p_child_id:childId,p_token:mine[0].out_token,p_claimed_revision:mine[0].out_revision})).data).toBe(false);
    const result=await runLearningReconciliation({supabase:serviceClient,limit:1});
    expect(result).toMatchObject({claimed:1,processed:1,failed:0});
    const synchronized=await serviceClient.from("child_reconciliation_jobs").select("*").eq("child_id",childId).single();
    expect(synchronized.data!.rewards_revision).toBe(synchronized.data!.revision);
    expect(synchronized.data!.projections_revision).toBe(synchronized.data!.revision);
    expect(synchronized.data!.lease_token).toBeNull();
    const ledgerAfter=await serviceClient.from("points_ledger").select("id",{count:"exact",head:true}).eq("child_id",childId);
    expect(ledgerAfter.count).toBe(ledgerBefore.count);
    expect((await fetchChildRewards({supabase:parent.client,childId})).stars).toBe(rewarded.stars);
    const beforeRows=await parent.client.from("child_daily_summary").select("local_date,lessons_completed").eq("child_id",childId);
    expect(beforeRows.data?.some(r=>r.lessons_completed===1)).toBe(true);

    // Transaction rollback: daily upsert is valid, then invalid objective FK
    // fails; neither stale deletion nor part of the new summary may persist.
    const badSnapshot=await serviceClient.rpc("apply_learning_projections",{
      p_child_id:childId,p_revision:synchronized.data!.revision,
      p_daily:[{local_date:"2000-01-01",lessons_completed:7,active_minutes:1,questions_answered:0,correct_count:0}],
      p_objectives:[{objective_id:crypto.randomUUID(),subject_code:"mathematics",mastery_status:"learning",attempts_count:0,recent_attempts_count:0,recent_correct_count:0,last_attempted_at:null}],
    });
    expect(badSnapshot.error).not.toBeNull();
    expect((await parent.client.from("child_daily_summary").select("local_date,lessons_completed").eq("child_id",childId)).data).toEqual(beforeRows.data);
    // A new timezone input invalidates earlier snapshots and stops stale deletes.
    expect((await parent.client.from("parents").update({timezone:"America/New_York"}).eq("id",parent.userId)).error).toBeNull();
    expect((await serviceClient.rpc("apply_learning_projections",{p_child_id:childId,p_revision:synchronized.data!.revision,p_daily:[],p_objectives:[]})).error).not.toBeNull();
    expect((await parent.client.from("child_daily_summary").select("local_date,lessons_completed").eq("child_id",childId)).data).toEqual(beforeRows.data);

    // Withdrawn learners cannot be selected by the background processor.
    expect((await serviceClient.rpc("revoke_parent_consent",{p_parent_id:parent.userId})).error).toBeNull();
    await serviceClient.from("child_reconciliation_jobs").update({due_at:"1970-01-01T00:00:00Z"}).eq("child_id",childId);
    const skipped=await serviceClient.rpc("claim_learning_reconciliation",{p_limit:1});
    expect(skipped.error).toBeNull();
    expect((skipped.data??[]).some((c:{out_child_id:string})=>c.out_child_id===childId)).toBe(false);
  }, 30000);


  it("issues opaque learner credentials bound to an authenticated parent session, rotates and revokes safely",async()=>{
    const {createLearnerToken,learnerTokenHash,issueLearnerCredential,resolveLearnerCredential,revokeLearnerCredential,resolveLearnerExitIdentity,consumeLearnerExit}=await import("../src/lib/supabase/learner-credential");
    const a=await createTestUserClient(config,serviceClient,`learner_a_${Date.now()}@test.local`,"parent",cleanupUserIds);
    const b=await createTestUserClient(config,serviceClient,`learner_b_${Date.now()}@test.local`,"parent",cleanupUserIds);
    for(const p of [a,b])expect((await serviceClient.rpc("record_parent_consent",{p_parent_id:p.userId})).error).toBeNull();
    const childA=await a.client.from("children").insert({parent_id:a.userId,first_name:"CredentialA",grade_level:"grade_1"}).select("id").single();
    const childB=await b.client.from("children").insert({parent_id:b.userId,first_name:"CredentialB",grade_level:"grade_1"}).select("id").single();
    expect(childA.error).toBeNull();expect(childB.error).toBeNull();
    const {data:sessionA}=await a.client.auth.getSession();
    const {data:sessionB}=await b.client.auth.getSession();
    const sessionId=(token:string)=>JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8")).session_id as string;
    const idA=sessionId(sessionA.session!.access_token),idB=sessionId(sessionB.session!.access_token);
    const args={p_parent_id:a.userId,p_child_id:childA.data!.id,p_auth_session_id:idA,p_token_hash:learnerTokenHash(createLearnerToken())};
    expect((await a.client.rpc("issue_learner_credential",args)).error).not.toBeNull();
    expect((await a.client.from("learner_credentials").select("*")).error).not.toBeNull();
    expect((await serviceClient.rpc("issue_learner_credential",{...args,p_child_id:childB.data!.id})).error).not.toBeNull();
    expect((await serviceClient.rpc("issue_learner_credential",{...args,p_auth_session_id:idB})).error).not.toBeNull();
    const first=await issueLearnerCredential(serviceClient,{parentId:a.userId,childId:childA.data!.id,verifiedAuthSessionId:idA});
    expect(first).not.toBeNull();
    expect(await resolveLearnerCredential(serviceClient,first!.token)).toMatchObject({parentId:a.userId,childId:childA.data!.id});
    expect((await a.client.rpc("parent_auth_session_is_locked")).data).toBe(true);
    expect((await b.client.rpc("parent_auth_session_is_locked")).data).toBe(false);
    expect((await a.client.rpc("resolve_learner_credential",{p_token_hash:learnerTokenHash(first!.token)})).error).not.toBeNull();
    const stored=await serviceClient.from("learner_credentials").select("token_hash").eq("child_id",childA.data!.id).single();
    expect(stored.data?.token_hash).toBe(learnerTokenHash(first!.token));
    expect(stored.data?.token_hash).not.toBe(first!.token);
    const second=await issueLearnerCredential(serviceClient,{parentId:a.userId,childId:childA.data!.id,verifiedAuthSessionId:idA});
    expect(second).not.toBeNull();expect(second!.token).not.toBe(first!.token);
    expect(await resolveLearnerCredential(serviceClient,first!.token)).toBeNull();
    expect(await resolveLearnerCredential(serviceClient,second!.token)).not.toBeNull();
    // Revoke and renew consent: old bound token must never reactivate.
    expect((await serviceClient.rpc("revoke_parent_consent",{p_parent_id:a.userId})).error).toBeNull();
    expect(await resolveLearnerCredential(serviceClient,second!.token)).toBeNull();
    expect(await resolveLearnerExitIdentity(serviceClient,second!.token)).toMatchObject({parentId:a.userId});
    expect((await a.client.rpc("resolve_learner_exit_identity",{p_token_hash:learnerTokenHash(second!.token)})).error).not.toBeNull();
    expect((await serviceClient.rpc("record_parent_consent",{p_parent_id:a.userId})).error).toBeNull();
    expect(await resolveLearnerCredential(serviceClient,second!.token)).toBeNull();
    const third=await issueLearnerCredential(serviceClient,{parentId:a.userId,childId:childA.data!.id,verifiedAuthSessionId:idA});
    expect(third).not.toBeNull();
    expect(await consumeLearnerExit(serviceClient,third!.token)).toBe(true);
    expect(await consumeLearnerExit(serviceClient,third!.token)).toBe(false);
    expect(await resolveLearnerExitIdentity(serviceClient,third!.token)).toBeNull();
    expect(await resolveLearnerCredential(serviceClient,third!.token)).toBeNull();
    const expired=await issueLearnerCredential(serviceClient,{parentId:a.userId,childId:childA.data!.id,verifiedAuthSessionId:idA});
    expect(expired).not.toBeNull();
    const past=new Date(Date.now()-1000).toISOString(),issued=new Date(Date.now()-3600_000).toISOString();
    expect((await serviceClient.from("learner_credentials").update({issued_at:issued,expires_at:past}).eq("token_hash",learnerTokenHash(expired!.token))).error).toBeNull();
    expect(await resolveLearnerCredential(serviceClient,expired!.token)).toBeNull();
    expect((await serviceClient.rpc("purge_expired_learner_credentials")).error).toBeNull();
    expect((await a.client.rpc("parent_auth_session_is_locked")).data).toBe(true);
    expect((await a.client.from("children").delete().eq("id",childA.data!.id)).error).toBeNull();
    expect((await serviceClient.from("learner_credentials").select("token_hash").eq("child_id",childA.data!.id)).data).toHaveLength(0);
    expect((await a.client.rpc("parent_auth_session_is_locked")).data).toBe(true);
  },30000);

  it("strict learner lock denies the old signed parent JWT directly in PostgREST without denying a fresh Auth session",async()=>{
    const {issueLearnerCredential,resolveLearnerCredential,revokeLearnerCredential}=await import("../src/lib/supabase/learner-credential");
    const email=`locked_admin_${Date.now()}@test.local`;
    const a=await createTestUserClient(config,serviceClient,email,"admin",cleanupUserIds);
    const b=await createTestUserClient(config,serviceClient,`unlocked_parent_${Date.now()}@test.local`,"parent",cleanupUserIds);
    for(const p of [a,b])expect((await serviceClient.rpc("record_parent_consent",{p_parent_id:p.userId})).error).toBeNull();
    const child=await a.client.from("children").insert({parent_id:a.userId,first_name:"LockFixture",grade_level:"grade_1"}).select("id").single();
    expect(child.error).toBeNull();
    const {data:session}=await a.client.auth.getSession();
    const id=JSON.parse(Buffer.from(session.session!.access_token.split(".")[1],"base64url").toString("utf8")).session_id as string;
    const token=await issueLearnerCredential(serviceClient,{parentId:a.userId,childId:child.data!.id,verifiedAuthSessionId:id});
    expect(token).not.toBeNull();
    expect((await a.client.rpc("is_admin")).data).toBe(true); // default off
    expect((await serviceClient.from("curriculum_runtime_policy").update({enforce_learner_session_locks:true}).eq("singleton",true)).error).toBeNull();
    try{
      expect((await a.client.rpc("parent_session_data_access_allowed")).data).toBe(false);
      expect((await a.client.rpc("is_admin")).data).toBe(false);
      expect((await b.client.rpc("parent_session_data_access_allowed")).data).toBe(true);
      for(const table of ["parents","children","consents","lessons","questions","lesson_runs","attempts","learning_events","points_ledger","tutor_sessions"]){
        const read=await a.client.from(table).select("*").limit(1);
        expect(read.data??[],table).toHaveLength(0);
      }
      expect((await a.client.from("children").update({first_name:"Blocked"}).eq("id",child.data!.id).select("id")).data??[]).toHaveLength(0);
      expect((await a.client.from("children").delete().eq("id",child.data!.id).select("id")).data??[]).toHaveLength(0);
      expect((await serviceClient.from("children").select("first_name").eq("id",child.data!.id).single()).data?.first_name).toBe("LockFixture");
      expect(await resolveLearnerCredential(serviceClient,token!.token)).toMatchObject({childId:child.data!.id});
      expect(await revokeLearnerCredential(serviceClient,token!.token)).toBe(true);
      expect((await a.client.rpc("parent_session_data_access_allowed")).data).toBe(false);
      const fresh=createClient<Database>(config.url,config.anonKey,{auth:{persistSession:false}});
      expect((await fresh.auth.signInWithPassword({email,password:"TestPassword123!"})).error).toBeNull();
      expect((await fresh.rpc("parent_session_data_access_allowed")).data).toBe(true);
      expect((await fresh.rpc("is_admin")).data).toBe(true);
      expect((await fresh.from("children").select("id").eq("id",child.data!.id).single()).data?.id).toBe(child.data!.id);
      // A fresh password session does not release the stale token's lock.
      expect((await a.client.rpc("parent_session_data_access_allowed")).data).toBe(false);
    }finally{
      expect((await serviceClient.from("curriculum_runtime_policy").update({enforce_learner_session_locks:false}).eq("singleton",true)).error).toBeNull();
    }
  },30000);

  it("publishes only the exact reviewed draft, preserves immutable historical versions and hides unreviewed content", async () => {
    const admin = await createTestUserClient(config,serviceClient,`publication_admin_${Date.now()}@test.local`,"admin",cleanupUserIds);
    const parent = await createTestUserClient(config,serviceClient,`publication_parent_${Date.now()}@test.local`,"parent",cleanupUserIds);
    expect((await serviceClient.rpc("record_parent_consent",{p_parent_id:parent.userId})).error).toBeNull();
    const child = await parent.client.from("children").insert({parent_id:parent.userId,first_name:"DraftTest",grade_level:"grade_1"}).select("id").single();
    expect(child.error).toBeNull();
    const topicId="d0000000-0000-0000-0000-000000000001";
    const key="synthetic-pilot-publication";
    const payload={title:"Synthetic review fixture",shortExplanation:"This isolated test uses only synthetic questions.",orderIndex:99,
      objectives:[{key:"obj-a",description:"Identify a synthetic number"},{key:"obj-b",description:"Compare synthetic numbers"}],
      questions:Array.from({length:10},(_,i)=>({objectiveKey:i%2?"obj-a":"obj-b",isAssignment:i>=5,orderIndex:i%5+1,
        prompt:`Synthetic question ${i+1}: enter ${i+1}.`,type:"number_entry",options:[],correctAnswer:String(i+1),explanation:"This is an isolated test question."})),
      videos:[
        {youtubeId:"CI-test0001",channelId:"UC0000000000000000000000",channelTitle:"Synthetic channel",title:"Synthetic primary fixture",durationSeconds:120,madeForKids:true,embeddable:true,hasCaptions:true,humanReviewed:true,reviewEvidence:"Synthetic CI evidence only, not a real video approval."},
        {youtubeId:"CI-test0002",channelId:"UC0000000000000000000000",channelTitle:"Synthetic channel",title:"Synthetic backup fixture",durationSeconds:120,madeForKids:true,embeddable:true,hasCaptions:true,humanReviewed:true,reviewEvidence:"Synthetic CI backup only, never used for playback."}
      ]};
    const incomplete={...payload,questions:[],videos:[]};
    const saveArgs={p_admin_id:admin.userId,p_draft_id:null,p_content_key:key,p_version:1,p_topic_id:topicId,p_expected_revision:0,p_payload:incomplete};
    expect((await parent.client.rpc("save_curriculum_draft",saveArgs)).error).not.toBeNull();
    expect((await admin.client.rpc("save_curriculum_draft",saveArgs)).error).not.toBeNull();
    expect((await admin.client.from("curriculum_drafts").select("id")).error).not.toBeNull();
    const saved=await serviceClient.rpc("save_curriculum_draft",saveArgs);
    expect(saved.error).toBeNull();
    const draft=Array.isArray(saved.data)?saved.data[0]:saved.data;
    expect(draft.status).toBe("draft");
    const args={p_admin_id:admin.userId,p_draft_id:draft.id,p_expected_revision:1};
    expect((await serviceClient.rpc("review_curriculum_draft",{...args,p_review_note:"Synthetic incomplete review"})).error).not.toBeNull();
    expect((await serviceClient.rpc("publish_curriculum_draft",args)).error).not.toBeNull();
    expect((await serviceClient.from("lessons").select("id").eq("source_draft_id",draft.id)).data).toHaveLength(0);

    // Drafts and legacy content are not visible through either RLS or the
    // service-role learner loader in a hosted-policy simulation.
    const directDraft=await admin.client.from("lessons").insert({topic_id:topicId,title:"Hidden synthetic draft",short_explanation:"Never publish directly."}).select("id").single();
    expect(directDraft.error).toBeNull();
    expect((await parent.client.from("lessons").select("id").eq("id",directDraft.data!.id)).data).toHaveLength(0);
    expect(await fetchLessonBundle(serviceClient,directDraft.data!.id)).toBeNull();
    expect(await loadPublishedTutorGrounding({supabase:serviceClient,lessonId:directDraft.data!.id,topicId,mode:"example"})).toBeNull();
    expect((await serviceClient.rpc("start_lesson_run",{p_child_id:child.data!.id,p_lesson_id:directDraft.data!.id})).error).not.toBeNull();
    expect((await admin.client.from("lessons").insert({topic_id:topicId,title:"Forged publication",short_explanation:"Not reviewed.",publication_state:"published"})).error).not.toBeNull();

    const edited=await serviceClient.rpc("save_curriculum_draft",{...saveArgs,p_draft_id:draft.id,p_expected_revision:1,p_payload:payload});
    expect(edited.error).toBeNull();
    const revised=Array.isArray(edited.data)?edited.data[0]:edited.data;
    expect(revised.revision).toBe(2);
    expect((await serviceClient.rpc("review_curriculum_draft",{...args,p_review_note:"Stale revision"})).error).not.toBeNull();
    const reviewArgs={...args,p_expected_revision:2,p_review_note:"Synthetic educator and media attestation only."};
    expect((await serviceClient.rpc("review_curriculum_draft",reviewArgs)).error).toBeNull();
    // Saving an edit resets exact revision review.
    const editAgain=await serviceClient.rpc("save_curriculum_draft",{...saveArgs,p_draft_id:draft.id,p_expected_revision:2,p_payload:payload});
    expect(editAgain.error).toBeNull();
    expect((await serviceClient.rpc("publish_curriculum_draft",{...args,p_expected_revision:2})).error).not.toBeNull();
    expect((await serviceClient.rpc("publish_curriculum_draft",{...args,p_expected_revision:3})).error).not.toBeNull();
    expect((await serviceClient.rpc("review_curriculum_draft",{...reviewArgs,p_expected_revision:3})).error).toBeNull();
    const pub=await serviceClient.rpc("publish_curriculum_draft",{...args,p_expected_revision:3});
    expect(pub.error).toBeNull();
    const lessonId=pub.data as string;
    expect((await serviceClient.rpc("publish_curriculum_draft",{...args,p_expected_revision:3})).data).toBe(lessonId);
    const bundle=await fetchLessonBundle(serviceClient,lessonId);
    expect(bundle?.practiceQuestions).toHaveLength(5);
    expect(bundle?.assignmentQuestions).toHaveLength(5);
    expect(bundle?.objectives).toHaveLength(2);
    const context=await loadPublishedTutorGrounding({supabase:serviceClient,lessonId,topicId,mode:"explain_simply"});
    expect(context).not.toBeNull();
    // Real disposable DB answer-bank lifecycle: unapproved, stale, revoked,
    // and legacy/retired content cannot cross the learner boundary.
    const bankArgs={p_admin_id:admin.userId,p_lesson_id:lessonId,p_lesson_version:context!.version,
      p_mode:"explain_simply",p_expected_revision:0,p_source_fingerprint:context!.grounding.fingerprint,
      p_action:"save",p_reply:"Identify a synthetic number.",p_note:null};
    expect((await admin.client.rpc("mutate_reviewed_tutor_answer",bankArgs)).error).not.toBeNull();
    expect((await parent.client.from("reviewed_tutor_answers").select("*")).error).not.toBeNull();
    expect((await admin.client.from("reviewed_tutor_answers").select("*")).error).not.toBeNull();
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",{...bankArgs,p_admin_id:parent.userId})).error).not.toBeNull();
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",{...bankArgs,p_lesson_id:directDraft.data!.id})).error).not.toBeNull();
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",bankArgs)).error).toBeNull();
    expect(await retrieveReviewedAnswer({supabase:serviceClient,lessonId,mode:"explain_simply",source:context!})).toBeNull();
    const approve={...bankArgs,p_action:"approve",p_expected_revision:1,p_reply:null,p_note:"Synthetic educator fixture review only."};
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",{...approve,p_expected_revision:0})).error).not.toBeNull();
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",{...approve,p_source_fingerprint:"b".repeat(32)})).error).not.toBeNull();
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",approve)).error).toBeNull();
    expect(await retrieveReviewedAnswer({supabase:serviceClient,lessonId,mode:"explain_simply",source:context!})).toBe(bankArgs.p_reply);
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",{...bankArgs,p_expected_revision:1})).error).not.toBeNull();
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",{...approve,p_action:"revoke",p_note:"Synthetic answer withdrawal."})).error).toBeNull();
    expect(await retrieveReviewedAnswer({supabase:serviceClient,lessonId,mode:"explain_simply",source:context!})).toBeNull();
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",{...bankArgs,p_expected_revision:1})).error).toBeNull();
    expect(await retrieveReviewedAnswer({supabase:serviceClient,lessonId,mode:"explain_simply",source:context!})).toBeNull();
    expect((await serviceClient.rpc("mutate_reviewed_tutor_answer",{...approve,p_expected_revision:2})).error).toBeNull();
    expect(await retrieveReviewedAnswer({supabase:serviceClient,lessonId,mode:"explain_simply",source:context!})).toBe(bankArgs.p_reply);
    const dry=await runDryTutorEvalCase({id:"synthetic-grounding",label:"Published synthetic source",mode:"explain_simply",hintLevel:0,provider:"stub",
      lessonContext:{gradeBand:"grade_1",subject:"mathematics",lessonTitle:context!.title,lessonExplanation:context!.explanation,
        objectiveDescriptions:context!.objectives,currentQuestionText:null,grounding:context!.grounding}});
    expect(dry.provider).toBe("stub");
    expect(dry.promptVersion).toBe("tutor-rag-v2");
    expect(dry.sanitizedPayload?.approvedExcerpts?.length).toBeGreaterThan(0);
    expect(JSON.stringify(dry.sanitizedPayload)).not.toContain("Synthetic question 1:");
    expect(JSON.stringify(dry.sanitizedPayload)).not.toContain(lessonId);
    expect((await parent.client.from("questions").select("correct_answer").eq("lesson_id",lessonId)).data??[]).toHaveLength(0);
    expect((await admin.client.from("questions").update({correct_answer:"999"}).eq("lesson_id",lessonId)).error).not.toBeNull();
    expect((await serviceClient.from("lessons").delete().eq("id",lessonId)).error).not.toBeNull();

    // Isolated CI simulates hosted policy without deleting fixtures.
    expect((await serviceClient.from("curriculum_runtime_policy").update({allow_legacy_preview:false}).eq("singleton",true)).error).toBeNull();
    try{
      expect(await fetchLessonBundle(serviceClient,"00000001-0000-0000-0000-000000000001")).toBeNull();
      expect((await parent.client.from("lessons").select("id").eq("id","00000001-0000-0000-0000-000000000001")).data).toHaveLength(0);
      expect(await fetchLessonBundle(serviceClient,lessonId)).not.toBeNull();
    }finally{
      await serviceClient.from("curriculum_runtime_policy").update({allow_legacy_preview:true}).eq("singleton",true);
    }

    const run=await serviceClient.rpc("start_lesson_run",{p_child_id:child.data!.id,p_lesson_id:lessonId});
    expect(run.error).toBeNull();
    const runId=(run.data as Array<{out_run_id:string}>)[0].out_run_id;
    // Synthetic cross-family concurrent admissions. No provider call, API key,
    // actual model, spend or real child data is used in this database test.
    const secondParent=await createTestUserClient(config,serviceClient,`budget_parent_${Date.now()}@test.local`,"parent",cleanupUserIds);
    expect((await serviceClient.rpc("record_parent_consent",{p_parent_id:secondParent.userId})).error).toBeNull();
    const secondChild=await secondParent.client.from("children").insert({parent_id:secondParent.userId,first_name:"BudgetTest",grade_level:"grade_1"}).select("id").single();
    expect(secondChild.error).toBeNull();
    const secondRun=await serviceClient.rpc("start_lesson_run",{p_child_id:secondChild.data!.id,p_lesson_id:lessonId});
    expect(secondRun.error).toBeNull();
    const secondRunId=(secondRun.data as Array<{out_run_id:string}>)[0].out_run_id;
    const firstBudgetArgs={p_child_id:child.data!.id,p_lesson_id:lessonId,p_provider:"gemini",p_daily_cap:0.01,p_reserve:0.01,p_daily_limit:20,p_minute_limit:1};
    expect((await serviceClient.rpc("reserve_grounded_tutor_budget",firstBudgetArgs)).data).toBe("unavailable");
    expect((await serviceClient.from("lesson_runs").update({current_step:"explained"}).in("id",[runId,secondRunId])).error).toBeNull();
    const day=new Date().toISOString().slice(0,10);
    const used=await serviceClient.from("usage_costs").select("cost").eq("provider","gemini").eq("date",day);
    const before=await serviceClient.from("tutor_provider_reservations").select("reserved_usd,requests").eq("provider","gemini").eq("quota_date",day).maybeSingle();
    expect(used.error).toBeNull();expect(before.error).toBeNull();
    const baseline=(used.data??[]).reduce((sum,row)=>sum+Number(row.cost),0)+Number(before.data?.reserved_usd??0);
    const oneReservation={...firstBudgetArgs,p_daily_cap:Number((baseline+0.01).toFixed(6))};
    const otherReservation={...oneReservation,p_child_id:secondChild.data!.id};
    expect((await parent.client.rpc("reserve_grounded_tutor_budget",oneReservation)).error).not.toBeNull();
    expect((await admin.client.from("tutor_provider_reservations").select("*")).error).not.toBeNull();
    const both=await Promise.all([serviceClient.rpc("reserve_grounded_tutor_budget",oneReservation),serviceClient.rpc("reserve_grounded_tutor_budget",otherReservation)]);
    expect(both.every(r=>!r.error)).toBe(true);
    expect(both.map(r=>r.data).sort()).toEqual(["admitted","provider_spend_cap"]);
    const winner=both[0].data==="admitted"?oneReservation:otherReservation;
    expect((await serviceClient.rpc("reserve_grounded_tutor_budget",winner)).data).toBe("rate_limit");
    const after=await serviceClient.from("tutor_provider_reservations").select("reserved_usd,requests").eq("provider","gemini").eq("quota_date",day).single();
    expect(Number(after.data?.reserved_usd)).toBeCloseTo(Number(before.data?.reserved_usd??0)+0.01,6);
    expect(Number(after.data?.requests)).toBe(Number(before.data?.requests??0)+1);
    // Reserve with another provider then check withdrawal and erasure.
    expect((await serviceClient.rpc("reserve_grounded_tutor_budget",{...otherReservation,p_provider:"openai",p_daily_cap:100,p_minute_limit:6})).data).toBe("admitted");
    expect((await serviceClient.rpc("revoke_parent_consent",{p_parent_id:secondParent.userId})).error).toBeNull();
    expect((await serviceClient.rpc("reserve_grounded_tutor_budget",{...otherReservation,p_provider:"openai",p_daily_cap:100,p_minute_limit:6})).data).toBe("unavailable");
    expect((await secondParent.client.from("children").delete().eq("id",secondChild.data!.id)).error).toBeNull();
    expect((await serviceClient.from("child_tutor_admission").select("child_id").eq("child_id",secondChild.data!.id)).data).toHaveLength(0);
    expect((await serviceClient.from("tutor_provider_reservations").select("requests").eq("provider","openai").eq("quota_date",day).single()).data?.requests).toBeGreaterThan(0);
    const retireArgs={...args,p_expected_revision:3,p_note:"Synthetic version retirement proof."};
    expect((await serviceClient.rpc("retire_curriculum_draft",retireArgs)).error).not.toBeNull();
    expect((await serviceClient.from("lesson_runs").update({status:"abandoned"}).eq("id",runId)).error).toBeNull();
    expect((await serviceClient.rpc("retire_curriculum_draft",retireArgs)).error).toBeNull();
    expect(await fetchLessonBundle(serviceClient,lessonId)).toBeNull();
    expect(await loadPublishedTutorGrounding({supabase:serviceClient,lessonId,topicId,mode:"example"})).toBeNull();
    expect((await serviceClient.rpc("start_lesson_run",{p_child_id:child.data!.id,p_lesson_id:lessonId})).error).not.toBeNull();
    expect((await parent.client.from("lesson_runs").select("id").eq("id",runId).single()).data?.id).toBe(runId);
    expect((await serviceClient.from("questions").select("id",{count:"exact",head:true}).eq("lesson_id",lessonId)).count).toBe(10);
    const v2=await serviceClient.rpc("save_curriculum_draft",{...saveArgs,p_version:2,p_payload:payload});
    expect(v2.error).toBeNull();
    const second=Array.isArray(v2.data)?v2.data[0]:v2.data;
    expect((await serviceClient.rpc("review_curriculum_draft",{...reviewArgs,p_draft_id:second.id,p_expected_revision:1})).error).toBeNull();
    const published2=await serviceClient.rpc("publish_curriculum_draft",{...args,p_draft_id:second.id,p_expected_revision:1});
    expect(published2.error).toBeNull();
    expect(published2.data).not.toBe(lessonId);
    expect((await serviceClient.from("lessons").select("publication_state").eq("id",lessonId).single()).data?.publication_state).toBe("retired");
    // Preserve immutable test history but retire the second synthetic version
    // so the independent browser journey sees only its intended seed lessons.
    expect((await serviceClient.rpc("retire_curriculum_draft",{p_admin_id:admin.userId,p_draft_id:second.id,p_expected_revision:1,p_note:"CI fixture cleanup keeps history."})).error).toBeNull();
  },30000);

});
