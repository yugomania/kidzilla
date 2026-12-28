import { NextResponse, type NextRequest } from "next/server";
import { requireUnlockedParentClient } from "@/lib/supabase/admin-auth";
import { reauthenticateParent } from "@/lib/supabase/parent-reauth";
import { isSameOriginMutation } from "@/lib/request-origin";
import { CURRENT_CONSENT_VERSION, MAX_PASSWORD_LENGTH } from "@/modules/identity";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function readCurrentConsent(auth: Extract<Awaited<ReturnType<typeof requireUnlockedParentClient>>, { ok: true }>) {
  // Current schema has no persisted revocation column. Check only the current
  // version and fail closed on lookup failure; the DB lifecycle is separate.
  const { data, error } = await auth.supabase.from("consents")
    .select("id, consent_version")
    .eq("parent_id", auth.userId)
    .eq("consent_version", CURRENT_CONSENT_VERSION)
    .order("agreed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error("Consent not available");
  return data?.consent_version === CURRENT_CONSENT_VERSION;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireUnlockedParentClient(request);
    if (!auth.ok) {
      auth.response.headers.set("Cache-Control", "no-store");
      return auth.response;
    }
    return reply({ recorded: await readCurrentConsent(auth), version: CURRENT_CONSENT_VERSION });
  } catch {
    return reply({ error: "Consent status is temporarily unavailable." }, 503);
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) return reply({ error: "Invalid request origin." }, 403);
  let input: unknown;
  try { input = await request.json(); } catch { return reply({ error: "Invalid request payload." }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return reply({ error: "Invalid request payload." }, 400);
  const { agreed, password } = input as Record<string, unknown>;
  if (Object.keys(input).length !== 2 || agreed !== true || typeof password !== "string" ||
      !password.length || password.length > MAX_PASSWORD_LENGTH) {
    return reply({ error: "Confirm your agreement and enter your parent account password." }, 400);
  }

  try {
    const auth = await requireUnlockedParentClient(request);
    if (!auth.ok) {
      auth.response.headers.set("Cache-Control", "no-store");
      return auth.response;
    }

    const { data: { user }, error } = await auth.supabase.auth.getUser();
    if (error || !user?.email || user.id !== auth.userId) return reply({ error: "Please log in again." }, 401);
    const result = await reauthenticateParent({ id: user.id, email: user.email }, password);
    if (result === "invalid") return reply({ error: "That password did not match. Consent was not recorded." }, 403);
    if (result === "rate_limited") return reply({ error: "Too many attempts. Wait a few minutes and try again." }, 429);
    if (result !== "verified") return reply({ error: "Parent authentication unavailable. Consent was not recorded." }, 503);

    // Sequential retry is safe: if a current record exists, don't create
    // another. Durable uniqueness/concurrent renewal needs schema review.
    if (await readCurrentConsent(auth)) return reply({ recorded: true, version: CURRENT_CONSENT_VERSION, alreadyRecorded: true });

    const { data, error: writeError } = await auth.supabase.from("consents")
      .insert({ parent_id: auth.userId, consent_version: CURRENT_CONSENT_VERSION })
      .select("id, consent_version")
      .single();
    if (writeError || !data?.id || data.consent_version !== CURRENT_CONSENT_VERSION) {
      return reply({ error: "Unable to confirm consent was recorded. Please try again." }, 503);
    }
    return reply({ recorded: true, version: CURRENT_CONSENT_VERSION, alreadyRecorded: false });
  } catch {
    return reply({ error: "Unable to record consent right now. Please try again." }, 503);
  }
}
