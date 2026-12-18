import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const base = process.env.BROWSER_BASE_URL || "http://127.0.0.1:3000";
await mkdir("browser-results", { recursive: true });
const browser = await chromium.launch({headless:true});
try {
  for (const width of [360, 768, 1440]) {
    const context = await browser.newContext({viewport:{width,height:900}, deviceScaleFactor:1});
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    for (const [route,heading] of [["/","Big adventures for little learners."],["/auth/login","Parent Log In"],["/auth/signup","Create Parent Account"],["/auth/forgot-password","Reset your password"],["/auth/reset-password","Choose a new password"]]) {
      const response = await page.goto(base+route,{waitUntil:"domcontentloaded"});
      assert.ok(response?.ok(), route+" returned "+response?.status());
      await page.getByRole("heading",{name:heading,exact:true}).waitFor();
      await page.evaluate(async()=>{await document.fonts.ready; await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));});
      const state = await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth,broken:[...document.images].filter(i=>!i.complete||i.naturalWidth===0).map(i=>i.getAttribute("src")),art:[...document.images].filter(i=>i.getAttribute("src")?.includes("/assets/")).length}));
      await page.screenshot({path:"browser-results/"+width+"-"+(route==="/"?"home":route.split("/").at(-1))+".png",fullPage:true});
      assert.ok(state.width<=state.viewport+1, route+" horizontal overflow at "+width+": "+state.width);
      assert.deepEqual(state.broken,[],route+" broken images");
      if(["/","/auth/login","/auth/signup"].includes(route)) assert.ok(state.art>=1,route+" missing artwork");
      if(route==="/auth/login"||route==="/auth/signup"){
        const input = page.locator('input[autocomplete="'+(route.endsWith("login")?"current-password":"new-password")+'"]');
        await page.getByRole("button",{name:"Show password",exact:true}).click();
        assert.equal(await input.getAttribute("type"),"text");
        await page.getByRole("button",{name:"Hide password",exact:true}).click();
        assert.equal(await input.getAttribute("type"),"password");
      }
      console.log("PASS",width,route);
    }
    await page.goto(base+"/");
    await page.getByRole("link",{name:"Get started",exact:true}).click();
    await page.waitForURL("**/auth/signup");
    await page.goto(base+"/auth/login");
    await page.getByRole("link",{name:"Forgot password?",exact:true}).click();
    await page.waitForURL("**/auth/forgot-password");
    assert.deepEqual(errors,[],"Browser runtime errors at "+width);
    await context.close();
  }
} finally { await browser.close(); }
