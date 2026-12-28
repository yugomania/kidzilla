import { isSameOriginMutation } from "@/lib/request-origin";
import { NextResponse, type NextRequest } from "next/server";
import {
  ACTIVE_CHILD_COOKIE,
  getActiveChildCookieOptions,
  requireUnlockedParentClient,
  sanitizeServerError,
} from "@/lib/supabase/admin-auth";
import { canAccessChildProfile, checkParentCurrentConsent,consentVersionAllowedForEndpoint } from "@/modules/identity";

/**
 * Sets the active Child Mode cookie (`kidhubby_active_child_id`) strictly server-side
 * with httpOnly, SameSite=Lax, and Secure (in production), ONLY when the parent holds
 * active, current-version parental consent.
 */
export async function POST(request: NextRequest) {
  if(!isSameOriginMutation(request))return NextResponse.json({error:"Invalid request origin."},{status:403,headers:{"Cache-Control":"no-store"}});
  const auth = await requireUnlockedParentClient(request);
  if (!auth.ok) return auth.response;

  try {
    if(!consentVersionAllowedForEndpoint(process.env.NEXT_PUBLIC_SUPABASE_URL))return NextResponse.json({error:"Child enrollment is not open while consent review is pending.",code:"CONSENT_REVIEW_REQUIRED"},{status:503,headers:{"Cache-Control":"no-store"}});
    const consent = await checkParentCurrentConsent(auth.supabase, auth.userId);
    if (!consent.hasCurrentConsent) {
      return NextResponse.json(
        {
          error: "Current parental consent is required before entering Child Mode.",
          code: "CONSENT_REQUIRED",
          consentStatus: consent.status,
          requiredVersion: consent.requiredVersion,
        },
        { status: 403 }
      );
    }

    const body = (await request.json()) as { childId?: string };
    const childId = typeof body?.childId === "string" ? body.childId.trim() : "";

    if (!childId) {
      return NextResponse.json({ error: "childId is required." }, { status: 400 });
    }

    const { data: childRow, error: childErr } = await auth.supabase
      .from("children")
      .select("id, parent_id")
      .eq("id", childId)
      .eq("parent_id", auth.userId)
      .maybeSingle();

    if (
      childErr ||
      !childRow ||
      !canAccessChildProfile({ parentId: childRow.parent_id }, auth.userId)
    ) {
      return NextResponse.json({ error: "Child profile not found." }, { status: 404 });
    }

    const response = NextResponse.json({ activeChildId: childRow.id });
    response.cookies.set(
      ACTIVE_CHILD_COOKIE,
      childRow.id,
      getActiveChildCookieOptions()
    );
    return response;
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
