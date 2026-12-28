import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_CHILD_COOKIE, getActiveChildCookieOptions } from "@/lib/supabase/admin-auth";
import { reauthenticateParent } from "@/lib/supabase/parent-reauth";
import { isSameOriginMutation } from "@/lib/request-origin";
import { MAX_PASSWORD_LENGTH } from "@/modules/identity";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Re-authenticate the current parent before clearing Child Mode. The client
 * supplies only their password; identity comes from the verified session.
 * This route remains available if consent needs renewal.
 */
export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) {
    return reply({ error: "Invalid request origin.", code: "INVALID_ORIGIN" }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reply({ error: "Invalid request payload.", code: "INVALID_PAYLOAD" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return reply({ error: "Invalid request payload.", code: "INVALID_PAYLOAD" }, 400);
  }
  const password = (body as Record<string, unknown>).password;
  if (Object.keys(body).length !== 1 || typeof password !== "string" ||
      password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    return reply({ error: "Enter your parent account password.", code: "INVALID_PAYLOAD" }, 400);
  }

  try {
    const supabase = await createClient(request);
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.id || !user.email) {
      return reply({ error: "Please log in again.", code: "UNAUTHORIZED" }, 401);
    }
    if (!request.cookies.get(ACTIVE_CHILD_COOKIE)?.value?.trim()) {
      return reply({ error: "Child Mode is not active.", code: "CHILD_MODE_INACTIVE" }, 409);
    }

    const result = await reauthenticateParent({ id: user.id, email: user.email }, password);
    if (result === "invalid") {
      return reply({ error: "That password did not match.", code: "INVALID_PASSWORD" }, 403);
    }
    if (result === "rate_limited") {
      return reply({ error: "Too many attempts. Wait a few minutes before trying again.", code: "RATE_LIMITED" }, 429);
    }
    if (result !== "verified") {
      return reply({ error: "Parent authentication is temporarily unavailable.", code: "REAUTH_UNAVAILABLE" }, 503);
    }

    const response = reply({ unlocked: true });
    response.cookies.set(ACTIVE_CHILD_COOKIE, "", getActiveChildCookieOptions(0));
    return response;
  } catch {
    return reply({ error: "Parent authentication is temporarily unavailable.", code: "REAUTH_UNAVAILABLE" }, 503);
  }
}
