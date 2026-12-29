import type { SupabaseClient } from "@supabase/supabase-js";
import { syncChildRewardsAndMark } from "@/modules/rewards";
import { buildChildProjections } from "@/modules/analytics";

interface ClaimedJob {
  out_child_id: string;
  out_token: string;
  out_revision: number;
  out_rewards_revision: number;
  out_projections_revision: number;
}
function validJob(row: ClaimedJob) {
  return typeof row?.out_child_id === "string" && typeof row.out_token === "string" &&
    [row.out_revision, row.out_rewards_revision, row.out_projections_revision].every(n => Number.isSafeInteger(n) && n >= 0) &&
    row.out_revision > 0 && row.out_rewards_revision <= row.out_revision && row.out_projections_revision <= row.out_revision;
}

/**
 * Bounded, service-only reconciliation of committed activity. Claim leases
 * persist across process/tab exits; DB acknowledgements, not browser state,
 * determine what remains pending. The route returns aggregate counts only.
 */
export async function runLearningReconciliation(params: { supabase: SupabaseClient; limit?: number }) {
  const limit = params.limit ?? 5;
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new Error("Invalid reconciliation batch size.");
  const { data, error } = await params.supabase.rpc("claim_learning_reconciliation", { p_limit: limit });
  if (error || !Array.isArray(data) || data.length > limit || !data.every(validJob)) {
    throw new Error("Could not claim reconciliation work.");
  }
  let processed = 0;
  let failed = 0;
  let leaseReleaseFailures = 0;
  for (const job of data as ClaimedJob[]) {
    let phaseFailed = false;
    if (job.out_rewards_revision < job.out_revision) {
      try {
        await syncChildRewardsAndMark({ supabase: params.supabase, childId: job.out_child_id });
      } catch { phaseFailed = true; }
    }
    if (job.out_projections_revision < job.out_revision) {
      try {
        await buildChildProjections({ supabase: params.supabase, childId: job.out_child_id });
      } catch { phaseFailed = true; }
    }
    try {
      const released = await params.supabase.rpc("finish_learning_reconciliation", {
        p_child_id: job.out_child_id, p_token: job.out_token, p_claimed_revision: job.out_revision,
      });
      if (released.error || released.data !== true) throw new Error("Lease unavailable.");
    } catch {
      phaseFailed = true;
      leaseReleaseFailures += 1;
    }
    if (phaseFailed) failed += 1; else processed += 1;
  }
  return { claimed: data.length, processed, failed, leaseReleaseFailures };
}
