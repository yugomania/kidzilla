import { NextResponse, type NextRequest } from "next/server";
import { requireCronClient } from "@/lib/supabase/admin-auth";
import { runLearningReconciliation } from "@/modules/reconciliation";

/** Strict scheduler-only, bounded work; no client-controlled learner IDs. */
export async function POST(request: NextRequest) {
  const auth = requireCronClient(request);
  if (!auth.ok) return auth.response;
  try {
    const result = await runLearningReconciliation({ supabase: auth.supabase, limit: 5 });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Reconciliation unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
