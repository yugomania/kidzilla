import {describe,it,expect} from "vitest";
import {NextResponse} from "next/server";
import {getActiveChildCookieOptions} from "./admin-auth";
import {learnerCookieOptions} from "./learner-credential";
describe("session cookie expiry",()=>{
  it("serializes both Max-Age=0 and an explicit past expiry so cookie reparsing cannot turn removal into a session cookie",()=>{
    const response=NextResponse.json({});
    response.cookies.set("synthetic-legacy","",getActiveChildCookieOptions(0));
    response.cookies.set("synthetic-learner","",learnerCookieOptions(0));
    const header=response.headers.get("set-cookie")??"";
    expect((header.match(/Expires=Thu, 01 Jan 1970 00:00:00 GMT/g)??[]).length).toBe(2);
    expect((header.match(/Max-Age=0/g)??[]).length).toBe(2);
  });
});
