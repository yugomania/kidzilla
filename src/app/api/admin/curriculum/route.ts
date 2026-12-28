import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApiClient } from "@/lib/supabase/admin-auth";
import { buildCurriculumReadiness, type ReadinessSource } from "@/modules/curriculum";
import { isSeededPlaceholderYoutubeId } from "@/modules/content";

// PostgREST's default cap is 1,000 rows. Fetch fixed, ordered pages so a
// growing question bank cannot silently understate readiness or queue totals.
const PAGE_SIZE = 500;
async function readAll<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; start < 50_000; start += PAGE_SIZE) {
    const result = await fetchPage(start, start + PAGE_SIZE - 1);
    if (result.error || !result.data) throw new Error("Curriculum data unavailable.");
    rows.push(...result.data);
    if (result.data.length < PAGE_SIZE) return rows;
  }
  throw new Error("Curriculum report exceeded the supported size.");
}

/** Admin-only, read-only report. No child records, answer keys or secrets. */
export async function GET(request: NextRequest) {
  const auth = await requireAdminApiClient(request);
  if (!auth.ok) return auth.response;

  try {
    const { supabase } = auth;
    const [levels, subjects, strands, topics, lessons, objectives, questions, resources, candidates] = await Promise.all([
      readAll<ReadinessSource["levels"][number]>((from, to) => supabase.from("levels").select("id,code,name").order("id").range(from, to)),
      readAll<ReadinessSource["subjects"][number]>((from, to) => supabase.from("subjects").select("id,level_id,code,name").order("id").range(from, to)),
      readAll<ReadinessSource["strands"][number]>((from, to) => supabase.from("strands").select("id,subject_id,title").order("id").range(from, to)),
      readAll<ReadinessSource["topics"][number]>((from, to) => supabase.from("topics").select("id,strand_id,title").order("id").range(from, to)),
      readAll<ReadinessSource["lessons"][number]>((from, to) => supabase.from("lessons").select("id,topic_id,title,short_explanation,is_sample,order_index").order("id").range(from, to)),
      readAll<ReadinessSource["objectives"][number]>((from, to) => supabase.from("objectives").select("id,lesson_id,description").order("id").range(from, to)),
      readAll<ReadinessSource["questions"][number]>((from, to) => supabase.from("questions").select("id,lesson_id,is_assignment,is_sample,status").order("id").range(from, to)),
      readAll<Omit<ReadinessSource["resources"][number], "isPlaceholder">>((from, to) => supabase.from("lesson_resources").select("id,lesson_id,primary_youtube_id,fallback_youtube_id,status,rank,candidate_id").order("id").range(from, to)),
      readAll<ReadinessSource["candidates"][number]>((from, to) => supabase.from("video_candidates").select("id,lesson_id,youtube_id,status,made_for_kids,has_captions,embeddable").order("id").range(from, to)),
    ]);
    return NextResponse.json(buildCurriculumReadiness({
      levels, subjects, strands, topics, lessons, objectives, questions,
      resources: resources.map(resource => ({ ...resource, isPlaceholder: isSeededPlaceholderYoutubeId(resource.primary_youtube_id) })),
      candidates,
    }), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Curriculum checklist unavailable. Please try again." },
      { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
