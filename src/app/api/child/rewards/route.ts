import { type NextRequest } from "next/server";
import { noStoreJson, requireAuthorizedChildSession } from "@/lib/supabase/child-access";
import { fetchChildRewards } from "@/modules/rewards";

/**
 * Reads the active learner's saved rewards using the authenticated, RLS-scoped
 * client. A learner id cannot be passed by the caller. Viewing achievements
 * does not start a lesson, grant points, or modify the daily learning limit.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuthorizedChildSession(request);
  if (!auth.ok) return auth.response;

  try {
    const rewards = await fetchChildRewards({
      supabase: auth.supabase,
      childId: auth.child.id,
    });
    return noStoreJson({
      child: {
        id: auth.child.id,
        firstName: auth.child.first_name,
        gradeLevel: auth.child.grade_level,
      },
      rewards,
    });
  } catch {
    return noStoreJson(
      { error: "Could not load achievements. Try again.", code: "REWARDS_UNAVAILABLE" },
      503
    );
  }
}
