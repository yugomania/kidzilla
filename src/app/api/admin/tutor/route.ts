import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";
import { resolveTaskProviderConfig } from "@/modules/tutor";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiClient(request);
  if (!auth.ok) return auth.response;

  try {
    const todayUtc = new Date().toISOString().slice(0, 10);

    const [sessionsRes, flaggedRes, flagsRes, costsRes, lessonsRes] = await Promise.all([
      auth.supabase
        .from("tutor_sessions")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(30),
      auth.supabase
        .from("tutor_messages")
        .select("*")
        .eq("flagged", true)
        .order("created_at", { ascending: false })
        .limit(50),
      auth.supabase
        .from("tutor_flags")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
      auth.supabase
        .from("usage_costs")
        .select("*")
        .eq("date", todayUtc)
        .order("provider", { ascending: true }),
      auth.supabase.from("lessons").select("id, title"),
    ]);

    if (sessionsRes.error || flaggedRes.error || flagsRes.error || costsRes.error || lessonsRes.error) {
      return NextResponse.json({ error: "Tutor monitor unavailable. Please try again." },
        { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    const lessonTitleById = new Map(
      (lessonsRes.data ?? []).map((l) => [l.id as string, l.title as string])
    );

    const sessionById = new Map(
      (sessionsRes.data ?? []).map((s) => [s.id as string, s])
    );

    const flaggedMessages = (flaggedRes.data ?? []).map((m) => {
      const session = sessionById.get(m.session_id as string);
      return {
        ...m,
        provider: session?.provider ?? "unknown",
        model: session?.model ?? "unknown",
        prompt_version: session?.prompt_version ?? "unknown",
        lesson_title: session
          ? (lessonTitleById.get(session.lesson_id as string) ?? "Lesson")
          : "Lesson",
      };
    });

    const recentSessions = (sessionsRes.data ?? []).map((s) => ({
      ...s,
      lesson_title: lessonTitleById.get(s.lesson_id as string) ?? "Lesson",
    }));

    return NextResponse.json({
      activeProviders: {
        tutor: resolveTaskProviderConfig("tutor"),
        scoring: resolveTaskProviderConfig("scoring"),
        generation: resolveTaskProviderConfig("generation"),
      },
      todayDateUtc: todayUtc,
      todayUsageCosts: costsRes.data ?? [],
      flaggedMessages,
      recentFlags: flagsRes.data ?? [],
      recentSessions,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 500 });
  }
}
