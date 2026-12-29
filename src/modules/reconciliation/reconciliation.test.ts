import { beforeEach,describe,expect,it,vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runLearningReconciliation } from "./index";

const mocks=vi.hoisted(()=>({reward:vi.fn(),projection:vi.fn(),rpc:vi.fn()}));
vi.mock("@/modules/rewards",()=>({syncChildRewardsAndMark:mocks.reward}));
vi.mock("@/modules/analytics",()=>({buildChildProjections:mocks.projection}));
const job={out_child_id:"synthetic-child",out_token:"synthetic-lease",out_revision:4,out_rewards_revision:3,out_projections_revision:3};
const client={rpc:mocks.rpc} as unknown as SupabaseClient;
beforeEach(()=>{
  mocks.reward.mockReset().mockResolvedValue({});
  mocks.projection.mockReset().mockResolvedValue({});
  mocks.rpc.mockReset().mockImplementation(async (name:string)=>name==="claim_learning_reconciliation"?{data:[job],error:null}:{data:true,error:null});
});
describe("durable bounded reconciliation worker",()=>{
  it("claims a bounded batch and processes both missing phases with a persisted lease release",async()=>{
    expect(await runLearningReconciliation({supabase:client,limit:1})).toEqual({claimed:1,processed:1,failed:0,leaseReleaseFailures:0});
    expect(mocks.rpc).toHaveBeenNthCalledWith(1,"claim_learning_reconciliation",{p_limit:1});
    expect(mocks.reward).toHaveBeenCalledWith({supabase:client,childId:job.out_child_id});
    expect(mocks.projection).toHaveBeenCalledWith({supabase:client,childId:job.out_child_id});
    expect(mocks.rpc).toHaveBeenNthCalledWith(2,"finish_learning_reconciliation",{p_child_id:job.out_child_id,p_token:job.out_token,p_claimed_revision:job.out_revision});
  });
  it("skips a completed phase and attempts the remaining phase independently",async()=>{
    mocks.rpc.mockResolvedValueOnce({data:[{...job,out_rewards_revision:4}],error:null});
    expect(await runLearningReconciliation({supabase:client})).toMatchObject({processed:1});
    expect(mocks.reward).not.toHaveBeenCalled();
    expect(mocks.projection).toHaveBeenCalledTimes(1);
  });
  it("keeps independent progress and releases a failed job for durable retry",async()=>{
    mocks.reward.mockRejectedValueOnce(new Error("private provider detail"));
    expect(await runLearningReconciliation({supabase:client})).toMatchObject({claimed:1,processed:0,failed:1});
    expect(mocks.projection).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith("finish_learning_reconciliation",expect.any(Object));
  });
  it("reports an expired or lost lease without claiming completion",async()=>{
    mocks.rpc.mockResolvedValueOnce({data:[job],error:null}).mockResolvedValueOnce({data:false,error:null});
    expect(await runLearningReconciliation({supabase:client})).toMatchObject({processed:0,failed:1,leaseReleaseFailures:1});
  });
  it("rejects malformed claims and invalid batch sizes before work",async()=>{
    await expect(runLearningReconciliation({supabase:client,limit:21})).rejects.toThrow("Invalid");
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValueOnce({data:[{...job,out_revision:0}],error:null});
    await expect(runLearningReconciliation({supabase:client})).rejects.toThrow("Could not claim");
    expect(mocks.reward).not.toHaveBeenCalled();
  });
});
