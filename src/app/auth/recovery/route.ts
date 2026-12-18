import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const fail = () => NextResponse.redirect(new URL("/auth/forgot-password?error=invalid_link", url.origin));
  const supabase = await createClient();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const result = code ? await supabase.auth.exchangeCodeForSession(code) :
    tokenHash && url.searchParams.get("type") === "recovery" ? await supabase.auth.verifyOtp({type:"recovery", token_hash:tokenHash}) : null;
  if (!result || result.error || !result.data.session) return fail();
  // PKCE code exchange must be associated with a password recovery request.
  if (code && (!("redirectType" in result.data) || result.data.redirectType !== "recovery")) return fail();
  const response = NextResponse.redirect(new URL("/auth/reset-password", url.origin));
  response.cookies.set("kidzilla_recovery", createHash("sha256").update(result.data.session.access_token).digest("hex"), {
    httpOnly:true, secure:process.env.NODE_ENV === "production", sameSite:"strict", path:"/auth/reset-password", maxAge:600,
  });
  return response;
}
