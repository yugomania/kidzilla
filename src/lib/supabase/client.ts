import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database.types";

export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key";

  return createBrowserClient<Database>(supabaseUrl, supabaseKey);
}



/** Complete the *successful server-side* restricted Child Mode transition.
 * Destroy the in-memory browser parent client as well as its cookie storage.
 * The server already locked the old JWT and revoked its refresh credential.
 */
export async function completeRestrictedLearnerHandoff(path:string){
  if(!path.startsWith("/child/"))throw Error("Invalid learner destination");
  const client=createClient();
  let timeout:ReturnType<typeof setTimeout>|undefined;
  try{
    await client.auth.stopAutoRefresh();
    await Promise.race([client.auth.signOut({scope:"local"}),new Promise(resolve=>{timeout=setTimeout(resolve,3000);})]);
  }catch{/* Server performed authoritative revocation. Clear local storage below. */}
  finally {
    if(timeout)clearTimeout(timeout);
    // Only exact Supabase Auth cookie keys at the app's own root. Never read
    // their values or clear the new HttpOnly learner cookie.
    for(const part of document.cookie.split(";")){
      const name=part.trim().split("=")[0];
      if(/^sb-.+-auth-token(?:\.\d+)?$/.test(name))document.cookie=name+"=; Max-Age=0; Path=/; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");
    }
    // A full document transition tears down the old parent JS singleton and
    // aborts any outstanding parent Router prefetch operations.
    window.location.replace(path);
  }
}
