import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {NextRequest,NextResponse} from "next/server";
import {POST} from "./route";
const m=vi.hoisted(()=>({eligible:vi.fn(),service:vi.fn(),retrieve:vi.fn(),process:vi.fn(),bank:vi.fn()}));
vi.mock("@/lib/supabase/admin-auth",()=>({createServiceRoleClient:m.service}));
vi.mock("@/lib/supabase/child-access",()=>({
  noStoreJson:(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}}),
  requireEligibleChildLesson:m.eligible,
}));
vi.mock("@/modules/tutor",()=>({
  retrieveReviewedAnswer:m.bank,
  processTutorHintRequest:m.process,
  loadPublishedTutorGrounding:m.retrieve,
  ProviderConfigurationError:class extends Error{},
}));
const lessonId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",topicId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const auth={ok:true,child:{id:"synthetic-child"},lesson:{id:lessonId,topicId,title:"Synthetic counting",gradeLevel:"grade_1",subjectCode:"mathematics",shortExplanation:"Reviewed counting.",objectives:["Count groups."],assignmentQuestions:[{correctAnswer:"private-test-key"}]},sessionProgress:{currentStep:"explained"}};
const req=(body:object)=>new NextRequest("http://localhost:3000/api/child/tutor",{method:"POST",headers:{origin:"http://localhost:3000","content-type":"application/json"},body:JSON.stringify(body)});
beforeEach(()=>{
  vi.stubEnv("TUTOR_PROVIDER","stub");vi.stubEnv("TUTOR_REVIEWED_BANK_ENABLED","false");m.bank.mockReset();vi.stubEnv("NODE_ENV","development");vi.stubEnv("TUTOR_RAG_ENABLED","true");vi.stubEnv("TUTOR_CHILD_UI_ENABLED","false");
  m.eligible.mockReset().mockResolvedValue(auth);
  m.service.mockReset().mockReturnValue({fixture:true});
  m.retrieve.mockReset().mockResolvedValue({title:"Synthetic counting",explanation:"Count one object once.",objectives:["Count groups."],grounding:{fingerprint:"a".repeat(32),excerpts:[{label:"Lesson explanation",text:"Count one object once."}]}});
  m.process.mockReset().mockResolvedValue({reply:"Count one object once.",provider:"stub",usedFallback:false});
});
afterEach(()=>vi.unstubAllEnvs());
describe("RAG child tutor route safety",()=>{
  it("denies free text and supplied source or child identifiers",async()=>{
    for(const extras of [{freeText:"hello"},{childId:"other"},{source:"draft"},{grounding:{}}]){
      expect((await POST(req({lessonId,mode:"example",...extras}))).status).toBe(400);
    }
    expect(m.eligible).not.toHaveBeenCalled();expect(m.process).not.toHaveBeenCalled();
  });
  it("never retrieves or calls a provider if the lesson is not eligible or in the explanation stage",async()=>{
    m.eligible.mockResolvedValueOnce({ok:false,response:NextResponse.json({code:"CONSENT_REQUIRED"},{status:403})});
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(403);
    m.eligible.mockResolvedValueOnce({...auth,sessionProgress:{currentStep:"assignment"}});
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(403);
    expect(m.retrieve).not.toHaveBeenCalled();expect(m.process).not.toHaveBeenCalled();
  });
  it("refuses to generate when a reviewed published source is missing",async()=>{
    m.retrieve.mockResolvedValueOnce(null);
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(503);
    expect(m.process).not.toHaveBeenCalled();
  });
  it("passes only exact authorized context and returns grounded stub reply without answer keys",async()=>{
    const result=await POST(req({lessonId,mode:"explain_simply"}));
    expect(result.status).toBe(200);
    expect(m.retrieve).toHaveBeenCalledWith({supabase:{fixture:true},lessonId,topicId,mode:"explain_simply"});
    const params=m.process.mock.calls[0][0];
    expect(params.providerOverride).toBe("stub");
    await expect(params.fetchImpl("https://example.test")).rejects.toThrow("Network disabled");
    expect(params.lessonContext).toMatchObject({lessonExplanation:"Count one object once.",currentQuestionText:null,grounding:expect.any(Object)});
    expect(JSON.stringify(params.lessonContext)).not.toContain("private-test-key");
    expect(await result.json()).toEqual({reply:"Count one object once.",source:"Synthetic counting",grounded:true,generated:false});
  });
  it("offline bank serves only approved answer and does not call a provider even when live flags are true",async()=>{
    vi.stubEnv("NODE_ENV","production");vi.stubEnv("TUTOR_REVIEWED_BANK_ENABLED","true");vi.stubEnv("TUTOR_CHILD_UI_ENABLED","true");
    m.bank.mockResolvedValueOnce("Count each object once.");
    const result=await POST(req({lessonId,mode:"example"}));
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({reply:"Count each object once.",source:"Synthetic counting",grounded:true,generated:false,reviewed:true});
    expect(m.process).not.toHaveBeenCalled();
  });
  it("offline bank fails closed on missing or stale answer and never invokes provider",async()=>{
    vi.stubEnv("TUTOR_REVIEWED_BANK_ENABLED","true");
    m.bank.mockResolvedValueOnce(null);
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(503);
    m.retrieve.mockResolvedValueOnce(null);
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(503);
    expect(m.process).not.toHaveBeenCalled();
  });
  it("production fails closed when the reviewed bank is disabled",async()=>{
    vi.stubEnv("NODE_ENV","production");
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(503);
    vi.stubEnv("TUTOR_CHILD_UI_ENABLED","true");vi.stubEnv("TUTOR_RAG_ENABLED","false");
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(503);
    expect(m.retrieve).not.toHaveBeenCalled();expect(m.process).not.toHaveBeenCalled();
  });
  it.each(["stub","local","gemini","openai","huggingface"])("production refuses %s even with every legacy live opt-in",async provider=>{
    vi.stubEnv("NODE_ENV","production");
    vi.stubEnv("TUTOR_PROVIDER",provider);
    vi.stubEnv("TUTOR_CHILD_UI_ENABLED","true");vi.stubEnv("TUTOR_RAG_ENABLED","true");
    vi.stubEnv("TUTOR_APPROVED_PROVIDER",provider);vi.stubEnv("TUTOR_APPROVED_MODEL","fixture");
    vi.stubEnv("TUTOR_PROVIDER_BILLING_APPROVED","true");vi.stubEnv("TUTOR_REAL_MODEL_EVAL_APPROVED","true");
    vi.stubEnv("TUTOR_DAILY_SPEND_CAP_USD","1");vi.stubEnv("TUTOR_MAX_COST_PER_REQUEST_USD","0.01");
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(503);
    expect(m.retrieve).not.toHaveBeenCalled();expect(m.service).not.toHaveBeenCalled();expect(m.process).not.toHaveBeenCalled();
  });
  it.each(["local","gemini","openai","huggingface","unknown"])("development refuses non-stub provider %s",async provider=>{
    vi.stubEnv("TUTOR_PROVIDER",provider);
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(503);
    expect(m.retrieve).not.toHaveBeenCalled();expect(m.service).not.toHaveBeenCalled();expect(m.process).not.toHaveBeenCalled();
  });
  it("reviewed bank remains independent of configured live provider",async()=>{
    vi.stubEnv("NODE_ENV","production");vi.stubEnv("TUTOR_PROVIDER","gemini");vi.stubEnv("TUTOR_REVIEWED_BANK_ENABLED","true");
    m.bank.mockResolvedValueOnce("Count each object once.");
    expect((await POST(req({lessonId,mode:"example"}))).status).toBe(200);
    expect(m.process).not.toHaveBeenCalled();
  });
});
