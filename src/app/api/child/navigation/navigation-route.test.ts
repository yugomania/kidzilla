import {beforeEach,describe,expect,it,vi} from "vitest";
import {NextRequest,NextResponse} from "next/server";
import {GET} from "./route";
const m=vi.hoisted(()=>({auth:vi.fn(),subjects:vi.fn(),events:vi.fn(),rewards:vi.fn(),limit:vi.fn()}));
vi.mock("@/lib/supabase/child-access",()=>({requireAuthorizedChildSession:m.auth,noStoreJson:(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}})}));
vi.mock("@/lib/supabase/complete-read",()=>({readCompleteRows:m.events}));
vi.mock("@/modules/curriculum",async load=>({...await load<typeof import("@/modules/curriculum")>(),fetchLessonsForChildSubject:m.subjects}));
vi.mock("@/modules/rewards",()=>({fetchChildRewards:m.rewards}));
vi.mock("@/modules/sessions",()=>({checkChildDailyTimeLimit:m.limit}));
const child={id:"synthetic-child-id",parent_id:"private-parent-id",first_name:"Fixture",avatar:"owl",grade_level:"grade_1",daily_time_limit_minutes:30,created_at:"private-creation",updated_at:"private-update"};
const request=(q:string)=>new NextRequest("http://localhost:3000/api/child/navigation"+q);
beforeEach(()=>{
  m.auth.mockReset().mockResolvedValue({ok:true,child,supabase:{fixture:true}});
  m.subjects.mockReset().mockImplementation(async({subjectCode})=>({workingLevel:"grade_1",topics:[{id:"topic-"+subjectCode,title:"Synthetic topic",description:"Fixture",strandTitle:"Synthetic strand",extra:"private-topic",lessons:[{
    id:"lesson-"+subjectCode,topicId:"topic-"+subjectCode,title:"Synthetic lesson",shortExplanation:"Student-facing explanation",orderIndex:1,durationMinutes:2,isSample:false,correctAnswer:"private-answer"
  }]}]}));
  m.events.mockReset().mockResolvedValue([{id:"ev-1",lesson_id:"lesson-mathematics",event_type:"lesson_completed",payload:{answer:"private-event"}},{id:"ev-2",lesson_id:"unrelated-historical",event_type:"lesson_completed",payload:{}}]);
  m.rewards.mockReset().mockResolvedValue({stars:3,points:10,badges:[{id:"private-ledger"}],currentStreakDays:1});
  m.limit.mockReset().mockResolvedValue({limitReached:false,activeSeconds:120,localDate:"private-local-date"});
});
describe("server-projected learner navigation",()=>{
  it.each(["","?view=unknown","?view=home&childId=other","?view=home&view=english","?view=mathematics&grade=grade_3"])("rejects unrecognized selection %s before authorization",async q=>{
    expect((await GET(request(q))).status).toBe(400);expect(m.auth).not.toHaveBeenCalled();
  });
  it("returns authorization denial without fetching any learner data",async()=>{
    m.auth.mockResolvedValueOnce({ok:false,response:NextResponse.json({code:"CONSENT_REQUIRED"},{status:403})});
    expect((await GET(request("?view=home"))).status).toBe(403);
    expect(m.subjects).not.toHaveBeenCalled();expect(m.events).not.toHaveBeenCalled();
  });
  it("projects both rooms and visible progress, excluding child/parent IDs, raw events, keys and ledgers",async()=>{
    const res=await GET(request("?view=home"));expect(res.status).toBe(200);expect(res.headers.get("cache-control")).toBe("no-store");
    const payload=await res.json();
    expect(payload.child).toEqual({firstName:"Fixture",avatar:"owl",gradeLevel:"grade_1",dailyTimeLimitMinutes:30});
    expect(payload.subjects.map((s:{subjectCode:string})=>s.subjectCode)).toEqual(["mathematics","english"]);
    expect(payload.completedLessonIds).toEqual(["lesson-mathematics"]);
    expect(payload.starsCount).toBe(3);expect(payload.badgesCount).toBe(1);
    expect(JSON.stringify(payload)).not.toMatch(/private-|synthetic-child-id|unrelated-historical/);
    expect(m.subjects).toHaveBeenCalledWith(expect.objectContaining({childId:child.id,schoolGrade:"grade_1"}));
  });
  it("subject views load only the requested room and fail closed on incomplete progress",async()=>{
    const res=await GET(request("?view=english"));expect((await res.json()).subjects).toHaveLength(1);
    expect(m.subjects).toHaveBeenCalledOnce();
    m.events.mockRejectedValueOnce(Error("Incomplete rows"));
    expect((await GET(request("?view=home"))).status).toBe(503);
  });
});
