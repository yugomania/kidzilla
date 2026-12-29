"use server";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { validatePasswordWithConfirmation } from "@/modules/identity";

export async function resetPassword(password: string, confirmation: string): Promise<{error?:string}> {
  const validationErrors = validatePasswordWithConfirmation(password, confirmation);
  if (validationErrors.password || validationErrors.confirmPassword) {
    return { error: validationErrors.password ?? validationErrors.confirmPassword };
  }
  const store = await cookies();
  const marker = store.get("kidzilla_recovery")?.value;
  if (!marker) return {error:"Your recovery session has expired. Request a new link."};
  const supabase = await createClient();
  const {data:{user},error:userError} = await supabase.auth.getUser();
  const {data:{session}} = await supabase.auth.getSession();
  if (userError || !user || !session || session.user.id !== user.id || createHash("sha256").update(session.access_token).digest("hex") !== marker) return {error:"Your recovery session is invalid or expired. Request a new link."};
  const {error} = await supabase.auth.updateUser({password});
  if (error) return {error:"Password could not be updated. Request a new link or choose a different password."};
  store.set("kidzilla_recovery","",{path:"/auth/reset-password",maxAge:0,httpOnly:true,sameSite:"strict",secure:process.env.NODE_ENV==="production"});
  await supabase.auth.signOut();
  return {};
}
