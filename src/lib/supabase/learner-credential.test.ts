import {describe,expect,it,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {createLearnerToken,learnerTokenHash,learnerCookieOptions,issueLearnerCredential,resolveLearnerCredential,revokeLearnerCredential} from "./learner-credential";
const future=()=>new Date(Date.now()+60_000).toISOString();
describe("restricted learner credential foundation",()=>{
  it("creates independent canonical 256-bit tokens and stores only irreversible hashes",()=>{
    const a=createLearnerToken(),b=createLearnerToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);expect(a).not.toBe(b);
    expect(learnerTokenHash(a)).toMatch(/^[a-f0-9]{64}$/);expect(learnerTokenHash(a)).not.toContain(a);
    expect(learnerTokenHash(a)).not.toBe(learnerTokenHash(b));
    expect(learnerTokenHash("x".repeat(43))).toBeNull();
    expect(learnerTokenHash("bad token")).toBeNull();
    expect(learnerCookieOptions(99_999,"production")).toEqual({httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:7200});
    expect(learnerCookieOptions(-1).maxAge).toBe(0);
    expect(learnerCookieOptions(0).expires).toEqual(new Date(0));
  });
  it("never sends the raw token to the database and fails closed on RPC errors",async()=>{
    const rpc=vi.fn().mockResolvedValueOnce({data:future(),error:null});
    const client={rpc} as unknown as SupabaseClient;
    const issue=await issueLearnerCredential(client,{parentId:"synthetic-parent",childId:"synthetic-child",verifiedAuthSessionId:"synthetic-session"});
    expect(issue).not.toBeNull();
    expect(rpc).toHaveBeenCalledWith("issue_learner_credential",{p_parent_id:"synthetic-parent",p_child_id:"synthetic-child",p_auth_session_id:"synthetic-session",p_token_hash:learnerTokenHash(issue!.token)});
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(issue!.token);
    rpc.mockResolvedValueOnce({data:[{out_parent_id:"synthetic-parent",out_child_id:"synthetic-child",out_expires_at:future()}],error:null});
    expect(await resolveLearnerCredential(client,issue!.token)).toMatchObject({parentId:"synthetic-parent",childId:"synthetic-child"});
    expect(rpc.mock.calls[1][1]).toEqual({p_token_hash:learnerTokenHash(issue!.token)});
    rpc.mockResolvedValueOnce({data:[{out_parent_id:"synthetic-parent",out_child_id:"synthetic-child",out_expires_at:"2000-01-01T00:00:00.000Z"}],error:null});
    expect(await resolveLearnerCredential(client,issue!.token)).toBeNull();
    rpc.mockRejectedValueOnce(Error("outage"));
    expect(await resolveLearnerCredential(client,issue!.token)).toBeNull();
    rpc.mockResolvedValueOnce({data:true,error:null});
    expect(await revokeLearnerCredential(client,issue!.token)).toBe(true);
    expect(await resolveLearnerCredential(client,"malformed")).toBeNull();
  });
});
