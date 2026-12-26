import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { checkParentCurrentConsent } from "@/modules/identity";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(`${origin}/auth/login?error=verification_failed`);
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (error) {
      return NextResponse.redirect(`${origin}/auth/login?error=verification_failed`);
    }
  } else {
    return NextResponse.redirect(`${origin}/auth/login?error=missing_token`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${origin}/auth/login`);
  }

  // Ensure parent row exists (belt-and-suspenders alongside auth.users trigger)
  await supabase.from("parents").upsert(
    {
      id: user.id,
      email: user.email ?? "",
      role: "parent",
    },
    { onConflict: "id", ignoreDuplicates: true }
  );

  const consentEval = await checkParentCurrentConsent(supabase, user.id);

  if (consentEval.hasCurrentConsent) {
    return NextResponse.redirect(`${origin}/family`);
  }

  return NextResponse.redirect(`${origin}/onboarding/consent`);
}
