import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

const worker=vi.hoisted(()=>vi.fn());
vi.mock("@/modules/reconciliation",()=>({runLearningReconciliation:worker}));
const fixture="synthetic-cron-fixture";
beforeEach(()=>{
  worker.mockReset().mockResolvedValue({claimed:1,processed:1,failed:0,leaseReleaseFailures:0});
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","http://127.0.0.1:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","fixture-service");
  vi.stubEnv("CRON_SECRET",fixture);
});
afterEach(()=>vi.unstubAllEnvs());
function request(auth?:string) {
  return new NextRequest("http://localhost:3000/api/cron/reconcile-learning",{method:"POST",headers:auth?{authorization:auth}:{},body:JSON.stringify({childId:"untrusted",limit:1000})});
}
describe("learning reconciliation cron authentication",()=>{
  it("fails closed when secret not configured and does not run work",async()=>{
    vi.stubEnv("CRON_SECRET","");
    expect((await POST(request())).status).toBe(503);
    expect(worker).not.toHaveBeenCalled();
  });
  it("denies absent or wrong bearer credential",async()=>{
    expect((await POST(request())).status).toBe(401);
    expect((await POST(request("Bearer wrong-fixture"))).status).toBe(401);
    expect(worker).not.toHaveBeenCalled();
  });
  it("uses a fixed bounded batch and returns only aggregate result",async()=>{
    const response=await POST(request("Bearer "+fixture));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(worker).toHaveBeenCalledWith({supabase:expect.any(Object),limit:5});
    expect(await response.json()).toEqual({claimed:1,processed:1,failed:0,leaseReleaseFailures:0});
  });
});
