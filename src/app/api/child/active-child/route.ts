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
    child: auth.child,
    consentVersion: auth.consent.requiredVersion,
  });
}
