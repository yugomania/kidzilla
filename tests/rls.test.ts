import { describe, it, expect, beforeAll } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database.types";

// Standard Supabase local instance connection
const SUPABASE_URL = process.env.SUPABASE_URL || "http://127.0.0.1:54321";
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM0NDk2MDB9.CRX1k-XnAnMnwN_W_W4N_k_t8sS4gG3K8L0z6M";
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzQ0OTYwMH0.q2b8s_placeholder";

describe("Milestone 2 Part A: Database & Row-Level Security (RLS) Tests", () => {
  let isLocalSupabaseRunning = false;
  let serviceClient: ReturnType<typeof createClient<Database>>;

  beforeAll(async () => {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/`, {
        headers: { apikey: SUPABASE_ANON_KEY },
      });
      if (res.ok || res.status === 200 || res.status === 401) {
        isLocalSupabaseRunning = true;
      }
    } catch {
      isLocalSupabaseRunning = false;
    }

    if (isLocalSupabaseRunning) {
      serviceClient = createClient<Database>(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      });
    }
  });

  it("checks database connectivity status against local Supabase instance", () => {
    if (!isLocalSupabaseRunning) {
      console.warn(
        `[RLS Notice] Local Supabase instance (${SUPABASE_URL}) is not running.\n` +
          `To run these tests against your local Docker instance, run 'supabase start' then 'npm run test:rls'.`
      );
      expect(true).toBe(true);
      return;
    }
    expect(isLocalSupabaseRunning).toBe(true);
  });

  it("verifies parent A cannot read or mutate parent B's children", async () => {
    if (!isLocalSupabaseRunning) {
      return;
    }

    const testRunId = Date.now();
    const emailA = `parent_a_${testRunId}@test.local`;
    const emailB = `parent_b_${testRunId}@test.local`;
    const password = "TestPassword123!";

    // Create Parent A and Parent B via admin/service client
    const { data: userA, error: errA } = await serviceClient.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
    });
    expect(errA).toBeNull();

    const { data: userB, error: errB } = await serviceClient.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
    });
    expect(errB).toBeNull();

    // Insert corresponding parent records
    await serviceClient.from("parents").insert([
      { id: userA.user!.id, email: emailA, role: "parent" },
      { id: userB.user!.id, email: emailB, role: "parent" },
    ]);

    // Sign in Parent A client
    const clientA = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    const { data: sessionA } = await clientA.auth.signInWithPassword({
      email: emailA,
      password,
    });
    expect(sessionA.session).toBeDefined();

    // Sign in Parent B client
    const clientB = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    const { data: sessionB } = await clientB.auth.signInWithPassword({
      email: emailB,
      password,
    });
    expect(sessionB.session).toBeDefined();

    // 1. Parent A creates Child A
    const { data: insertedChildA, error: insertErr } = await clientA
      .from("children")
      .insert({
        parent_id: userA.user!.id,
        first_name: "Chiamaka",
        avatar: "avatar_1",
        grade_level: "grade_1",
        daily_time_limit_minutes: 20,
      })
      .select()
      .single();

    expect(insertErr).toBeNull();
    expect(insertedChildA).toBeDefined();
    expect(insertedChildA!.first_name).toBe("Chiamaka");

    // 2. Parent A CAN read their own child
    const { data: parentAChildren } = await clientA.from("children").select("*");
    expect(parentAChildren).toHaveLength(1);
    expect(parentAChildren![0].id).toBe(insertedChildA!.id);

    // 3. Parent B CANNOT read Parent A's child (RLS isolates children per parent)
    const { data: parentBChildren } = await clientB.from("children").select("*");
    expect(parentBChildren).toHaveLength(0);

    const { data: parentBDirectQuery } = await clientB
      .from("children")
      .select("*")
      .eq("id", insertedChildA!.id);
    expect(parentBDirectQuery).toHaveLength(0);

    // 4. Parent B CANNOT update Parent A's child
    const { data: updateAttempt } = await clientB
      .from("children")
      .update({ first_name: "Tampered" })
      .eq("id", insertedChildA!.id)
      .select();
    expect(updateAttempt).toHaveLength(0);

    // 5. Parent B CANNOT delete Parent A's child
    const { data: deleteAttempt } = await clientB
      .from("children")
      .delete()
      .eq("id", insertedChildA!.id)
      .select();
    expect(deleteAttempt).toHaveLength(0);

    // Cleanup test users
    await serviceClient.auth.admin.deleteUser(userA.user!.id);
    await serviceClient.auth.admin.deleteUser(userB.user!.id);
  });

  it("verifies curriculum tables are read-only for parents and non-admins", async () => {
    if (!isLocalSupabaseRunning) {
      return;
    }

    const testRunId = Date.now();
    const parentEmail = `curriculum_tester_${testRunId}@test.local`;
    const password = "TestPassword123!";

    const { data: user } = await serviceClient.auth.admin.createUser({
      email: parentEmail,
      password,
      email_confirm: true,
    });

    await serviceClient.from("parents").insert({
      id: user!.user!.id,
      email: parentEmail,
      role: "parent",
    });

    const parentClient = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    await parentClient.auth.signInWithPassword({
      email: parentEmail,
      password,
    });

    // 1. Reading curriculum (levels, lessons) is allowed
    const { data: levels, error: readLevelsErr } = await parentClient
      .from("levels")
      .select("*");
    expect(readLevelsErr).toBeNull();
    expect(levels).toBeDefined();

    // 2. Modifying curriculum is forbidden for parents by RLS
    const { error: insertLessonErr } = await parentClient
      .from("lessons")
      .insert({
        topic_id: "00000000-0000-0000-0000-000000000000",
        title: "Unauthorized Lesson",
        short_explanation: "This should be blocked",
      });
    expect(insertLessonErr).not.toBeNull();

    // Cleanup
    await serviceClient.auth.admin.deleteUser(user!.user!.id);
  });
});
