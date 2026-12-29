import type { SupabaseClient } from "@supabase/supabase-js";

/** Service-only DB snapshot revision; never accept a learner revision from the browser. */
export async function getLearningRevision(supabase: SupabaseClient, childId: string): Promise<number> {
  const { data, error } = await supabase.rpc("ensure_learning_revision", { p_child_id: childId });
  if (error || typeof data !== "number" || !Number.isSafeInteger(data) || data < 1) {
    throw new Error("Could not establish learning source revision.");
  }
  return data;
}
