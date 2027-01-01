import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchLessonBundle, fetchLessonsForChildSubject, resolveSubjectWorkingLevel } from "./index";

function createWorkingLevelMockSupabase(workingLevel: string | null) {
  const queriedLevelCodes: string[] = [];

  const supabase = {
    rpc: async () => ({data:true,error:null}),
    from(table: string) {
      if (table === "child_subject_levels") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: workingLevel ? { working_level: workingLevel } : null,
                  error: null,
                }),
              }),
            }),
          }),
        };
      }

      if (table === "levels") {
        return {
          select: () => ({
            eq: (_col: string, val: string) => {
              queriedLevelCodes.push(val);
              return {
                maybeSingle: async () => ({ data: { id: `lvl-${val}` }, error: null }),
              };
            },
          }),
        };
      }

      if (table === "subjects") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: "subj-1" }, error: null }),
              }),
            }),
          }),
        };
      }

      const pages:Record<string,unknown[]> = {
        strands:[{id:"strand-1",title:"Strand 1",order_index:1}],
        topics:[{id:"topic-1",strand_id:"strand-1",title:"Grade 2 Topic",description:"Working level topic",order_index:1}],
        lessons:[{id:"lesson-g2",topic_id:"topic-1",title:"Place Value (Working Level Grade 2)",short_explanation:"Tens and ones",order_index:1,is_sample:true}],
        lesson_resources:[{id:"resource-1",lesson_id:"lesson-g2",duration_seconds:240,rank:1}],
      };
      if(table in pages){
        const chain={select:()=>chain,eq:()=>chain,in:()=>chain,order:()=>chain,range:async(from:number,to:number)=>({data:pages[table].slice(from,to+1),count:pages[table].length,error:null})};
        return chain;
      }

      return {};
    },
  } as unknown as SupabaseClient;

  return { supabase, queriedLevelCodes };
}

describe("Curriculum Module - Working Level Resolution", () => {
  it("selects lessons using the child's subject working level rather than school grade", async () => {
    // Child is Grade 3 at school, but working at Grade 2 in Mathematics
    const { supabase, queriedLevelCodes } = createWorkingLevelMockSupabase("grade_2");

    const result = await fetchLessonsForChildSubject({
      supabase,
      childId: "child-uuid",
      subjectCode: "mathematics",
      schoolGrade: "grade_3",
    });

    expect(result.workingLevel).toBe("grade_2");
    expect(queriedLevelCodes).toEqual(["grade_2"]);
    expect(result.topics).toHaveLength(1);
    expect(result.topics[0].lessons[0].id).toBe("lesson-g2");
  });

  it("does not fall back to school grade after a working-level query error",async()=>{
    const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:null,error:{message:"outage"}})};
    await expect(resolveSubjectWorkingLevel({from:()=>q} as unknown as SupabaseClient,"synthetic","english","grade_3")).rejects.toThrow("Working level unavailable");
  });

  it("falls back to school grade only when no child_subject_levels row exists", async () => {
    const { supabase } = createWorkingLevelMockSupabase(null);
    const resolved = await resolveSubjectWorkingLevel(
      supabase,
      "child-uuid",
      "english",
      "grade_3"
    );
    expect(resolved).toBe("grade_3");
  });
});

function sourceMedia(rank: 1 | 2, id: string, status = "approved") {
  return {
    lesson_id: "lesson",
    rank,
    status,
    primary_youtube_id: id,
    fallback_youtube_id: rank === 1 ? "CI-test0002" : null,
    duration_seconds: 120,
    candidate_id: "candidate-" + rank,
    candidate: {
      id: "candidate-" + rank,
      lesson_id: "lesson",
      youtube_id: id,
      duration_seconds: 120,
      rank, status: "approved",
      made_for_kids: true, has_captions: true, embeddable: true,
    },
  };
}

function mockLessonMedia(resources: unknown[], queryError = false) {
  const supabase = {
    rpc: async () => ({data:false,error:null}),
    from(table: string) {
      const chain = {
        select: () => chain,
        in: () => chain,
        eq: () => chain,
        order: () => chain,
        maybeSingle: async () => ({
          data: table === "lessons" ? {id:"lesson",topic_id:"topic",title:"Example",short_explanation:"Safe example",order_index:1} : null,
          error:null,
        }),
        then: (resolve: (result: {data:unknown[] | null; error:unknown}) => void) => {
          resolve({data: table === "lesson_resources" ? resources : [],error: table === "lesson_resources" && queryError ? {message:"media lookup unavailable"} : null});
        },
      };
      return chain;
    },
  } as unknown as SupabaseClient;
  return fetchLessonBundle(supabase,"lesson");
}

describe("Learner media must match current approved resource and candidate ranks", () => {
  it("keeps a valid primary but never resurrects its stale fallback pointer", async () => {
    const primary = sourceMedia(1,"CI-test0001");
    const backup = sourceMedia(2,"CI-test0002");
    const result = await mockLessonMedia([primary,backup]);
    expect(result?.primaryYoutubeId).toBe("CI-test0001");
    expect(result?.fallbackYoutubeId).toBe("CI-test0002");
    for(const invalid of [
      {...backup,status:"stale"},
      {...backup,candidate:{...backup.candidate,status:"rejected"}},
      {...backup,candidate:{...backup.candidate,rank:1}},
      {...backup,candidate:{...backup.candidate,lesson_id:"different-lesson"}},
      {...backup,candidate:{...backup.candidate,youtube_id:"CI-test0009"}},
      {...backup,candidate:{...backup.candidate,has_captions:false}},
      {...backup,candidate:null},
    ]) {
      const bundle = await mockLessonMedia([primary,invalid]);
      expect(bundle?.primaryYoutubeId).toBe("CI-test0001");
      expect(bundle?.fallbackYoutubeId).toBeNull();
    }
    expect((await mockLessonMedia([primary]))?.fallbackYoutubeId).toBeNull();
  });
  it("only exposes the actual rank-two backup if the rank-one video is unavailable", async () => {
    const primary = sourceMedia(1,"CI-test0001","stale");
    const backup = sourceMedia(2,"CI-test0002");
    const result=await mockLessonMedia([primary,backup]);
    expect(result?.primaryYoutubeId).toBeNull();
    expect(result?.fallbackYoutubeId).toBe("CI-test0002");
  });
  it("does not play missing, unlinked, seeded or unapproved media and fails closed on lookup error", async () => {
    const seeded = {...sourceMedia(1,"DR-cfDsHCGA"),candidate:null,candidate_id:null};
    const linkedSeed = sourceMedia(1,"DR-cfDsHCGA");
    const bothStale = [sourceMedia(1,"CI-test0001","stale"),sourceMedia(2,"CI-test0002","rejected")];
    for(const rows of [[seeded],[linkedSeed],bothStale,[]]) {
      const bundle=await mockLessonMedia(rows);
      expect(bundle?.primaryYoutubeId).toBeNull();
      expect(bundle?.fallbackYoutubeId).toBeNull();
    }
    const result=await mockLessonMedia([sourceMedia(1,"CI-test0001")],true);
    expect(result?.primaryYoutubeId).toBeNull();
    expect(result?.fallbackYoutubeId).toBeNull();
  });
});
