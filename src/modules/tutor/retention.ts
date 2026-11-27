import type { SupabaseClient } from "@supabase/supabase-js";
import { TUTOR_FLAG_RETENTION_DAYS, TUTOR_MESSAGE_RETENTION_DAYS } from "./constants";

export interface PurgeTutorMessagesResult {
  purgedCount: number;
  purgedFlagsCount: number;
  cutoffIso: string;
  flagCutoffIso: string;
}

/**
 * Tiered retention purge (executed strictly server-side with service-role permissions):
 * - Purges `tutor_messages.content` strictly after 90 days (`TUTOR_MESSAGE_RETENTION_DAYS`),
 *   keeping token counts, `cost_estimate`, `flagged` metadata, and `usage_costs` aggregates.
 * - Retains `tutor_flags` (reason, timestamp, source flag type, zero full message content)
 *   for 12 months (`TUTOR_FLAG_RETENTION_DAYS = 365`), then deletes expired flag rows.
 */
export async function purgeExpiredTutorMessageContent(
  supabase: SupabaseClient,
  now = new Date(),
  messageRetentionDays = TUTOR_MESSAGE_RETENTION_DAYS,
  flagRetentionDays = TUTOR_FLAG_RETENTION_DAYS
): Promise<PurgeTutorMessagesResult> {
  const cutoffDate = new Date(now.getTime() - messageRetentionDays * 86_400_000);
  const cutoffIso = cutoffDate.toISOString();

  const flagCutoffDate = new Date(now.getTime() - flagRetentionDays * 86_400_000);
  const flagCutoffIso = flagCutoffDate.toISOString();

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

  const { data: deletedFlags, error: flagErr } = await supabase
    .from("tutor_flags")
    .delete()
    .lt("created_at", flagCutoffIso)
    .select("id");

  if (flagErr) {
    throw new Error(`Tutor flag retention purge failed: ${flagErr.message}`);
  }

  return {
    purgedCount: (data ?? []).length,
    purgedFlagsCount: (deletedFlags ?? []).length,
    cutoffIso,
    flagCutoffIso,
  };
}
