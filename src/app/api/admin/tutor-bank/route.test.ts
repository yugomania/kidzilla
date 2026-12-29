import {beforeEach,describe,expect,it,vi} from "vitest";
import {NextRequest,NextResponse} from "next/server";
import {GET,POST} from "./route";
const m=vi.hoisted(()=>({admin:vi.fn(),service:vi.fn(),rpc:vi.fn(),user:vi.fn(),reauth:vi.fn(),source:vi.fn(),answer:vi.fn(),validate:vi.fn()}));
vi.mock("@/lib/supabase/admin-auth",()=>({requireAdminApiClient:m.admin,createServiceRoleClient:m.service}));
vi.mock("@/lib/supabase/parent-reauth",()=>({reauthenticateParent:m.reauth}));
vi.mock("@/modules/tutor",()=>({loadPublishedTutorGrounding:m.source,latestAnswerRevision:m.answer,validateReviewedAnswer:m.validate}));
const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",admin={id:"authenticated-admin",email:"admin@example.test"},fingerprint="a".repeat(32);
const base="http://localhost:3000";
const request=(body?:object,origin=base)=>new NextRequest(base+"/api/admin/tutor-bank"+(body?"":"?lessonId="+id+"&mode=example"),body?{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)}:{});
const proof={lessonId:id,mode:"example",expectedRevision:1,fingerprint};
const approval={...proof,action:"approve",confirm:true,educatorReviewed:true,note:"Synthetic educator review.",password:"synthetic password"};
beforeEach(()=>{
 m.admin.mockReset().mockResolvedValue({ok:true,userId:admin.id,supabase:{auth:{getUser:m.user}}});
 m.user.mockReset().mockResolvedValue({data:{user:admin},error:null});m.reauth.mockReset().mockResolvedValue("verified");
 const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{id,topic_id:"topic"},error:null})};
 m.service.mockReset().mockReturnValue({from:()=>q,rpc:m.rpc});m.rpc.mockReset().mockResolvedValue({data:{revision:2},error:null});
 m.source.mockReset().mockResolvedValue({version:2,grounding:{fingerprint}});
 m.answer.mockReset().mockResolvedValue({revision:1,status:"draft",reply:"Synthetic answer"});
 m.validate.mockReset().mockReturnValue("Synthetic answer");
});
describe("Owl bank admin route",()=>{
 it("denies non-admin before source read and rejects cross origin",async()=>{
  m.admin.mockResolvedValueOnce({ok:false,response:NextResponse.json({}, {status:403})});
  expect((await GET(request())).status).toBe(403);
  expect((await POST(request(approval,"https://other.test"))).status).toBe(403);
  expect(m.service).not.toHaveBeenCalled();
 });
 it("requires exact fingerprint revision, educator confirmation and fresh password for approval",async()=>{
  expect((await POST(request({...approval,fingerprint:"b".repeat(32)}))).status).toBe(409);
  expect((await POST(request({...approval,expectedRevision:0}))).status).toBe(409);
  expect((await POST(request({...approval,educatorReviewed:false}))).status).toBe(422);
  m.reauth.mockResolvedValueOnce("invalid");
  expect((await POST(request(approval))).status).toBe(403);
  expect(m.rpc).not.toHaveBeenCalled();
 });
 it("saves screened draft only and uses server-derived source and admin",async()=>{
  expect((await POST(request({...proof,action:"save",reply:"Synthetic answer",adminId:"forged",lessonVersion:99}))).status).toBe(200);
  expect(m.rpc).toHaveBeenCalledWith("mutate_reviewed_tutor_answer",{p_admin_id:admin.id,p_lesson_id:id,p_lesson_version:2,p_mode:"example",p_expected_revision:1,p_source_fingerprint:fingerprint,p_action:"save",p_reply:"Synthetic answer",p_note:null});
  expect(m.reauth).not.toHaveBeenCalled();
 });
 it("blocks unsafe reply and passes exact stored response to screening",async()=>{
  m.validate.mockReturnValueOnce(null);
  expect((await POST(request({...proof,action:"save",reply:"unsafe"}))).status).toBe(422);
  expect(m.rpc).not.toHaveBeenCalled();
  expect((await POST(request(approval))).status).toBe(200);
  expect(m.validate).toHaveBeenLastCalledWith("Synthetic answer",expect.any(Object),"example");
  expect(m.reauth).toHaveBeenCalledWith(admin,approval.password);
 });
});
