import type { SupabaseClient } from "@supabase/supabase-js";

/** Publication status is enforced even when the authorized server uses a service-role client. */
export async function learnerVisiblePublicationStates(supabase: SupabaseClient): Promise<string[]> {
  const {data,error}=await supabase.rpc("learner_legacy_curriculum_enabled");
  if(error || typeof data!=="boolean") throw new Error("Curriculum visibility unavailable.");
  return data?["published","legacy"]:["published"];
}
