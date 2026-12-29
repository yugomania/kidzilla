import {describe,it,expect} from "vitest";
import {loadMatchingTutorDraft} from "./index";
const match={contentKey:"count",sourceHash:"b".repeat(64),mode:"example" as const};
const answer={lessonKey:"count",sourceHash:match.sourceHash,mode:"example",draftReply:"Count each object once.",educatorReview:"pending"};
const pack=(responses:unknown[],status="unreviewed_drafts_only")=>JSON.stringify({format:"kidzilla-private-owl-drafts-v1",status,responses});
describe("private tutor bank import",()=>{
 it("extracts only exact source/mode and reply, never approval fields",()=>{
   expect(loadMatchingTutorDraft(pack([{...answer,approved:true,adminId:"forged"}]),match)).toBe(answer.draftReply);
 });
 it("rejects duplicate, wrong source or mode, approved pack and malformed content",()=>{
   for(const input of [pack([answer,answer]),pack([{...answer,sourceHash:"a".repeat(64)}]),pack([{...answer,mode:"explain_simply"}]),pack([{...answer,educatorReview:"approved"}]),pack([answer],"published"),"invalid"]){
     expect(loadMatchingTutorDraft(input,match)).toBeNull();
   }
 });
});
