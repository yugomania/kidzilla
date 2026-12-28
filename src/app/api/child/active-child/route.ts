import { type NextRequest } from "next/server";
import { noStoreJson, requireAuthorizedChildSession } from "@/lib/supabase/child-access";

/**
 * Resolves the active Child Mode profile on the server from the HttpOnly
 * `kidhubby_active_child_id` cookie and enforces current-version parental consent.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuthorizedChildSession(request);
  if (!auth.ok) return auth.response;

  return noStoreJson({
    child: {id:auth.child.id,first_name:auth.child.first_name,avatar:auth.child.avatar,grade_level:auth.child.grade_level,daily_time_limit_minutes:auth.child.daily_time_limit_minutes},
    consentVersion: auth.consent.requiredVersion,
  });
}
