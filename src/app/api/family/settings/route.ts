import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sanitizeServerError } from "@/lib/supabase/admin-auth";
import { isValidIanaTimeZone } from "@/modules/identity";
import { syncChildRewards } from "@/modules/rewards";
import { rebuildAllChildProjections } from "@/modules/analytics";

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      timezone?: string;
      childLimits?: Array<{ childId: string; dailyTimeLimitMinutes: number }>;
    };

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
    if (updatedTimezone) {
      const { data: ownedChildren } = await supabase
        .from("children")
        .select("id")
        .eq("parent_id", user.id);

      const childIds = (ownedChildren ?? []).map((c) => c.id as string);
      for (const childId of childIds) {
        await syncChildRewards({ supabase, childId, timeZone: updatedTimezone });
      }
      if (childIds.length > 0) {
        await rebuildAllChildProjections({ supabase, childIds });
      }
    }

    return NextResponse.json({
      ok: true,
      timezone: updatedTimezone,
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
