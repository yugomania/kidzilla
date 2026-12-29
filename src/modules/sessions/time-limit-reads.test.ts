import {describe,expect,it} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {checkChildDailyTimeLimit} from "./time-limit";
const start=Date.parse("2026-12-28T12:00:00Z");
const rows=Array.from({length:1101},(_,i)=>({id:"synthetic-"+i,lesson_id:null,event_type:"step_transition",payload:{toStep:"explained"},created_at:new Date(start+i*1000).toISOString()}));
function fixture(bad?:string){
  const supabase={from(table:string){
    const q={select:()=>q,eq:()=>q,order:()=>q,range:async(from:number,to:number)=>({
      data:bad==="partial"&&from>0?[]:rows.slice(from,to+1),count:rows.length,error:bad==="events"?{message:"unavailable"}:null,
    }),maybeSingle:async()=>table==="children"?
      {data:bad==="child"?null:{parent_id:"synthetic-parent",daily_time_limit_minutes:18},error:bad==="child"?{message:"unavailable"}:null}:
      {data:bad==="parent"?null:{timezone:"Africa/Lagos"},error:bad==="parent"?{message:"unavailable"}:null}};
    return q;
  }} as unknown as SupabaseClient;
  return supabase;
}
describe("daily time limit complete read safety",()=>{
  it("counts beyond the default PostgREST row cap before deciding daily limit",async()=>{
    const status=await checkChildDailyTimeLimit({supabase:fixture(),childId:"synthetic-child",now:new Date(start+1200*1000)});
    expect(status.activeSeconds).toBe(1100);expect(status.limitReached).toBe(true);
  });
  it.each(["partial","events","child","parent"])("fails closed on %s read instead of returning an unearned new time allowance",async bad=>{
    await expect(checkChildDailyTimeLimit({supabase:fixture(bad),childId:"synthetic-child",now:new Date(start+1200*1000)})).rejects.toThrow("unavailable");
  });
});
