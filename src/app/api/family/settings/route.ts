import { NextResponse, type NextRequest } from "next/server";
import {
  createServiceRoleClient,
  requireUnlockedParentClient,
  sanitizeServerError,
} from "@/lib/supabase/admin-auth";
import { isValidIanaTimeZone, checkParentCurrentConsent } from "@/modules/identity";
import { syncChildRewardsAndMark } from "@/modules/rewards";
import { rebuildAllChildProjections } from "@/modules/analytics";

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireUnlockedParentClient(request);
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as {
      timezone?: string;
      childLimits?: Array<{ childId: string; dailyTimeLimitMinutes: number }>;
    };

    const supabase = auth.supabase;
    const user = { id: auth.userId };

    const consent = await checkParentCurrentConsent(supabase, user.id);
    if (!consent.hasCurrentConsent && Array.isArray(body.childLimits) && body.childLimits.length > 0) {
      return NextResponse.json({ error: "Current parental consent is required before changing learner settings." }, { status: 403 });
    }

    let updatedTimezone: string | undefined;

    if (body.timezone !== undefined) {
      const tz = body.timezone.trim();
      if (!isValidIanaTimeZone(tz)) {
        return NextResponse.json(
          { error: "Please select a valid IANA time zone (e.g. Africa/Lagos)." },
          { status: 400 }
        );
      }

      const { error: tzErr } = await supabase
        .from("parents")
        .update({ timezone: tz })
        .eq("id", user.id);

      if (tzErr) {
        return NextResponse.json({ error: tzErr.message }, { status: 400 });
      }
      updatedTimezone = tz;
    }

    if (Array.isArray(body.childLimits)) {
      for (const item of body.childLimits) {
        const limit = Number(item.dailyTimeLimitMinutes);
        if (!Number.isInteger(limit) || limit < 1 || limit > 120) {
          return NextResponse.json(
            { error: "Daily time limit must be between 1 and 120 minutes." },
            { status: 400 }
          );
        }

        const { data: updatedChild, error: childErr } = await supabase
          .from("children")
          .update({ daily_time_limit_minutes: limit })
          .eq("id", item.childId)
          .eq("parent_id", user.id)
          .select("id");

        if (childErr) {
          return NextResponse.json({ error: childErr.message }, { status: 400 });
        }
        if (!updatedChild || updatedChild.length === 0) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    }

    // When parent timezone changes, recompute daily summaries & streak days for all owned children
    // via service_role (direct authenticated writes to rewards/mastery are revoked).
    if (updatedTimezone && consent.hasCurrentConsent) {
      const { data: ownedChildren } = await supabase
        .from("children")
        .select("id")
        .eq("parent_id", user.id);

      const childIds = (ownedChildren ?? []).map((c) => c.id as string);
      const serviceSupabase = createServiceRoleClient();
      if (serviceSupabase && childIds.length > 0) {
        for (const childId of childIds) {
          await syncChildRewardsAndMark({
            supabase: serviceSupabase,
            childId,
            timeZone: updatedTimezone,
          });
        }
        await rebuildAllChildProjections({ supabase: serviceSupabase, childIds });
      }
    }

    return NextResponse.json({
      ok: true,
      timezone: updatedTimezone,
      projectionsRebuilt: Boolean(updatedTimezone && consent.hasCurrentConsent),
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
