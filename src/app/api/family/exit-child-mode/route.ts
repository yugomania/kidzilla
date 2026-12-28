import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_CHILD_COOKIE, getActiveChildCookieOptions,createServiceRoleClient } from "@/lib/supabase/admin-auth";
import {LEARNER_SESSION_COOKIE,learnerCookieOptions,resolveLearnerExitIdentity,consumeLearnerExit} from "@/lib/supabase/learner-credential";
import {createStagedParentAuth} from "@/lib/supabase/staged-parent-auth";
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
    const opaque=request.cookies.get(LEARNER_SESSION_COOKIE)?.value;
    if(opaque){
      const service=createServiceRoleClient();
      if(!service)return reply({error:"Parent authentication temporarily unavailable.",code:"REAUTH_UNAVAILABLE"},503);
      const exit=await resolveLearnerExitIdentity(service,opaque);
      if(!exit){
        const expired=reply({error:"The learner session expired. Sign in again.",code:"UNAUTHORIZED"},401);
        expired.cookies.set(LEARNER_SESSION_COOKIE,"",learnerCookieOptions(0));
        return expired;
      }
      const {data:{user},error:lookupError}=await service.auth.admin.getUserById(exit.parentId);
      if(lookupError||!user?.email||user.id!==exit.parentId)return reply({error:"Parent authentication temporarily unavailable.",code:"REAUTH_UNAVAILABLE"},503);
      const staged=createStagedParentAuth();
      if(!staged)return reply({error:"Parent authentication temporarily unavailable.",code:"REAUTH_UNAVAILABLE"},503);
      const {data,error}=await staged.supabase.auth.signInWithPassword({email:user.email,password});
      if(error){
        if(error.status===429)return reply({error:"Too many attempts.",code:"RATE_LIMITED"},429);
        if(error.status===400||error.status===401||error.code==="invalid_credentials")return reply({error:"That password did not match.",code:"INVALID_PASSWORD"},403);
        return reply({error:"Parent authentication temporarily unavailable.",code:"REAUTH_UNAVAILABLE"},503);
      }
      if(!data.session||data.user?.id!==exit.parentId||!await consumeLearnerExit(service,opaque)){
        await staged.supabase.auth.signOut({scope:"local"}).catch(()=>{});
        return reply({error:"Could not safely finish the learner session. Try again.",code:"REAUTH_UNAVAILABLE"},503);
      }
      // Fresh parent Auth cookies are released only after successful password
      // sign-in and atomic token consumption. The old Auth lock stays sealed.
      const response=reply({unlocked:true,restricted:true});
      staged.commit(response);
      response.cookies.set(LEARNER_SESSION_COOKIE,"",learnerCookieOptions(0));
      response.cookies.set(ACTIVE_CHILD_COOKIE,"",getActiveChildCookieOptions(0));
      return response;
    }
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
