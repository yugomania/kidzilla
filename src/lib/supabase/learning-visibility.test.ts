import { describe,expect,it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { learnerVisiblePublicationStates } from "./learning-visibility";
describe("explicit learner publication visibility",()=>{
  it("only returns published in hosted-default mode",async()=>{
    expect(await learnerVisiblePublicationStates({rpc:async()=>({data:false,error:null})} as unknown as SupabaseClient)).toEqual(["published"]);
  });
  it("allows legacy only with explicit disposable setting, never drafts or retired",async()=>{
    expect(await learnerVisiblePublicationStates({rpc:async()=>({data:true,error:null})} as unknown as SupabaseClient)).toEqual(["published","legacy"]);
  });
  it("fails closed when config unavailable",async()=>{
    await expect(learnerVisiblePublicationStates({rpc:async()=>({data:null,error:{message:"unavailable"}})} as unknown as SupabaseClient)).rejects.toThrow("visibility unavailable");
  });
});
