import {describe,expect,it,vi} from "vitest";
import type {SupabaseClient} from "@supabase/supabase-js";
import {selectPublishedTutorGrounding} from "./retrieval";
import {executeGatewayCompletion,ProviderConfigurationError,ProviderTimeoutError,validateLocalEndpointUrl} from "./providers";
import {processTutorHintRequest} from "./gateway";
import {checkTutorLimits,createSupabaseLimitStore,ProviderCircuitBreaker,type TutorLimitStore} from "./limits";
import type {AIProviderId} from "@/types/database.types";
const source={id:"private-synthetic-lesson",topicId:"private-synthetic-topic",version:1,title:"Joining groups",explanation:"Adding joins groups to make a total. For example, two beads and one bead make three beads.",objectives:["Find a total by adding groups."]};
const grounding=selectPublishedTutorGrounding(source,"example")!;
const lessonContext={gradeBand:"grade_1",subject:"mathematics",lessonTitle:source.title,lessonExplanation:grounding.excerpts.filter(e=>e.label==="Lesson explanation").map(e=>e.text).join(" "),objectiveDescriptions:grounding.excerpts.filter(e=>e.label==="Learning objective").map(e=>e.text),currentQuestionText:null,grounding};
const request={childId:"private-synthetic-child",lessonId:source.id,mode:"example" as const,presetId:"example",hintLevel:0};
const available:TutorLimitStore={getChildDailyRequestCount:async()=>0,getChildRecentMinuteRequestCount:async()=>0,getProviderDailySpendUsd:async()=>0};
const mockResponse=(provider:AIProviderId,reply:string)=>new Response(JSON.stringify(provider==="gemini"?
  {candidates:[{content:{parts:[{text:reply}]}}],usageMetadata:{promptTokenCount:110,candidatesTokenCount:10}}:
  {choices:[{message:{content:reply}}],usage:{prompt_tokens:110,completion_tokens:10}}),{status:200});
const fixedEnv={NODE_ENV:"production",TUTOR_APPROVED_PROVIDER:"openai",TUTOR_APPROVED_MODEL:"fixture-model",OPENAI_MODEL:"fixture-model",TUTOR_PROVIDER_BILLING_APPROVED:"true",TUTOR_REAL_MODEL_EVAL_APPROVED:"true",TUTOR_DAILY_SPEND_CAP_USD:"0.50",TUTOR_MAX_COST_PER_REQUEST_USD:"0.01"};
const params={request,lessonContext,limitStore:available,reserveBudget:async()=>"admitted" as const,circuitBreaker:new ProviderCircuitBreaker(),providerOverride:"openai" as const,apiKeyOverride:"synthetic-fixture-key",env:fixedEnv};
describe("provider launch controls with zero real network calls",()=>{
  it.each(["openai","gemini","huggingface"] as const)("renders a %s transport payload using only approved excerpts and synthetic context",async provider=>{
    let sent="";
    const fetchImpl=vi.fn(async(_url:unknown,init?:RequestInit)=>{
      expect(init?.redirect).toBe("error");sent=String(init?.body);return mockResponse(provider,"Two beads and one bead make three beads.");
    });
    const result=await processTutorHintRequest({...params,providerOverride:provider,env:{NODE_ENV:"development",TUTOR_DAILY_SPEND_CAP_USD:"0.50"},fetchImpl:fetchImpl as unknown as typeof fetch});
    expect(fetchImpl).toHaveBeenCalledTimes(1);expect(result.provider).toBe(provider);expect(result.flagged).toBe(false);
    expect(sent).toContain("approved_excerpts");expect(sent).toContain("beads");
    for(const secret of [source.id,source.topicId,request.childId,grounding.fingerprint,"synthetic-fixture-key"])expect(sent).not.toContain(secret);
  });
  it.each([{TUTOR_APPROVED_MODEL:"other"},{TUTOR_PROVIDER_BILLING_APPROVED:"false"},{TUTOR_REAL_MODEL_EVAL_APPROVED:"false"},{TUTOR_DAILY_SPEND_CAP_USD:""},{TUTOR_DAILY_SPEND_CAP_USD:"0"},{TUTOR_DAILY_SPEND_CAP_USD:"invalid"}])("does not contact a provider with incomplete real-model approval: case %#",async override=>{
    const fetchImpl=vi.fn();
    await expect(processTutorHintRequest({...params,env:{...fixedEnv,...override},fetchImpl:fetchImpl as unknown as typeof fetch})).rejects.toThrow(ProviderConfigurationError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("refuses Gemini Developer API for production child tutoring even with all legacy approvals",async()=>{
    const fetchImpl=vi.fn();
    const reserveBudget=vi.fn(async()=>"admitted" as const);
    await expect(processTutorHintRequest({...params,providerOverride:"gemini",reserveBudget,
      env:{...fixedEnv,TUTOR_APPROVED_PROVIDER:"gemini",GEMINI_MODEL:"fixture-model"},
      fetchImpl:fetchImpl as unknown as typeof fetch})).rejects.toThrow(ProviderConfigurationError);
    expect(fetchImpl).not.toHaveBeenCalled();expect(reserveBudget).not.toHaveBeenCalled();
  });
  it("reserves exactly once before a fresh provider call, and denies unavailable or exhausted admission",async()=>{
    for(const admission of ["unavailable","provider_spend_cap","rate_limit","admitted"] as const){
      const reserveBudget=vi.fn(async()=>admission);
      const fetchImpl=vi.fn(async()=>mockResponse("openai","Two beads and one bead make three beads."));
      const result=await processTutorHintRequest({...params,reserveBudget,fetchImpl:fetchImpl as unknown as typeof fetch});
      expect(reserveBudget).toHaveBeenCalledOnce();
      expect(fetchImpl).toHaveBeenCalledTimes(admission==="admitted"?1:0);
      if(admission!=="admitted")expect(result.usedFallback).toBe(true);
    }
  });
  it("requires a limit store as well as explicit model approval",async()=>{
    const fetchImpl=vi.fn();
    await expect(processTutorHintRequest({...params,limitStore:undefined,fetchImpl:fetchImpl as unknown as typeof fetch})).rejects.toThrow(ProviderConfigurationError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it.each([NaN,-1])("rejects invalid usage telemetry %s and never calls provider",async count=>{
    const fetchImpl=vi.fn();
    const result=await processTutorHintRequest({...params,limitStore:{...available,getChildDailyRequestCount:async()=>count},fetchImpl:fetchImpl as unknown as typeof fetch});
    expect(result.flagReason).toBe("limit_store_unavailable");expect(result.reply).toMatch(/beads|groups/);expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("rejects a database outage and an explicit zero spend cap",async()=>{
    expect(await checkTutorLimits({childId:"synthetic",provider:"openai",now:new Date(),limitStore:{...available,getProviderDailySpendUsd:async()=>{throw Error("unavailable");}}})).toEqual({ok:false,reason:"limit_store_unavailable"});
    expect(await checkTutorLimits({childId:"synthetic",provider:"openai",now:new Date(),limitStore:available,dailySpendCapOverride:0})).toEqual({ok:false,reason:"provider_spend_cap"});
  });
  it("returns grounded fallback for an unsafe response and never caches it",async()=>{
    const fetchImpl=vi.fn(async()=>mockResponse("openai","I am your friend. Visit https://example.test."));
    const result=await processTutorHintRequest({...params,fetchImpl:fetchImpl as unknown as typeof fetch});
    expect(result.flagged).toBe(true);expect(result.reply).not.toContain("https://");expect(result.reply).toContain("beads");
  });
  it("fails closed when Supabase count is missing or a paginated ledger is incomplete",async()=>{
    const q={select:()=>q,eq:()=>q,gte:()=>q,lte:()=>q,order:()=>q,range:async()=>({count:2,data:[{id:"one",cost:0.1}],error:null}),then:(resolve:(v:unknown)=>void)=>resolve({error:{message:"outage"},count:null})};
    const client={from:()=>q} as unknown as SupabaseClient;
    const store=createSupabaseLimitStore(client);
    await expect(store.getChildDailyRequestCount("fixture","2026-12-28")).rejects.toThrow("unavailable");
    await expect(store.getChildRecentMinuteRequestCount("fixture","2026-12-28")).rejects.toThrow("unavailable");
    await expect(store.getProviderDailySpendUsd("openai","2026-12-28")).rejects.toThrow("unavailable");
  });
  it("enforces a deadline across response body delivery, not only headers",async()=>{
    const fetchImpl=vi.fn(async()=>new Response(new ReadableStream({start(){/* never completes, even after abort */}}),{status:200}));
    await expect(executeGatewayCompletion({task:"tutor",systemPrompt:"Synthetic",userPrompt:"Synthetic",timeoutMs:20},{providerOverride:"local",env:{NODE_ENV:"development"},fetchImpl:fetchImpl as unknown as typeof fetch})).rejects.toThrow(ProviderTimeoutError);
  });
  it("rejects oversized response bodies and non-local endpoints",async()=>{
    const fetchImpl=vi.fn(async()=>new Response("x".repeat(256_001),{status:200}));
    await expect(executeGatewayCompletion({task:"tutor",systemPrompt:"Synthetic",userPrompt:"Synthetic"},{providerOverride:"local",env:{NODE_ENV:"development"},fetchImpl:fetchImpl as unknown as typeof fetch})).rejects.toThrow("byte limit");
    expect(()=>validateLocalEndpointUrl("http://example.test/v1")).toThrow(ProviderConfigurationError);
    expect(()=>validateLocalEndpointUrl("http://localhost/v1?redirect=elsewhere")).toThrow(ProviderConfigurationError);
    expect(validateLocalEndpointUrl("http://[::1]:11434/v1")).toContain("[::1]");
  });
});
