import { isSameOriginMutation } from "@/lib/request-origin";
import { NextResponse, type NextRequest } from "next/server";
import {
  ACTIVE_CHILD_COOKIE,
  createServiceRoleClient,
  getActiveChildCookieOptions,
  requireUnlockedParentClient,
  sanitizeServerError,
} from "@/lib/supabase/admin-auth";
import {LEARNER_SESSION_COOKIE,learnerCookieOptions,restrictedLearnerModeEnabled,restrictedLearnerDbLockState,verifiedParentAuthSessionId,issueLearnerCredential,revokeLearnerCredential} from "@/lib/supabase/learner-credential";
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

    const enabled=restrictedLearnerModeEnabled();
    const lockState=await restrictedLearnerDbLockState(auth.supabase);
    if(lockState===null||lockState!==enabled)return NextResponse.json({error:"Learner mode configuration is unavailable."},{status:503});
    if(enabled){
      const service=createServiceRoleClient();
      if(!service)return NextResponse.json({error:"Restricted learner mode is unavailable."},{status:503});
      const authSessionId=await verifiedParentAuthSessionId(auth.supabase,auth.userId);
      if(!authSessionId)return NextResponse.json({error:"Sign in again before entering Child Mode."},{status:401});
      const issued=await issueLearnerCredential(service,{parentId:auth.userId,childId:childRow.id,verifiedAuthSessionId:authSessionId});
      if(!issued)return NextResponse.json({error:"Unable to start a restricted learner session."},{status:503});
      // RLS lock is durable before the old Auth refresh session is revoked.
      const signedOut=await auth.supabase.auth.signOut({scope:"local"}).catch(()=>({error:true}));
      if(signedOut.error){
        await revokeLearnerCredential(service,issued.token);
        return NextResponse.json({error:"Sign in again to recover the parent session. No learner session was started."},{status:503});
      }
      const response=NextResponse.json({activeChildId:childRow.id,restricted:true},{headers:{"Cache-Control":"no-store"}});
      response.cookies.set(LEARNER_SESSION_COOKIE,issued.token,learnerCookieOptions(Math.floor((Date.parse(issued.expiresAt)-Date.now())/1000)));
      response.cookies.set(ACTIVE_CHILD_COOKIE,"",getActiveChildCookieOptions(0));
      // Explicitly expire the incoming Supabase Auth chunk cookies as well as
      // the SSR client's signOut cookie changes, avoiding stale browser copies.
      for(const c of request.cookies.getAll())if(/^sb-.+-auth-token(?:\.\d+)?$/.test(c.name))
        response.cookies.set(c.name,"",{path:"/",maxAge:0,expires:new Date(0),httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax"});
      return response;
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
