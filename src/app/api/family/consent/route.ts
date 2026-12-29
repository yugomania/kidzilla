import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleClient, requireUnlockedParentClient } from "@/lib/supabase/admin-auth";
import { reauthenticateParent } from "@/lib/supabase/parent-reauth";
import { isSameOriginMutation } from "@/lib/request-origin";
import { CURRENT_CONSENT_VERSION, MAX_PASSWORD_LENGTH, consentRuntimeApproved,consentVersionAllowedForEndpoint } from "@/modules/identity";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

type Auth = Extract<Awaited<ReturnType<typeof requireUnlockedParentClient>>, { ok: true }>;
async function readCurrentConsent(auth: Auth) {
  const { data, error } = await auth.supabase.from("consents")
    .select("id, consent_version")
    .eq("parent_id", auth.userId)
    .eq("consent_version", CURRENT_CONSENT_VERSION)
    .is("revoked_at", null).is("superseded_at", null)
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
    return reply({ recorded: await readCurrentConsent(auth), version: CURRENT_CONSENT_VERSION,
      enrollmentAllowed:consentVersionAllowedForEndpoint(process.env.NEXT_PUBLIC_SUPABASE_URL)&&await consentRuntimeApproved(auth.supabase) });
  } catch {
    return reply({ error: "Consent status is temporarily unavailable." }, 503);
  }
}

async function changeConsent(request: NextRequest, withdraw: boolean) {
  if (!isSameOriginMutation(request)) return reply({ error: "Invalid request origin." }, 403);
  let input: unknown;
  try { input = await request.json(); } catch { return reply({ error: "Invalid request payload." }, 400); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return reply({ error: "Invalid request payload." }, 400);
  const body = input as Record<string, unknown>;
  const password = body.password;
  if (Object.keys(body).length !== 2 || body[withdraw ? "withdraw" : "agreed"] !== true ||
      typeof password !== "string" || !password.length || password.length > MAX_PASSWORD_LENGTH) {
    return reply({ error: "Confirm your decision and enter your parent account password." }, 400);
  }

  try {
    const auth = await requireUnlockedParentClient(request);
    if (!auth.ok) {
      auth.response.headers.set("Cache-Control", "no-store");
      return auth.response;
    }
    if(!withdraw&&(!consentVersionAllowedForEndpoint(process.env.NEXT_PUBLIC_SUPABASE_URL)||!await consentRuntimeApproved(auth.supabase)))
      return reply({error:"Child enrollment is not open while consent review is pending."},503);
    const { data: { user }, error } = await auth.supabase.auth.getUser();
    if (error || !user?.email || user.id !== auth.userId) return reply({ error: "Please log in again." }, 401);
    const result = await reauthenticateParent({ id: user.id, email: user.email }, password);
    if (result === "invalid") return reply({ error: withdraw ? "That password did not match. Consent was not withdrawn." : "That password did not match. Consent was not recorded." }, 403);
    if (result === "rate_limited") return reply({ error: "Too many attempts. Wait a few minutes and try again." }, 429);
    if (result !== "verified") return reply({ error: "Parent authentication unavailable. Consent was not changed." }, 503);

    // No authenticated-client mutation. The service RPC locks the parent row
    // and serializes withdrawal and renewal with fresh learning writes.
    const service = createServiceRoleClient();
    if (!service) return reply({ error: "Consent service is temporarily unavailable." }, 503);
    if (withdraw) {
      const { data, error: rpcError } = await service.rpc("revoke_parent_consent", { p_parent_id: auth.userId });
      if (rpcError || typeof data !== "number" || !Number.isInteger(data) || data < 0) {
        return reply({ error: "Unable to confirm consent withdrawal. Please try again." }, 503);
      }
      return reply({ recorded: false, withdrawn: true, version: CURRENT_CONSENT_VERSION });
    }
    const { data, error: rpcError } = await service.rpc("record_parent_consent", { p_parent_id: auth.userId });
    const row = Array.isArray(data) ? data[0] : data;
    if (rpcError || !row?.out_consent_id || row.out_version !== CURRENT_CONSENT_VERSION ||
        typeof row.out_already_recorded !== "boolean") {
      return reply({ error: "Unable to confirm consent was recorded. Please try again." }, 503);
    }
    return reply({ recorded: true, version: CURRENT_CONSENT_VERSION, alreadyRecorded: row.out_already_recorded });
  } catch {
    return reply({ error: "Unable to change consent right now. Please try again." }, 503);
  }
}
export async function POST(request: NextRequest) { return changeConsent(request, false); }
export async function DELETE(request: NextRequest) { return changeConsent(request, true); }
