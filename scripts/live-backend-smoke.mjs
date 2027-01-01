// Full-stack BROWSER INTEGRATION smoke for an isolated local Supabase stack.
// Never run against hosted or production Supabase. All test users are synthetic,
// confirmed without email, and deleted at the end. No external video/AI calls.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { createWriteStream, mkdirSync } from "node:fs";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";

if (process.env.CI !== "true" && process.env.KIDZILLA_ALLOW_LOCAL_TEST_DB !== "1") {
  throw new Error("Choose an isolated local test stack explicitly: KIDZILLA_ALLOW_LOCAL_TEST_DB=1. This script never uses hosted credentials.");
}
const supabaseCli = process.platform === "win32" ? "node_modules/.bin/supabase.cmd" : "node_modules/.bin/supabase";
const statusText = execFileSync(supabaseCli, ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const vars = Object.fromEntries(statusText.split(/\r?\n/).map(line => {
  const match = line.match(/^([A-Z_]+)=(.*)$/);
  return match ? [match[1], match[2].trim().replace(/^"|"$/g, "")] : null;
}).filter(Boolean));
const apiUrl = vars.API_URL;
const anonKey = vars.ANON_KEY || vars.PUBLISHABLE_KEY;
const serviceKey = vars.SERVICE_ROLE_KEY || vars.SECRET_KEY;
if (!apiUrl || !anonKey || !serviceKey) throw new Error("Could not read isolated local Supabase test configuration.");
const api = new URL(apiUrl);
if (api.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(api.hostname)) {
  throw new Error("Refused non-loopback Supabase test endpoint.");
}
const port = 3002, base = `http://127.0.0.1:${port}`;
const service = createClient(apiUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const createdUsers = [];
const runTag = randomUUID().replace(/-/g, "");
const password = `Kidzilla synthetic ${randomUUID()}`;
const lesson1 = "00000001-0000-0000-0000-000000000001";
const lesson2 = "00000001-0000-0000-0000-000000000002";
const childAName = "Amina";
const restricted=process.env.KIDZILLA_TEST_RESTRICTED_LEARNER==="1";
const production=process.env.KIDZILLA_TEST_PRODUCTION_BUILD==="1";
if (production && !restricted) throw new Error("Production rehearsal requires the restricted learner fixture.");
const activeCookieName=restricted?"kidzilla_learner_session":"kidhubby_active_child_id";
let browser, server, cleanupFailed = false;
const output = process.env.BROWSER_RESULTS_DIR || (production?"browser-results/production-staging":restricted?"browser-results/restricted":"browser-results");
mkdirSync(output, { recursive: true });

function requireResult(result, description) {
  // No credential, token, response body or account details in failure output.
  assert.equal(result.error, null, description);
  return result.data;
}
async function createSyntheticParent(suffix, role = "parent") {
  const email = `kz-e2e-${runTag}-${suffix}@test.local`;
  const user = requireResult(await service.auth.admin.createUser({ email, password, email_confirm: true }), "create synthetic auth user").user;
  assert.ok(user?.id);
  createdUsers.push(user.id);
  requireResult(await service.from("parents").upsert({ id: user.id, role, email }, { onConflict: "id" }), "create synthetic parent row");
  return { id: user.id, email };
}
async function recordSyntheticConsent(parentId) {
  requireResult(await service.from("consents").insert({ parent_id: parentId, consent_version: "placeholder-0.1" }), "record test consent");
}
async function waitForServer() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error("Integration dev server exited before readiness.");
    try { if ((await fetch(base+"/auth/login", { signal: AbortSignal.timeout(20_000) })).ok) return; } catch {}
    await delay(1000);
  }
  throw new Error("Integration app server did not become ready.");
}
async function context() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  await ctx.route("**/*", route => {
    const url = new URL(route.request().url());
    // No external media, analytics, email or model provider traffic.
    if (url.origin === base || url.origin === api.origin || url.protocol === "data:" || url.protocol === "blob:") return route.continue();
    return route.abort();
  });
  return ctx;
}
async function login(page, email, expectedRoute) {
  await page.goto(base+"/auth/login", { waitUntil: "networkidle" });
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(password);
  await page.getByRole("button", { name: "Log In to Family Hub", exact: true }).click();
  await page.waitForURL(base+expectedRoute, { timeout: 45_000 });
}
async function sameOriginJson(page, path, body) {
  return page.evaluate(async ({path,body}) => {
    const response = await fetch(path, body === undefined ? { cache:"no-store" } :
      { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(body) });
    return { status:response.status, data:await response.json(), cache:response.headers.get("cache-control") };
  }, {path,body});
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function answerChoice(page, value, next, capture = false) {
  await page.getByRole("button", { name: new RegExp(`^[A-D]\\s+${value}$`, "i") }).click();
  const responsePromise = capture ? page.waitForResponse(r => r.url().endsWith("/attempt") && r.request().method() === "POST") : null;
  await button(page,"Check My Answer").click();
  let attempt = null;
  if (responsePromise) {
    const response = await responsePromise;
    assert.equal(response.status(),200);
    attempt = response.request().postDataJSON();
    assert.equal((await response.json()).isCorrect,true);
  }
  await button(page,next).waitFor();
  // Click auto-waits until server-verified answer enables the transition.
  if (!capture) await button(page,next).click();
  return attempt;
}
async function answerNumber(page, value, next) {
  await button(page,value).click();
  await button(page,"Check answer").click();
  await button(page,next).click();
}

try {
  if(restricted)requireResult(await service.from("curriculum_runtime_policy").update({enforce_learner_session_locks:true}).eq("singleton",true),"enable disposable strict learner mode");
  // Only the runner-local keys are passed to Next; service role is never exposed
  // to the browser or a NEXT_PUBLIC variable.
  const serverLog = createWriteStream(output+"/11j-local-backend-server.log");
  const appEnv = { ...process.env, NEXT_PUBLIC_SUPABASE_URL:apiUrl, NEXT_PUBLIC_SUPABASE_ANON_KEY:anonKey,
      SUPABASE_SERVICE_ROLE_KEY:serviceKey, NEXT_PUBLIC_APP_URL:base,
      TUTOR_FREE_TEXT_ENABLED:"false", TUTOR_CHILD_UI_ENABLED:"false", TUTOR_RAG_ENABLED:"false", TUTOR_REVIEWED_BANK_ENABLED:"false",
      TUTOR_PROVIDER:"stub", SCORING_PROVIDER:"stub", GENERATION_PROVIDER:"stub",
      TUTOR_APPROVED_PROVIDER:"", TUTOR_APPROVED_MODEL:"", TUTOR_PROVIDER_BILLING_APPROVED:"false",
      TUTOR_REAL_MODEL_EVAL_APPROVED:"false", TUTOR_DAILY_SPEND_CAP_USD:"0", TUTOR_MAX_COST_PER_REQUEST_USD:"0",
      GEMINI_API_KEY:"", OPENAI_API_KEY:"", HUGGINGFACE_API_KEY:"", YOUTUBE_API_KEY:"", LOCAL_LLM_BASE_URL:"",
      CRON_SECRET:"", LEARNER_SESSION_V2_ENABLED:restricted?"true":"false" };
  // Next.js embeds public client configuration at build time. Rebuild against
  // the validated loopback-only URL, not the earlier unconfigured smoke build.
  if (production) {
    appEnv.NODE_ENV="production";
    console.log("Building production rehearsal with disposable loopback configuration");
    const build = spawn(process.execPath, ["node_modules/next/dist/bin/next","build"], {
      env:appEnv, stdio:["ignore","pipe","pipe"],
    });
    build.stdout.pipe(serverLog,{end:false}); build.stderr.pipe(serverLog,{end:false});
    const [code] = await once(build,"close");
    if(code!==0){serverLog.end();throw new Error("Isolated production build failed; see runner-local log.");}
    console.log("PASS production rehearsal build");
  }
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next",production?"start":"dev","--hostname","127.0.0.1","--port",String(port)], {
    env:appEnv, stdio:["ignore","pipe","pipe"],
  });
  server.stdout.pipe(serverLog,{end:false}); server.stderr.pipe(serverLog,{end:false});
  server.once("exit",()=>serverLog.end());
  await waitForServer();
  if(production){
    for(const path of ["/preview","/preview/lesson","/preview/assessment","/preview/child-home","/preview/admin"]){
      const response=await fetch(base+path,{redirect:"manual"});
      assert.equal(response.status,404,"production preview routes remain closed");
    }
    console.log("PASS production preview routes remain closed");
  }
  browser = await chromium.launch({ headless:true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),
  });

  const parentA = await createSyntheticParent("parent-a");
  const parentB = await createSyntheticParent("parent-b");
  const admin = await createSyntheticParent("admin","admin");
  await recordSyntheticConsent(parentB.id);
  await recordSyntheticConsent(admin.id);
  const childB = requireResult(await service.from("children").insert({ parent_id:parentB.id, first_name:"Bola", avatar:"avatar_owl", grade_level:"grade_1", daily_time_limit_minutes:20 }).select("id").single(),"create second synthetic family child");

  const parentContext = await context();
  const page = await parentContext.newPage();
  await login(page,parentA.email,"/onboarding/consent");
  await page.getByRole("heading",{name:"Parental Consent",exact:true}).waitFor({timeout:45_000});
  await page.locator("#consent-checkbox").waitFor({timeout:45_000});
  // First verify the real authenticated page. Simulate only the browser's
  // GET transport failure on a reload, keeping actual POSTs and subsequent
  // recovery requests on the real local Next/Supabase backend.
  const consentUrl = base+"/api/family/consent";
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      const method = init?.method || (input instanceof Request ? input.method : "GET");
      if (sessionStorage.getItem("kidzilla-synthetic-consent-outage") === "1" &&
          method.toUpperCase() === "GET" && url.origin === location.origin &&
          url.pathname === "/api/family/consent") {
        sessionStorage.setItem("kidzilla-synthetic-consent-observed", "1");
        return Promise.resolve(new Response(JSON.stringify({error:"fixture unavailable"}), {
          status:503, headers:{"Content-Type":"application/json"},
        }));
      }
      return originalFetch(input, init);
    };
  });
  await page.evaluate(()=>sessionStorage.setItem("kidzilla-synthetic-consent-outage","1"));
  await page.reload({waitUntil:"networkidle"});
  await page.getByText("Consent status unavailable",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("kidzilla-synthetic-consent-observed")),"1");
  assert.equal(await page.locator("#consent-checkbox").count(),0);
  await page.evaluate(()=>{
    sessionStorage.removeItem("kidzilla-synthetic-consent-outage");
    sessionStorage.removeItem("kidzilla-synthetic-consent-observed");
  });
  const recoveredResponse = page.waitForResponse(r=>r.url()===consentUrl && r.request().method()==="GET" && r.status()===200);
  await button(page,"Try Again").click();
  assert.equal((await recoveredResponse).status(),200);
  const consentButton = button(page,"Accept & Continue to Family Hub");
  assert.equal(await consentButton.isDisabled(),true);
  await page.locator("#consent-checkbox").check();
  assert.equal(await consentButton.isDisabled(),true);
  await page.getByLabel("Parent account password").fill("incorrect-synthetic-consent-password");
  const badConsentResponse = page.waitForResponse(r=>r.url()===consentUrl && r.request().method()==="POST");
  await consentButton.click();
  assert.equal((await badConsentResponse).status(),403);
  await page.getByText("That password did not match. Consent was not recorded.",{exact:true}).waitFor();
  const beforeConsent = requireResult(await service.from("consents").select("id").eq("parent_id",parentA.id),"verify rejected consent left no row");
  assert.equal(beforeConsent.length,0);
  await page.getByLabel("Parent account password").fill(password);
  const goodConsentResponse = page.waitForResponse(r=>r.url()===consentUrl && r.request().method()==="POST");
  await consentButton.click();
  assert.equal((await goodConsentResponse).status(),200);
  await page.waitForURL(base+"/family");
  await button(page,"Add Child").click();
  await page.locator("#child-first-name").fill(childAName);
  await page.getByRole("dialog").getByRole("button",{name:"Add Child",exact:true}).click();
  await button(page,`Start learning as ${childAName}`).waitFor({timeout:30_000});
  const childA = requireResult(await service.from("children").select("id").eq("parent_id",parentA.id).eq("first_name",childAName).single(),"verify UI-created child");
  const consent = requireResult(await service.from("consents").select("consent_version").eq("parent_id",parentA.id).single(),"verify real recorded consent");
  assert.equal(consent.consent_version,"placeholder-0.1");
  let oldSession=null;
  if(restricted){
    const authCookies=(await parentContext.cookies()).filter(c=>/^sb-.+-auth-token(?:\.\d+)?$/.test(c.name)).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    assert.ok(authCookies.length>0,"test parent Auth cookies exist");
    let raw=authCookies.map(c=>c.value).join("");
    if(raw.startsWith("base64-"))raw=Buffer.from(raw.slice(7),"base64url").toString("utf8");
    try{oldSession=JSON.parse(raw);}catch{throw Error("Could not decode the synthetic Auth-cookie fixture without exposing its contents.");}
    assert.ok(oldSession.access_token&&oldSession.refresh_token,"synthetic parent credential available for replay verification");
  }
  await button(page,`Start learning as ${childAName}`).click();
  await page.waitForURL(base+"/child/home");
  // Navigation consumes only a server projection, not the parent browser's
  // Supabase token or direct table queries. Request observation is browser-only.
  let directSupabaseReads=0;
  const observeBrowser=req=>{if(new URL(req.url()).origin===api.origin)directSupabaseReads++;};
  page.on("request",observeBrowser);
  await page.goto(base+"/child/home",{waitUntil:"networkidle"});
  const nav=await sameOriginJson(page,"/api/child/navigation?view=home");
  assert.equal(nav.status,200);assert.equal(nav.cache,"no-store");assert.equal(nav.data.child.firstName,childAName);
  assert.equal(nav.data.subjects.length,2);assert.ok(!JSON.stringify(nav.data).includes(parentA.id));assert.ok(!JSON.stringify(nav.data).includes(childA.id));
  assert.equal((await sameOriginJson(page,"/api/child/navigation?view=home&childId="+childB.id)).status,400);
  await page.goto(base+"/child/subject/mathematics",{waitUntil:"networkidle"});
  const subjectNav=await sameOriginJson(page,"/api/child/navigation?view=mathematics");
  assert.equal(subjectNav.status,200);assert.equal(subjectNav.data.subjects.length,1);
  assert.equal(directSupabaseReads,0,"Child navigation pages must not call Supabase from browser");
  page.off("request",observeBrowser);
  console.log("PASS child home and subject navigation use scoped server projection without browser Supabase reads");
  const cookie = (await parentContext.cookies()).find(c=>c.name===activeCookieName);
  assert.equal(cookie?.httpOnly,true);
  if(production)assert.equal(cookie?.secure,true,"production learner cookie must be Secure");
  if(restricted){
    assert.ok(/^[a-zA-Z0-9_-]{43}$/.test(cookie?.value??""),"opaque learner cookie");
    assert.equal(cookie?.sameSite,"Strict");
    const residual=(await parentContext.cookies()).filter(c=>/^sb-.+-auth-token(?:\.\d+)?$/.test(c.name));
    assert.ok(residual.length===0,"old parent Auth cookies removed (remaining cookie metadata: "+JSON.stringify(residual.map(({name,httpOnly,path,expires,value})=>({name,httpOnly,path,expires,hasValue:value.length>0})))+")");
    const replay=await fetch(apiUrl+"/rest/v1/parents?select=id",{headers:{apikey:anonKey,authorization:"Bearer "+oldSession.access_token}});
    assert.ok(!replay.ok||(await replay.json()).length===0,"copied parent access token cannot read parent table");
    const refresh=await fetch(apiUrl+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{apikey:anonKey,"content-type":"application/json"},body:JSON.stringify({refresh_token:oldSession.refresh_token})});
    assert.equal(refresh.ok,false,"old parent refresh credential revoked");
    console.log("PASS learner cookie is opaque; old parent Auth cookies cleared and copied access/refresh credentials denied");
  }else assert.equal(cookie?.value,childA.id);
  const empty = await sameOriginJson(page,`/api/child/rewards?childId=${childB.id}`);
  assert.equal(empty.status,200); assert.equal(empty.data.child.id,childA.id); assert.equal(empty.data.rewards.stars,0);
  assert.equal((await sameOriginJson(page,"/api/admin/curriculum")).status,403);
  assert.equal((await sameOriginJson(page,"/api/family/consent",{agreed:true,password})).status,403);
  assert.equal((await sameOriginJson(page,`/api/child/lessons/${lesson2}`)).status,403);
  console.log("PASS verified login, wrong-password consent denied, verified consent/profile creation, Child Mode cookie, cross-family reward scope and locked lesson");

  const bundle = await sameOriginJson(page,`/api/child/lessons/${lesson1}`);
  assert.equal(bundle.status,200);
  assert.ok([...bundle.data.lesson.practiceQuestions,...bundle.data.lesson.assignmentQuestions].every(q=>q.correctAnswer===""&&q.explanation===""));
  // Supply synthetic approved-looking media IDs ONLY in these browser GET
  // responses. The authorized loopback lesson and progression remain real.
  // PR #28 independently tests that actual learner media must be approved;
  // this test isolates the optional-video UI and never contacts YouTube.
  const lessonApi=base+`/api/child/lessons/${lesson1}`;
  async function syntheticApprovedMedia(route){
    assert.equal(route.request().method(),"GET");
    const response=await route.fetch();
    assert.equal(response.status(),200,"authorized local learner GET");
    const json=await response.json();
    json.lesson.primaryYoutubeId="CI-test0001";
    json.lesson.fallbackYoutubeId="CI-test0002";
    await route.fulfill({response,json});
  }
  function observeExternal(target) {
    const requests=[];
    target.on("request",request=>{
      const url=new URL(request.url());
      if(![base,api.origin].includes(url.origin)&&!["data:","blob:"].includes(url.protocol))requests.push(url.href);
    });
    return requests;
  }
  await page.route(lessonApi,syntheticApprovedMedia);
  const skipExternal=observeExternal(page);
  await page.goto(base+`/child/lesson/${lesson1}`,{waitUntil:"networkidle"});
  const startResponse = page.waitForResponse(r => r.url().endsWith("/transition") && r.request().method() === "POST");
  await button(page,"Start Lesson").click();
  const started = await startResponse;
  const startedData = await started.json();
  assert.equal(started.status(),200,"start lesson response: "+String(startedData.code || "ok"));
  assert.equal(startedData.nextStep,"watching");
  await button(page,"Watch Video").waitFor();
  assert.deepEqual(skipExternal,[],"Entering the approved video step must not request external content");
  assert.equal(await page.locator("iframe").count(),0);
  assert.equal(await page.locator('script[src*="youtube"]').count(),0);
  assert.equal(await page.getByRole("button",{name:"I Finished Watching",exact:true}).count(),0);

  // A second tab resumes the same lesson at the video step. Render a fake
  // IFrame API locally through interception, then verify actual player calls.
  // Every other external request is still aborted by the existing context.
  const watchPage=await parentContext.newPage();
  await watchPage.setViewportSize({width:360,height:800});
  const watchExternal=observeExternal(watchPage);
  const watchErrors=[];
  watchPage.on("pageerror",error=>watchErrors.push(error.message));
  await watchPage.route(lessonApi,syntheticApprovedMedia);
  await watchPage.route("https://www.youtube.com/iframe_api",route=>route.fulfill({
    status:200,contentType:"application/javascript",body:`
      window.__videoChoiceTest={calls:[],destroyed:[],fail:null};
      window.YT={PlayerState:{ENDED:0},Player:function(mount,options){
        const state=window.__videoChoiceTest;
        state.calls.push({id:options.videoId,host:options.host,autoplay:options.playerVars.autoplay,controls:options.playerVars.controls});
        state.fail=()=>options.events.onError();
        const marker=document.createElement("div");
        marker.dataset.syntheticPlayer=options.videoId;
        mount.appendChild(marker);
        queueMicrotask(()=>options.events.onReady?.());
        return {destroy(){state.destroyed.push(options.videoId);marker.remove();}};
      }};
      window.onYouTubeIframeAPIReady?.();
    `
  }));
  await watchPage.goto(base+`/child/lesson/${lesson1}`,{waitUntil:"networkidle"});
  const watch=button(watchPage,"Watch Video");
  await watch.waitFor();
  assert.deepEqual(watchExternal,[],"Resumed mobile lesson must not request external content");
  for(const choice of [watch,button(watchPage,"Watch Backup Video"),button(watchPage,"Continue to Key Idea")]){
    const rect=await choice.boundingBox();
    assert.ok(rect&&rect.width>=48&&rect.height>=48&&rect.x>=0&&rect.x+rect.width<=361,"mobile video controls have usable tap targets");
  }
  assert.equal(await watchPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await watch.focus();
  await watch.press("Enter");
  await watchPage.locator('[data-synthetic-player="CI-test0001"]').waitFor();
  assert.deepEqual(watchExternal,["https://www.youtube.com/iframe_api"]);
  assert.deepEqual(await watchPage.evaluate(()=>window.__videoChoiceTest.calls),[
    {id:"CI-test0001",host:"https://www.youtube-nocookie.com",autoplay:0,controls:1}
  ]);
  assert.equal(await watchPage.evaluate(()=>document.activeElement?.getAttribute("role")),"status","keyboard focus retained when Watch control disappears");

  // A primary error exposes backup without launching it. Then a backup
  // failure becomes unavailable; continuation remains reachable.
  await watchPage.evaluate(()=>window.__videoChoiceTest.fail());
  const backup=button(watchPage,"Watch Backup Video");
  await backup.waitFor();
  assert.equal(await watchPage.locator('[data-synthetic-player]').count(),0);
  assert.equal(await watchPage.evaluate(()=>window.__videoChoiceTest.calls.length),1);
  await backup.focus();
  await backup.press("Enter");
  await watchPage.locator('[data-synthetic-player="CI-test0002"]').waitFor();
  assert.deepEqual(await watchPage.evaluate(()=>window.__videoChoiceTest.calls.map(x=>x.id)),["CI-test0001","CI-test0002"]);
  await watchPage.evaluate(()=>window.__videoChoiceTest.fail());
  await watchPage.getByRole("heading",{name:"Video unavailable right now"}).waitFor();
  assert.equal(await watchPage.locator('[data-synthetic-player]').count(),0);
  assert.equal(await button(watchPage,"Continue to Key Idea").isEnabled(),true);
  assert.deepEqual(watchErrors,[]);
  await watchPage.close();

  // The original page has never chosen Watch. A genuine local transition to
  // the key idea, and the assessment/reward journey below, must still work.
  await button(page,"Continue to Key Idea").click();
  await button(page,"Start Practice Questions").waitFor();
  assert.deepEqual(skipExternal,[],"Skip must produce no external script, iframe or thumbnail request");
  assert.equal(await page.locator('script[src*="youtube"]').count(),0);
  await page.unroute(lessonApi,syntheticApprovedMedia);
  console.log("PASS optional video: no external request on skip, keyboard/mobile watch choice, explicit safe backup and unavailable continuation; no live YouTube");
  await button(page,"Start Practice Questions").click();

  const attempt = await answerChoice(page,"3","Next Practice Question",true);
  const duplicate = await sameOriginJson(page,`/api/child/lessons/${lesson1}/attempt`,attempt);
  assert.equal(duplicate.status,200); assert.equal(duplicate.data.isCorrect,true);
  const repeatedRows = requireResult(await service.from("attempts").select("id").eq("child_id",childA.id).eq("submission_id",attempt.submissionId),"verify exactly one attempt for replayed submission");
  assert.equal(repeatedRows.length,1);
  await button(page,"Next Practice Question").click();
  await answerChoice(page,"True","Next Practice Question");
  await answerNumber(page,"4","Start Assignment");
  await answerChoice(page,"8","Next Assignment Question");
  await answerChoice(page,"False","Next Assignment Question");
  await answerNumber(page,"6","Finish Lesson");

  await page.getByRole("heading",{name:`Well done, ${childAName}!`,exact:true}).waitFor({timeout:45_000});
  await page.getByText("3 / 3 Correct",{exact:true}).waitFor();
  const saved = await sameOriginJson(page,"/api/child/rewards");
  assert.equal(saved.status,200); assert.equal(saved.data.rewards.stars,3);
  assert.ok(saved.data.rewards.points>0);
  assert.ok(saved.data.rewards.badges.some(b=>b.code==="first_lesson"));
  const run = requireResult(await service.from("lesson_runs").select("id,status,assignment_score").eq("child_id",childA.id).eq("lesson_id",lesson1).eq("status","completed").single(),"verify real finished run");
  assert.equal(run.assignment_score,3);
  const retry = await sameOriginJson(page,`/api/child/lessons/${lesson1}/transition`,{runId:run.id,fromStep:"assignment",toStep:"completed"});
  assert.equal(retry.status,200); assert.equal(retry.data.syncPending,false);
  assert.equal(retry.data.rewards.stars,saved.data.rewards.stars);
  assert.equal(retry.data.rewards.points,saved.data.rewards.points);
  assert.equal((await sameOriginJson(page,`/api/child/lessons/${lesson2}`)).status,200);
  const projection = requireResult(await service.from("child_daily_summary").select("lessons_completed").eq("child_id",childA.id),"verify parent analytics projection");
  assert.ok(projection.some(row=>row.lessons_completed>=1));
  console.log("PASS real browser lesson, server grading, submission idempotency, completion/reward sync, projection and next lesson eligibility");

  await page.getByRole("link",{name:"Open Sticker Book",exact:true}).click();
  await page.getByRole("heading",{name:`${childAName}'s Sticker Book`,exact:true}).waitFor();
  assert.equal(await page.locator("li[data-earned=true]").count(),saved.data.rewards.badges.length);
  await page.screenshot({path:output+"/11j-synthetic-real-rewards.png",fullPage:true});
  await button(page,"Parents").click();
  const gate = page.getByRole("dialog"); await gate.waitFor();
  const legacyGate = await sameOriginJson(page,"/api/family/exit-child-mode",{question:"What is 42 + 19?",answer:61});
  assert.equal(legacyGate.status,400);
  await gate.getByLabel("Parent account password").fill("deliberately-wrong-synthetic-password");
  await gate.getByRole("button",{name:"Unlock",exact:true}).click();
  await gate.getByText("That password did not match. Please try again.").waitFor();
  assert.ok((await parentContext.cookies()).some(c=>c.name===activeCookieName&&c.value));
  assert.equal((await sameOriginJson(page,"/api/admin/curriculum")).status,403);
  await gate.getByLabel("Parent account password").fill(password);
  await gate.getByRole("button",{name:"Unlock",exact:true}).click();
  await page.waitForURL(base+"/family");
  assert.ok(!(await parentContext.cookies()).some(c=>c.name===activeCookieName&&c.value));
  await page.getByRole("link",{name:"Parent Dashboard",exact:true}).click();
  await page.getByText("Lessons Completed",{exact:true}).first().waitFor({timeout:30_000});
  assert.equal((await sameOriginJson(page,"/api/admin/curriculum")).status,403);
  if(restricted)assert.ok((await parentContext.cookies()).some(c=>/^sb-.+-auth-token(?:\.\d+)?$/.test(c.name)),"fresh parent Auth cookie after verified exit");
  if(restricted){
    // Replay the exact earlier learner bearer from an independent HTTP client.
    // A successful parent exit must revoke it server-side, not only delete the
    // browser cookie. The old parent session must still be locked.
    const staleHeaders={cookie:activeCookieName+"="+cookie.value};
    const staleNav=await fetch(base+"/api/child/navigation?view=home",{headers:staleHeaders,redirect:"manual"});
    assert.equal(staleNav.status,401,"consumed learner credential denies navigation in another client");
    assert.equal((await staleNav.json()).code,"UNAUTHORIZED");
    const staleExit=await fetch(base+"/api/family/exit-child-mode",{
      method:"POST",headers:{...staleHeaders,origin:base,host:"127.0.0.1:"+port,"content-type":"application/json"},
      body:JSON.stringify({password}),redirect:"manual",
    });
    assert.equal(staleExit.status,401,"consumed learner credential denies repeated exit");
    assert.equal((await staleExit.json()).code,"UNAUTHORIZED");
    assert.ok(!/sb-.+-auth-token/i.test(staleExit.headers.get("set-cookie")??""),"stale exit must not release fresh parent credentials");
    const oldParentReplay=await fetch(apiUrl+"/rest/v1/parents?select=id",{headers:{apikey:anonKey,authorization:"Bearer "+oldSession.access_token}});
    assert.ok(!oldParentReplay.ok||(await oldParentReplay.json()).length===0,"parent unlock never releases the old Auth lock");
    console.log("PASS consumed learner token cannot be replayed or unlock another client; old parent Auth lock persists");
  }
  console.log("PASS canonical Sticker Book; wrong-password gate denied and valid password unlocks Parent Mode");
  // Exercise actual password-protected withdrawal and renewal through the
  // parent UI, preserving historical consent instead of deleting it.
  await page.goto(base+"/onboarding/consent",{waitUntil:"networkidle"});
  await button(page,"Withdraw Consent").click();
  await page.getByLabel("I confirm I want to withdraw consent and pause learning.").check();
  const withdraw = button(page,"Confirm Consent Withdrawal");
  assert.equal(await withdraw.isDisabled(),true);
  await page.getByLabel("Parent account password").fill(password);
  await withdraw.click();
  await page.getByText("Consent withdrawn",{exact:true}).waitFor();
  const withdrawnRows = requireResult(await service.from("consents").select("revoked_at").eq("parent_id",parentA.id),"verify persisted withdrawal");
  assert.equal(withdrawnRows.length,1);assert.ok(withdrawnRows[0].revoked_at);
  const blockedEntry = await sameOriginJson(page,"/api/family/enter-child-mode",{childId:childA.id});
  assert.equal(blockedEntry.status,403);
  await button(page,"Review and renew consent").click();
  await page.locator("#consent-checkbox").check();
  const renew = button(page,"Accept & Continue to Family Hub");
  assert.equal(await renew.isDisabled(),true);
  await page.getByLabel("Parent account password").fill(password);
  await renew.click();
  await page.waitForURL(base+"/family");
  const consentRecords = requireResult(await service.from("consents").select("consent_version,revoked_at").eq("parent_id",parentA.id),"verify historical and renewed consent");
  assert.equal(consentRecords.length,2);
  assert.ok(consentRecords.every(row=>row.consent_version==="placeholder-0.1"));
  assert.equal(consentRecords.filter(row=>row.revoked_at===null).length,1);
  const repeatedConsent = await sameOriginJson(page,"/api/family/consent",{agreed:true,password});
  assert.equal(repeatedConsent.status,200); assert.equal(repeatedConsent.data.alreadyRecorded,true);
  const recordsAfterRetry = requireResult(await service.from("consents").select("id").eq("parent_id",parentA.id),"verify no duplicate sequential consent");
  assert.equal(recordsAfterRetry.length,2);
  console.log("PASS persisted consent withdrawal blocks learner entry; new password renewal preserves history and retry adds no duplicate");
  // Simulate closed hosted rollout in this disposable database only. A stale
  // active Child Mode session must show a safe exit, never a redirect loop.
  assert.equal((await sameOriginJson(page,"/api/family/enter-child-mode",{childId:childA.id})).status,200);
  requireResult(await service.from("curriculum_runtime_policy").update({allow_placeholder_consent:false}).eq("singleton",true),"close local test consent rollout");
  try{
    await page.goto(base+"/child/home",{waitUntil:"networkidle"});
    await page.getByRole("heading",{name:"Learning is paused",exact:true}).waitFor();
    await button(page,"Parent Unlock for Family Hub").click();
    const pauseGate=page.getByRole("dialog",{name:"Parent Unlock for Family Hub"});
    await pauseGate.getByLabel("Parent account password").fill(password);
    await pauseGate.getByRole("button",{name:"Unlock",exact:true}).click();
    await page.waitForURL(base+"/family");
    const status=await sameOriginJson(page,"/api/family/consent");
    assert.equal(status.data.recorded,true);assert.equal(status.data.enrollmentAllowed,false);
    assert.equal((await sameOriginJson(page,"/api/family/consent",{agreed:true,password})).status,503);
    assert.equal((await sameOriginJson(page,"/api/family/enter-child-mode",{childId:childA.id})).status,403);
  }finally{
    requireResult(await service.from("curriculum_runtime_policy").update({allow_placeholder_consent:true}).eq("singleton",true),"restore disposable local consent rollout");
  }
  console.log("PASS closed consent rollout blocks learning and enrollment, preserves safe parent exit");
  await parentContext.close();

  const adminContext = await context();
  const adminPage = await adminContext.newPage();
  await login(adminPage,admin.email,"/family");
  await adminPage.goto(base+"/admin/curriculum",{waitUntil:"networkidle"});
  await adminPage.getByRole("heading",{name:"Pilot Curriculum Readiness",exact:true}).waitFor();
  await adminPage.getByRole("heading",{name:"Counting Objects from 1 to 10 (Sample)",exact:true}).waitFor({timeout:30_000});
  const report = await sameOriginJson(adminPage,"/api/admin/curriculum");
  assert.equal(report.status,200); assert.ok(report.data.totals.lessons>=1);
  const row = adminPage.locator("li[data-checklist-complete]").filter({has:adminPage.getByRole("heading",{name:"Counting Objects from 1 to 10 (Sample)",exact:true})});
  await row.getByRole("link",{name:/Review videos/}).click();
  await adminPage.waitForURL(base+`/admin/content?lesson=${lesson1}`);
  await adminPage.getByLabel("Filter candidates by lesson").waitFor();
  assert.equal(await adminPage.getByLabel("Filter candidates by lesson").inputValue(),lesson1);
  // Real admin authoring UI: save an incomplete synthetic draft. No review,
  // publishing, external media or learner-visible change from this browser.
  await adminPage.getByRole("link",{name:"Draft & Publish",exact:true}).click();
  await adminPage.getByRole("heading",{name:"Draft & Publish Curriculum",exact:true}).waitFor();
  const syntheticDraftKey="ci-draft-"+runTag.slice(0,12);
  const draftPack={schemaVersion:1,publicationStatus:"draft_only",alignmentStatus:"educator_review_required",lessons:[
    {key:syntheticDraftKey,grade:"grade_1",subject:"mathematics",title:"Synthetic incomplete draft",shortExplanation:"Not approved for children.",
      sequence:98,publicationStatus:"draft_only",reviewStatus:"educator_review_required",
      objectives:[{key:"synthetic-objective",description:"Count synthetic objects."}],questions:[],
      mediaReview:{status:"human_review_required",primary:null,backup:null}}
  ]};
  let importedWrites=0;
  const detectWrite=req=>{if(req.url().includes("/api/admin/curriculum/drafts")&&req.method()==="POST")importedWrites++;};
  adminPage.on("request",detectWrite);
  await adminPage.getByLabel("Private draft pack (.json)").setInputFiles({name:"synthetic-review.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(draftPack))});
  await adminPage.getByLabel("Choose one draft lesson").selectOption(syntheticDraftKey);
  await adminPage.getByRole("button",{name:"Load Lesson Into New Draft",exact:true}).click();
  await adminPage.getByText(/Lesson loaded into the editor only/).waitFor();
  assert.equal(await adminPage.getByLabel("Stable content key").inputValue(),syntheticDraftKey);
  assert.equal(importedWrites,0,"Import must not send a save request");
  assert.equal(await adminPage.getByRole("button",{name:"Save Draft Revision",exact:true}).isDisabled(),true);
  await adminPage.getByLabel("Curriculum topic").selectOption("d0000000-0000-0000-0000-000000000001");
  assert.equal(await adminPage.getByLabel("Curriculum topic").locator("option").filter({hasText:/Grade 2/}).count(),0);
  assert.equal(JSON.parse(await adminPage.getByLabel("Lesson draft JSON").inputValue()).videos.length,0);
  await adminPage.getByRole("button",{name:"Save Draft Revision",exact:true}).click();
  await adminPage.getByText("Draft saved. Nothing was published.",{exact:true}).waitFor();
  assert.equal(await adminPage.getByRole("button",{name:"Approve Exact Revision",exact:true}).isDisabled(),true);
  assert.equal(importedWrites,1,"Only explicit draft save may send one POST");
  adminPage.off("request",detectWrite);
  console.log("PASS local educator pack load, grade/subject mapping, explicit draft save and no automatic publishing");
  // Published synthetic fixture only; no external media is accessed.
  // Then verify the actual answer-bank browser save, password review and revoke.
  const bankPayload={title:"Synthetic Owl review fixture",shortExplanation:"Count each object one time.",orderIndex:97,
    objectives:[{key:"count-objects",description:"Count objects one by one"}],
    questions:Array.from({length:10},(_,i)=>({objectiveKey:"count-objects",isAssignment:i>=5,orderIndex:i%5+1,
      prompt:`Synthetic count fixture ${i+1}.`,type:"number_entry",options:[],correctAnswer:String(i+1),explanation:"Synthetic test answer."})),
    videos:[
      {youtubeId:"CI-test0001",channelId:"UC0000000000000000000000",channelTitle:"Synthetic channel",title:"Synthetic primary fixture",durationSeconds:120,madeForKids:true,embeddable:true,hasCaptions:true,humanReviewed:true,reviewEvidence:"Synthetic CI evidence only; no live playback."},
      {youtubeId:"CI-test0002",channelId:"UC0000000000000000000000",channelTitle:"Synthetic channel",title:"Synthetic backup fixture",durationSeconds:120,madeForKids:true,embeddable:true,hasCaptions:true,humanReviewed:true,reviewEvidence:"Synthetic CI evidence only; no live playback."}
    ]};
  const bankDraftData=requireResult(await service.rpc("save_curriculum_draft",{p_admin_id:admin.id,p_draft_id:null,
    p_content_key:"ci-bank-"+runTag.slice(0,12),p_version:1,p_topic_id:"d0000000-0000-0000-0000-000000000001",p_expected_revision:0,p_payload:bankPayload}),"save synthetic answer bank curriculum");
  const bankDraft=Array.isArray(bankDraftData)?bankDraftData[0]:bankDraftData;
  const bankProof={p_admin_id:admin.id,p_draft_id:bankDraft.id,p_expected_revision:1};
  requireResult(await service.rpc("review_curriculum_draft",{...bankProof,p_review_note:"Synthetic educator and media fixture only."}),"review synthetic curriculum");
  const bankLessonId=requireResult(await service.rpc("publish_curriculum_draft",bankProof),"publish synthetic curriculum");
  try{
    await adminPage.getByRole("link",{name:"Owl Answer Bank",exact:true}).click();
    await adminPage.getByRole("heading",{name:"Owl Tutor Answer Bank",exact:true}).waitFor();
    await adminPage.getByLabel("Published lesson",{exact:true}).selectOption(bankLessonId);
    await adminPage.getByRole("heading",{name:"Reviewed source: Synthetic Owl review fixture",exact:true}).waitFor();
    const syntheticBankPack={format:"kidzilla-private-owl-drafts-v1",status:"unreviewed_drafts_only",responses:[{
      lessonKey:"ci-bank-"+runTag.slice(0,12),sourceHash:createHash("sha256").update(JSON.stringify({title:bankPayload.title,explanation:bankPayload.shortExplanation,objectives:bankPayload.objectives.map(o=>o.description)})).digest("hex"),
      mode:"explain_simply",draftReply:"Count each object only one time.",educatorReview:"pending"}]};
    let bankWrites=0;
    const watchBank=req=>{if(req.url().includes("/api/admin/tutor-bank")&&req.method()==="POST")bankWrites++;};
    adminPage.on("request",watchBank);
    await adminPage.getByLabel("Private Owl draft pack (.json)",{exact:true}).setInputFiles({name:"synthetic-owl-drafts.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(syntheticBankPack))});
    await adminPage.getByText(/Draft loaded locally/).waitFor();
    assert.equal(await adminPage.getByLabel("Answer (maximum 60 words)",{exact:true}).inputValue(),"Count each object only one time.");
    assert.equal(bankWrites,0,"Import must remain local until explicit save");
    await button(adminPage,"Save new draft").click();
    await adminPage.getByText("New draft saved. It cannot be shown to children.",{exact:true}).waitFor();
    assert.equal(await button(adminPage,"Approve exact revision").isDisabled(),true);
    await adminPage.getByLabel(/An educator reviewed this exact reply/).check();
    await adminPage.getByLabel("Review or revocation reason").fill("Synthetic educator review only.");
    await adminPage.getByLabel("Admin password",{exact:true}).fill(password);
    await button(adminPage,"Approve exact revision").click();
    await adminPage.getByText("Exact answer revision approved. Runtime activation remains separate.",{exact:true}).waitFor();
    assert.equal(await adminPage.getByLabel("Answer (maximum 60 words)",{exact:true}).isDisabled(),true);
    await adminPage.getByLabel(/I confirm this answer must no longer be served/).check();
    await adminPage.getByLabel("Review or revocation reason").fill("Synthetic withdrawal test.");
    await adminPage.getByLabel("Admin password",{exact:true}).fill(password);
    await button(adminPage,"Revoke answer").click();
    await adminPage.getByText("Answer revoked. Children cannot retrieve it.",{exact:true}).waitFor();
    const stored=requireResult(await service.from("reviewed_tutor_answers").select("status,revision").eq("lesson_id",bankLessonId).single(),"verify synthetic bank revocation");
    assert.equal(stored.status,"revoked");assert.equal(stored.revision,1);
    assert.equal(bankWrites,3,"Only explicit save, approval, revocation write");adminPage.off("request",watchBank);
    console.log("PASS real Owl Answer Bank browser save, exact educator approval and revocation; no provider traffic");
  }finally{
    requireResult(await service.rpc("retire_curriculum_draft",{...bankProof,p_note:"Retire isolated synthetic browser fixture."}),"retire synthetic bank fixture");
  }
  await adminContext.close();
  console.log("PASS real admin readiness and scoped review queue navigation; no live content changes");
} finally {
  if (browser) await browser.close().catch(()=>{});
  if (server && server.exitCode===null) {
    const stopped = once(server,"exit");
    server.kill("SIGTERM");
    await Promise.race([stopped,delay(5000)]);
    if (server.exitCode===null) server.kill("SIGKILL");
  }
  if(restricted){
    const reset=await service.from("curriculum_runtime_policy").update({enforce_learner_session_locks:false}).eq("singleton",true);
    if(reset.error)cleanupFailed=true;
  }
  for (const id of createdUsers.reverse()) {
    const result = await service.auth.admin.deleteUser(id);
    if (result.error) cleanupFailed=true;
  }
  if (cleanupFailed) throw new Error("Synthetic local-test account cleanup failed; inspect runner-local database.");
}
