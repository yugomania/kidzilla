import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

export type ParentReauthResult = "verified" | "invalid" | "rate_limited" | "unavailable";

/**
 * Verify the existing authenticated parent's password via the normal Supabase
 * Auth password-grant path (including its configured sign-in rate limits).
 * The verification session is ephemeral, not the existing browser session:
 * no credentials or tokens are logged, returned, stored in cookies or reused.
 */
export async function reauthenticateParent(
  parent: { id: string; email: string },
  password: string,
): Promise<ParentReauthResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return "unavailable";

  try {
    const verifier = createClient<Database>(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await verifier.auth.signInWithPassword({
      email: parent.email,
      password,
    });
    if (error) {
      if (error.status === 429) return "rate_limited";
      if (error.code === "invalid_credentials" || error.status === 400 || error.status === 401) {
        return "invalid";
      }
      return "unavailable";
    }

    if (!data.session) return "unavailable";
    const verified = data.user?.id === parent.id && data.session.user.id === parent.id;
    // Revoke only the newly created verification session, not the browser's
    // existing parent session or the parent's other devices.
    const cleanup = await verifier.auth.signOut({ scope: "local" });
    if (cleanup.error) return "unavailable";
    return verified ? "verified" : "invalid";
  } catch {
    return "unavailable";
  }
}
