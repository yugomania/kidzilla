import type { SupabaseClient } from "@supabase/supabase-js";
import { TUTOR_MESSAGE_RETENTION_DAYS } from "./constants";

export interface PurgeTutorMessagesResult {
  purgedCount: number;
  cutoffIso: string;
}

/**
 * Purges `tutor_messages.content` strictly older than TUTOR_MESSAGE_RETENTION_DAYS (90 days),
 * leaving `cost_estimate`, token counts, flags, and `usage_costs` aggregates intact.
 * Must be executed with service-role permissions.
 */
export async function purgeExpiredTutorMessageContent(
  supabase: SupabaseClient,
  now = new Date(),
  retentionDays = TUTOR_MESSAGE_RETENTION_DAYS
): Promise<PurgeTutorMessagesResult> {
  const cutoffDate = new Date(now.getTime() - retentionDays * 86_400_000);
  const cutoffIso = cutoffDate.toISOString();

  const { data, error } = await supabase
    .from("tutor_messages")
    .update({
      content: null,
      content_purged_at: now.toISOString(),
    })
    .lt("created_at", cutoffIso)
    .not("content", "is", null)
    .select("id");

  if (error) {
    throw new Error(`Tutor message content purge failed: ${error.message}`);
  }

  return {
    purgedCount: (data ?? []).length,
    cutoffIso,
  };
}
