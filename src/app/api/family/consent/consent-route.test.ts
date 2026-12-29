import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { CURRENT_CONSENT_VERSION } from "@/modules/identity";
import { GET, POST, DELETE } from "./route";

const mocks = vi.hoisted(() => ({ requireParent: vi.fn(), reauth: vi.fn(), getUser: vi.fn(), lookup: vi.fn(), policy:vi.fn(), rpc: vi.fn(), service: vi.fn() }));
vi.mock("@/lib/supabase/admin-auth", () => ({ requireUnlockedParentClient: mocks.requireParent, createServiceRoleClient: mocks.service }));
vi.mock("@/lib/supabase/parent-reauth", () => ({ reauthenticateParent: mocks.reauth }));

const base = "http://localhost:3000";
const user = { id: "synthetic-parent", email: "parent@example.test" };
const passphrase = "synthetic parent input ";
const consentRow = { id: "synthetic-consent", consent_version: CURRENT_CONSENT_VERSION };
function req(body?: unknown, origin = base, method = "POST") {
  return new NextRequest(base + "/api/family/consent", body === undefined ? {} : {
    method, headers: { "content-type": "application/json", origin }, body: JSON.stringify(body),
  });
}
afterEach(()=>vi.unstubAllEnvs());
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","http://127.0.0.1:54321");
  mocks.policy.mockReset().mockResolvedValue({data:true,error:null});
  mocks.getUser.mockReset().mockResolvedValue({ data: { user }, error: null });
  mocks.reauth.mockReset().mockResolvedValue("verified");
  mocks.lookup.mockReset().mockResolvedValue({ data: null, error: null });
  mocks.rpc.mockReset().mockResolvedValue({ data: [{out_consent_id: consentRow.id, out_version: CURRENT_CONSENT_VERSION, out_already_recorded: false}], error: null });
  mocks.service.mockReset().mockReturnValue({rpc: mocks.rpc});
  const lookup = {
    select: () => lookup, eq: () => lookup, is: () => lookup, maybeSingle: mocks.lookup,
  };
  mocks.requireParent.mockReset().mockResolvedValue({
    ok: true, userId: user.id, supabase: { auth: { getUser: mocks.getUser },rpc:mocks.policy, from: () => lookup },
  });
});
describe("parent consent recording and renewal", () => {
  it("gets confirmed consent state with no caching or mutation", async () => {
    mocks.lookup.mockResolvedValueOnce({ data: consentRow, error: null });
    const response = await GET(req());
    expect(await response.json()).toEqual({ recorded: true, version: CURRENT_CONSENT_VERSION,enrollmentAllowed:true });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.reauth).not.toHaveBeenCalled();
  });
  it("blocks new consent in a hosted placeholder environment and still permits withdrawal",async()=>{
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://synthetic-project.supabase.co");
    mocks.lookup.mockResolvedValue({data:consentRow,error:null});
    expect(await (await GET(req())).json()).toMatchObject({recorded:true,enrollmentAllowed:false});
    expect((await POST(req({agreed:true,password:passphrase}))).status).toBe(503);
    expect(mocks.reauth).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValueOnce({data:1,error:null});
    expect((await DELETE(req({withdraw:true,password:passphrase},base,"DELETE"))).status).toBe(200);
  });
  it("fails closed when the approved rollout policy is missing or denied",async()=>{
    mocks.policy.mockResolvedValue({data:false,error:null});
    expect((await POST(req({agreed:true,password:passphrase}))).status).toBe(503);
    expect(mocks.reauth).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("distinguishes lookup outage from confirmed missing consent", async () => {
    mocks.lookup.mockResolvedValueOnce({ data: null, error: { message: "private" } });
    expect((await GET(req())).status).toBe(503);
    expect(await (await GET(req())).json()).toMatchObject({ recorded: false });
  });
  it("denies Child Mode or unauthenticated callers without writing", async () => {
    for (const status of [401, 403]) {
      mocks.requireParent.mockResolvedValueOnce({ ok: false, response: NextResponse.json({ error: "denied" }, { status }) });
      expect((await POST(req({ agreed: true, password: passphrase }))).status).toBe(status);
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.reauth).not.toHaveBeenCalled();
  });
  it("denies foreign origin or missing agreement/password or supplied identity/version/time", async () => {
    expect((await POST(req({ agreed: true, password: passphrase }, "https://different.test"))).status).toBe(403);
    for (const body of [{ agreed: false, password: passphrase }, { agreed: true }, { agreed: true, password: "" },
      { agreed: true, password: passphrase, parentId: "other" }, { agreed: true, password: passphrase, version: "other" },
      { agreed: true, password: passphrase, agreed_at: "2000-01-01" }, null]) {
      expect((await POST(req(body))).status).toBe(400);
    }
    expect(mocks.requireParent).not.toHaveBeenCalled();
  });
  it.each([["invalid", 403], ["rate_limited", 429], ["unavailable", 503]] as const)(
    "%s password verification never records consent", async (result, status) => {
      mocks.reauth.mockResolvedValueOnce(result);
      expect((await POST(req({ agreed: true, password: passphrase }))).status).toBe(status);
      expect(mocks.rpc).not.toHaveBeenCalled();
    }
  );
  it("uses server-derived identity and current version, and lets the DB choose timestamp", async () => {
    const response = await POST(req({ agreed: true, password: passphrase }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ recorded: true, version: CURRENT_CONSENT_VERSION, alreadyRecorded: false });
    expect(mocks.reauth).toHaveBeenCalledWith(user, passphrase);
    expect(mocks.rpc).toHaveBeenCalledWith("record_parent_consent",{p_parent_id:user.id});
  });
  it("never claims success on an unconfirmed write or missing service", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "private" } });
    expect((await POST(req({ agreed: true, password: passphrase }))).status).toBe(503);
    mocks.rpc.mockClear();
    mocks.service.mockReturnValueOnce(null);
    expect((await POST(req({ agreed: true, password: passphrase }))).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("returns the transaction's confirmed existing consent on a sequential retry", async () => {
    mocks.rpc.mockResolvedValueOnce({data:[{out_consent_id:"existing",out_version:CURRENT_CONSENT_VERSION,out_already_recorded:true}],error:null});
    expect(await (await POST(req({ agreed: true, password: passphrase }))).json()).toMatchObject({ recorded: true, alreadyRecorded: true });
    expect(mocks.rpc).toHaveBeenCalledWith("record_parent_consent",{p_parent_id:user.id});
  });
  it("withdraws only the verified parent's records after explicit confirmation and password",async()=>{
    mocks.rpc.mockResolvedValueOnce({data:1,error:null});
    const response=await DELETE(req({withdraw:true,password:passphrase},base,"DELETE"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({recorded:false,withdrawn:true,version:CURRENT_CONSENT_VERSION});
    expect(mocks.rpc).toHaveBeenCalledWith("revoke_parent_consent",{p_parent_id:user.id});
  });
  it("refuses missing confirmation, wrong password, failed RPC and forged parent identity on withdrawal",async()=>{
    for(const body of [{withdraw:false,password:passphrase},{withdraw:true},{withdraw:true,password:passphrase,parentId:"other"}]){
      expect((await DELETE(req(body,base,"DELETE"))).status).toBe(400);
    }
    mocks.reauth.mockResolvedValueOnce("invalid");
    expect((await DELETE(req({withdraw:true,password:passphrase},base,"DELETE"))).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValueOnce({data:null,error:{message:"private"}});
    expect((await DELETE(req({withdraw:true,password:passphrase},base,"DELETE"))).status).toBe(503);
  });

});
