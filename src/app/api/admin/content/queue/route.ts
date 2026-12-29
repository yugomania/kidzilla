import { NextResponse, type NextRequest } from "next/server";
import { getQuotaStatus, isSeededPlaceholderYoutubeId } from "@/modules/content";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiClient(request);
  if (!auth.ok) return auth.response;

  try {
    const [quota, lessonsRes, candidatesRes, resourcesRes, channelsRes] = await Promise.all([
      getQuotaStatus(auth.supabase),
      auth.supabase
        .from("lessons")
        .select("id, topic_id, title, order_index, is_sample")
        .order("order_index", { ascending: true }),
      auth.supabase
        .from("video_candidates")
        .select("*")
        .order("last_refreshed_at", { ascending: false }),
      auth.supabase
        .from("lesson_resources")
        .select("id, lesson_id, primary_youtube_id, fallback_youtube_id, duration_seconds, status, rank, candidate_id")
        .order("rank", { ascending: true }),
      auth.supabase
        .from("trusted_channels")
        .select("*")
        .order("created_at", { ascending: false }),
    ]);

    if (lessonsRes.error || candidatesRes.error || resourcesRes.error || channelsRes.error) {
      return NextResponse.json({ error: "Content queue unavailable. Please try again." },
        { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    const enrichedResources = (resourcesRes.data ?? []).map((r) => ({
      ...r,
      isPlaceholder: r.candidate_id === null && isSeededPlaceholderYoutubeId(r.primary_youtube_id),
    }));

    return NextResponse.json({
      quota,
      lessons: lessonsRes.data ?? [],
      candidates: candidatesRes.data ?? [],
      resources: enrichedResources,
      trustedChannels: channelsRes.data ?? [],
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 500 });
  }
}
