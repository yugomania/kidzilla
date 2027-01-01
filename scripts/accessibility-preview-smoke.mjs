import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BROWSER_BASE_URL || "http://127.0.0.1:3001";
const output = process.env.BROWSER_RESULTS_DIR || "browser-results";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}),
});

const routes = ["/preview/child-home", "/preview/subject", "/preview/lesson", "/preview/assessment", "/preview/rewards", "/preview/family", "/preview/parent-dashboard", "/preview/curriculum", "/preview/admin"];
const failures = [];
async function audit(page, route, width) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const img of document.images) { img.loading = "eager"; await img.decode().catch(() => {}); }
  });
  const report = await page.evaluate(() => {
    const root = document.querySelector("[data-public-site]") ?? document.body;
    const visible = e => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && !e.closest("[hidden], [aria-hidden=true], .sr-only");
    return {
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      nestedControls: [...root.querySelectorAll("a button, a a, button a, button button")].filter(visible).map(e => e.textContent.trim().slice(0,80)),
      targets: [...root.querySelectorAll("button,a,select,input:not([type=hidden]),summary")].filter(e => visible(e) && !e.disabled).map(e => {
        // A native checkbox/radio's associated label is also clickable; measure
        // the actual target rather than the browser's small indicator glyph.
        const target = e.matches('input[type="checkbox"],input[type="radio"]') ? e.labels?.[0] ?? e : e;
        const rect = target.getBoundingClientRect();
        return {text:(target.textContent.trim() || e.getAttribute("aria-label") || e.getAttribute("id") || e.tagName).slice(0,70),w:Math.round(rect.width),h:Math.round(rect.height)};
      }).filter(t=>t.w<48 || t.h<48),
      fonts: [...root.querySelectorAll("*")].filter(e => visible(e) &&
        [...e.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim()) &&
        parseFloat(getComputedStyle(e).fontSize) < 15.9).map(e => ({ text: e.textContent.trim().slice(0,70), font: getComputedStyle(e).fontSize })),
      clipped: [...root.querySelectorAll("button,a,select,input:not([type=hidden]),summary")].filter(e => {
        if (!visible(e)) return false;const r=e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth+1;
      }).map(e => e.textContent.trim().slice(0,80)),
      brokenImages: [...document.images].filter(i => !i.complete || !i.naturalWidth).map(i=>i.getAttribute("src")),
    };
  });
  if (report.overflow || Object.values(report).some(x=>Array.isArray(x)&&x.length)) {
    failures.push({route,width,report});
    console.log("ACCESSIBILITY GAPS", route,width,JSON.stringify(report));
  } else console.log("PASS accessibility",route,width);
}

try {
  for (const width of [360,768,1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const runtimeErrors = [];
    const liveRequests = [];
    page.on("pageerror", err => runtimeErrors.push(err.message));
    page.on("request", req => { if (/^\/api\/(child|family|admin)\//.test(new URL(req.url()).pathname)) liveRequests.push(req.url()); });
    await page.route("**/api/child/**", r=>r.abort()); await page.route("**/api/family/**",r=>r.abort()); await page.route("**/api/admin/**",r=>r.abort());
    for(const route of routes) {
      const response = await page.goto(base+route, {waitUntil:"networkidle"});
      assert.equal(response.status(),200,route);
      await page.getByText("Dev Preview",{exact:true}).waitFor();
      await audit(page,route,width);
    }

    // Optional video preview must remain entirely first-party. Check both
    // keyboard choices and mobile/tablet/desktop layouts; the live-backend
    // smoke covers actual provider-library interception separately.
    const videoRequests=[];
    const recordVideo=request=>{
      const url=new URL(request.url());
      if(url.origin!==new URL(base).origin&&!["data:","blob:"].includes(url.protocol))videoRequests.push(url.href);
    };
    const protectVideo=route=>{
      const url=new URL(route.request().url());
      return url.origin===new URL(base).origin||["data:","blob:"].includes(url.protocol)?route.fallback():route.abort();
    };
    page.on("request",recordVideo);
    await page.route("**/*",protectVideo);
    await page.goto(base+"/preview/lesson",{waitUntil:"networkidle"});
    await page.getByRole("button",{name:"2. Video",exact:true}).click();
    await page.getByRole("heading",{name:"Lesson Video (Optional)"}).waitFor();
    await audit(page,"optional video choice",width);
    const explicitWatch=page.getByRole("button",{name:"Watch Video",exact:true});
    await explicitWatch.focus();await explicitWatch.press("Enter");
    await page.getByText("Offline preview of the embedded YouTube player.",{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute("role")),"status");
    await audit(page,"optional video opened preview",width);
    await page.getByRole("button",{name:"Watch Backup Video",exact:true}).click();
    await page.getByText("Offline preview of our approved backup video player.",{exact:true}).waitFor();
    await audit(page,"optional backup preview",width);
    await page.getByRole("button",{name:"Still Won't Play?",exact:true}).click();
    await page.getByRole("heading",{name:"Video unavailable right now"}).waitFor();
    await audit(page,"optional video unavailable",width);
    await page.getByRole("button",{name:"Continue to Key Idea",exact:true}).click();
    await page.getByRole("heading",{name:"Lesson Key Idea",exact:true}).waitFor();
    assert.deepEqual(videoRequests,[],"Preview video decisions must not load outside media");
    await page.unroute("**/*",protectVideo);
    page.off("request",recordVideo);
    console.log("PASS optional video preview keyboard choice and skip",width);

    await page.goto(base+"/preview/family",{waitUntil:"networkidle"});
    const add = page.getByRole("button",{name:"Add Child Profile",exact:true});
    await add.click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await page.waitForFunction(()=>document.activeElement?.id==="child-first-name");
    const avatar = dialog.getByRole("radio",{name:"Leo"});
    await avatar.focus();
    await avatar.press("ArrowRight");
    const selected = dialog.getByRole("radio",{checked:true});
    assert.equal(await selected.count(),1);
    assert.equal(await selected.evaluate(e=>e===document.activeElement),true);
    const grade = dialog.getByRole("group",{name:"School grade"});
    await grade.getByRole("button",{name:/Grade 2/}).click();
    assert.equal(await grade.getByRole("button",{name:/Grade 2/}).getAttribute("aria-pressed"),"true");
    // Keyboard focus remains inside even when tabbing repeatedly across modal controls.
    for(let i=0;i<22;i++){await page.keyboard.press("Tab");assert.equal(await dialog.evaluate(el=>el.contains(document.activeElement)),true)}
    await page.screenshot({path:`${output}/11i-family-modal-${width}.png`,fullPage:true});
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    assert.equal(await add.evaluate(e=>e===document.activeElement),true);

    await page.goto(base+"/preview/parent-dashboard",{waitUntil:"networkidle"});
    await page.getByRole("button", {name:"Error", exact:true}).click();
    await page.getByText("Dashboard temporarily unavailable", {exact:true}).waitFor();
    assert.equal(await page.getByText("Lessons Completed", {exact:true}).count(), 0, "Failed dashboard must not render zero-valued progress");
    await page.screenshot({path:`${output}/11j-dashboard-unavailable-${width}.png`,fullPage:true});
    await page.getByRole("button",{name:"Try Again",exact:true}).click();
    const deleteButton = page.getByRole("button", {name:/Delete .*Profile & Data/}).first();
    await deleteButton.click();
    const deleteDialog = page.getByRole("dialog");
    await deleteDialog.waitFor();
    await page.waitForFunction(()=>document.activeElement?.hasAttribute("data-dialog-cancel"));
    assert.equal(await deleteDialog.getByRole("button",{name:"Confirm Permanent Delete"}).isDisabled(), true);
    const typedName = await deleteDialog.getByLabel("Type child first name to confirm deletion").getAttribute("placeholder");
    await deleteDialog.getByLabel("Type child first name to confirm deletion").fill(typedName);
    assert.equal(await deleteDialog.getByRole("button",{name:"Confirm Permanent Delete"}).isDisabled(), true);
    await deleteDialog.getByLabel("Preview password").fill("incorrect-preview");
    await deleteDialog.getByRole("button",{name:"Confirm Permanent Delete"}).click();
    await deleteDialog.getByText("That preview password did not match.").waitFor();
    assert.equal(await deleteDialog.getByLabel("Preview password").inputValue(),"");
    await page.screenshot({path:`${output}/11j-delete-reauth-${width}.png`,fullPage:true});
    await page.keyboard.press("Shift+Tab");
    assert.equal(await deleteDialog.evaluate(e=>e.contains(document.activeElement)),true);
    await page.keyboard.press("Escape");
    await deleteDialog.waitFor({state:"hidden"});
    assert.equal(await deleteButton.evaluate(e=>e===document.activeElement),true);

    await page.goto(base+"/preview/rewards",{waitUntil:"networkidle"});
    const gate = page.getByRole("button",{name:"Parents",exact:true});
    await gate.click();
    const parentDialog=page.getByRole("dialog");
    await parentDialog.waitFor();
    await page.waitForFunction(()=>document.activeElement?.id==="parent-gate-answer");
    for(let i=0;i<8;i++){await page.keyboard.press("Tab");assert.equal(await parentDialog.evaluate(e=>e.contains(document.activeElement)),true)}
    await page.keyboard.press("Escape");
    await parentDialog.waitFor({state:"hidden"});
    assert.equal(await gate.evaluate(e=>e===document.activeElement),true);
    const reduced = await page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
    assert.equal(reduced,true);

    // Browser test stub: simulate an online-only voice plus a local device voice.
    // No actual text/audio leaves the browser.
    await page.evaluate(()=>{
      const state={spoken:[],canceled:0};
      Object.defineProperty(window,"__localSpeechTest",{value:state,configurable:true});
      Object.defineProperty(window,"speechSynthesis",{value:{
        getVoices:()=>[{lang:"en-NG",localService:false,default:true},{lang:"en-GB",localService:true,default:false}],
        speak:utterance=>{state.spoken.push({local:utterance.voice.localService,lang:utterance.lang})},
        cancel:()=>{state.canceled++},
      },configurable:true});
      Object.defineProperty(window,"SpeechSynthesisUtterance",{value:class{constructor(text){this.text=text}},configurable:true});
    });
    const speaker=page.getByRole("button",{name:"Read sticker book summary aloud"});
    await speaker.click();
    assert.equal(await page.getByRole("button",{name:"Stop reading aloud"}).getAttribute("aria-pressed"),"true");
    assert.deepEqual(await page.evaluate(()=>window.__localSpeechTest.spoken),[{local:true,lang:"en-GB"}]);
    await page.getByRole("button",{name:"Stop reading aloud"}).click();
    assert.equal(await speaker.getAttribute("aria-pressed"),"false");
    await page.evaluate(()=>{window.speechSynthesis.getVoices=()=>[{lang:"en-NG",localService:false,default:true}]});
    await speaker.click();
    await page.getByText("No local voice",{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__localSpeechTest.spoken.length),1,"cloud voice must not be selected");
    await audit(page,"rewards read-aloud fallback",width);
    assert.deepEqual(runtimeErrors,[]);
    assert.deepEqual(liveRequests,[]);
    console.log("PASS focus trap, focus restoration, avatar arrow keys, local-only read aloud",width);
    await page.close();
  }
  assert.deepEqual(failures,[],"Some routes have accessibility gaps");
} finally {await browser.close()}
