import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchLessonsForChildSubject, resolveSubjectWorkingLevel } from "./index";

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
