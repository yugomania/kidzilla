import { randomInt } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_CHILD_COOKIE, createServiceRoleClient } from "@/lib/supabase/admin-auth";
import { fetchLessonBundle, type ApprovedLessonQuestion } from "@/modules/curriculum";
import { parseTapToMatchPairs } from "@/modules/assessment";

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function sanitize(q: ApprovedLessonQuestion) {
  const pairs = q.type === "tap_to_match" ? parseTapToMatchPairs(q.options) : [];
  const left = shuffle(pairs.map(p => p.left));
  const right = shuffle(pairs.map(p => p.right));
  return {
    ...q,
    correctAnswer: "",
    explanation: "",
    options: q.type === "tap_to_match" ? left.map((item, i) => ({ left: item, right: right[i] })) : q.options,
  };
}

export async function GET(request: NextRequest) {
  const client = await createClient(request);
  const { data: { user } } = await client.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const childId = request.cookies.get(ACTIVE_CHILD_COOKIE)?.value;
  if (!childId) return NextResponse.json({ error: "No active child" }, { status: 403 });
  const { data: child } = await client.from("children").select("id").eq("id", childId).eq("parent_id", user.id).maybeSingle();
  if (!child) return NextResponse.json({ error: "Invalid child" }, { status: 403 });
  const lessonId = request.nextUrl.searchParams.get("lessonId");
  if (!lessonId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lessonId)) return NextResponse.json({ error: "Invalid lesson" }, { status: 400 });
  const service = createServiceRoleClient();
  if (!service) return NextResponse.json({ error: "Lesson unavailable" }, { status: 503 });
  const bundle = await fetchLessonBundle(service, lessonId);
  if (!bundle) return NextResponse.json({ error: "Lesson unavailable" }, { status: 404 });
  return NextResponse.json({ ...bundle, practiceQuestions: bundle.practiceQuestions.map(sanitize), assignmentQuestions: bundle.assignmentQuestions.map(sanitize) }, { headers: { "Cache-Control": "private, no-store" } });
}
