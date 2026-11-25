import { NextResponse, type NextRequest } from "next/server";
import { createClient as createSupabaseServiceClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

export function sanitizeServerError(err: unknown): string {
  const raw = err instanceof Error ? err.message : "Unexpected server error";
  const key = process.env.YOUTUBE_API_KEY;
  let cleaned = raw.replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]");
  if (key && key.length > 0) {
    cleaned = cleaned.split(key).join("[REDACTED]");
  }
  return cleaned;
}

export async function requireAdminApiClient(): Promise<
  | { ok: true; supabase: SupabaseClient<Database>; userId: string }
  | { ok: false; response: NextResponse }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const { data: parentRow } = await supabase
    .from("parents")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (parentRow?.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: admin role required" },
        { status: 403 }
      ),
    };
  }

  return { ok: true, supabase, userId: user.id };
}

export async function requireSchedulerOrAdminClient(request: NextRequest): Promise<
  | { ok: true; supabase: SupabaseClient<Database> }
  | { ok: false; response: NextResponse }
> {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Server Supabase credentials not configured" },
          { status: 500 }
        ),
      };
    }
    return {
      ok: true,
      supabase: createSupabaseServiceClient<Database>(url, serviceKey, {
        auth: { persistSession: false },
      }),
    };
  }

  const adminAuth = await requireAdminApiClient();
  if (!adminAuth.ok) return adminAuth;
  return { ok: true, supabase: adminAuth.supabase };
}
