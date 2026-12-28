import { beforeEach,describe,expect,it,vi } from "vitest";
import { NextRequest,NextResponse } from "next/server";
import { POST,GET } from "./route";

const m=vi.hoisted(()=>({admin:vi.fn(),service:vi.fn(),rpc:vi.fn(),getUser:vi.fn(),reauth:vi.fn(),select:vi.fn(),validate:vi.fn()}));
vi.mock("@/lib/supabase/admin-auth",()=>({requireAdminApiClient:m.admin,createServiceRoleClient:m.service}));
vi.mock("@/lib/supabase/parent-reauth",()=>({reauthenticateParent:m.reauth}));
vi.mock("@/modules/curriculum",async()=>{
  const real=await vi.importActual<typeof import("@/modules/curriculum")>("@/modules/curriculum");
  return {...real,validateCurriculumPublication:m.validate};
});
const base="http://localhost:3000",draftId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",admin={id:"admin-test",email:"admin@example.test"};
const request=(body?:object,origin=base)=>new NextRequest(base+"/api/admin/curriculum/drafts"+(body===undefined?"?id="+draftId:""),body===undefined?{}:{method:"POST",headers:{"content-type":"application/json",origin},body:JSON.stringify(body)});
const proof={id:draftId,expectedRevision:2,password:"synthetic admin password"};
beforeEach(()=>{
  m.getUser.mockReset().mockResolvedValue({data:{user:admin},error:null});
  m.reauth.mockReset().mockResolvedValue("verified");
  m.admin.mockReset().mockResolvedValue({ok:true,userId:admin.id,supabase:{auth:{getUser:m.getUser}}});
  m.rpc.mockReset().mockResolvedValue({data:"synthetic-published-id",error:null});
  m.select.mockReset().mockReturnValue({eq:()=>({maybeSingle:async()=>({data:{id:draftId,payload:{},revision:2,status:"reviewed"},error:null})})});
  m.service.mockReset().mockReturnValue({rpc:m.rpc,from:()=>({select:m.select})});
  m.validate.mockReset().mockReturnValue([]);
});
describe("admin publication API boundary",()=>{
  it("denies non-admin and Child Mode before reading draft keys",async()=>{
    m.admin.mockResolvedValueOnce({ok:false,response:NextResponse.json({error:"denied"},{status:403})});
    expect((await GET(request())).status).toBe(403);
    expect(m.service).not.toHaveBeenCalled();
    m.admin.mockResolvedValueOnce({ok:false,response:NextResponse.json({error:"denied"},{status:403})});
    expect((await POST(request({action:"publish",...proof,confirm:true}))).status).toBe(403);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("requires exact origin, confirmation and fresh admin credentials",async()=>{
    expect((await POST(request({action:"publish",...proof,confirm:true},"https://evil.test"))).status).toBe(403);
    expect((await POST(request({action:"publish",...proof,confirm:false}))).status).toBe(400);
    m.reauth.mockResolvedValueOnce("invalid");
    expect((await POST(request({action:"publish",...proof,confirm:true}))).status).toBe(403);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("refuses missing review attestations and invalid publication payloads",async()=>{
    expect((await POST(request({action:"review",...proof,note:"fixture evidence",educatorReviewed:true,mediaReviewed:false}))).status).toBe(400);
    m.validate.mockReturnValueOnce(["Missing human review"]);
    const response=await POST(request({action:"publish",...proof,confirm:true}));
    expect(response.status).toBe(422);
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("uses only the authenticated admin ID and exact revision in publish RPC",async()=>{
    const response=await POST(request({action:"publish",...proof,confirm:true,adminId:"another"}));
    expect(response.status).toBe(200);
    expect(m.reauth).toHaveBeenCalledWith(admin,proof.password);
    expect(m.rpc).toHaveBeenCalledWith("publish_curriculum_draft",{p_admin_id:admin.id,p_draft_id:draftId,p_expected_revision:2});
    expect(await response.json()).toEqual({lessonId:"synthetic-published-id"});
  });
});
