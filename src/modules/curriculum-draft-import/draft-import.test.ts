import {describe,expect,it} from "vitest";
import {parsePrivateDraftPack,compatibleImportTopic,MAX_PRIVATE_DRAFT_PACK_BYTES} from "./index";
import {validateCurriculumPublication} from "@/modules/curriculum-publication";
const lesson={key:"synthetic-counting",grade:"grade_1",subject:"mathematics",title:"Synthetic counting",shortExplanation:"Count every object one time.",sequence:1,publicationStatus:"draft_only",reviewStatus:"educator_review_required",mediaReview:{status:"human_review_required",primary:null,backup:null},objectives:[{key:"synthetic-counting-o1",description:"Count objects."}],questions:[{objectiveKey:"synthetic-counting-o1",isAssignment:false,orderIndex:1,type:"multiple_choice",prompt:"Synthetic question",options:["fixture a","fixture b"],correctAnswer:"fixture a",explanation:"Synthetic example only.",status:"draft"}]};
function pack(lessons:unknown[]=[lesson],extras={}){return JSON.stringify({schemaVersion:1,publicationStatus:"draft_only",alignmentStatus:"educator_review_required",lessons,...extras});}
describe("private educator draft pack loader",()=>{
  it("projects only one source's allowed authoring fields; leaves all review and videos unset",()=>{
    const [draft]=parsePrivateDraftPack(pack([{...lesson,adminId:"do-not-import",videos:["do-not-import"],reviewedRevision:99,questions:[{...lesson.questions[0],privateMetadata:"do-not-import"}]}]));
    expect(draft.key).toBe(lesson.key);expect(draft.payload.videos).toEqual([]);
    expect(draft.payload.questions[0].correctAnswer).toBe("fixture a");
    expect(JSON.stringify(draft)).not.toContain("do-not-import");
    expect(validateCurriculumPublication(draft.payload)).toContain("Select a distinct primary and backup video.");
  });
  it.each([
    pack([lesson],{publicationStatus:"published"}),
    pack([{...lesson,reviewStatus:"approved"}]),
    pack([{...lesson,publicationStatus:"published"}]),
    pack([{...lesson,mediaReview:{status:"human_review_required",primary:"fake",backup:null}}]),
    pack([{...lesson,questions:[{...lesson.questions[0],status:"approved"}]}]),
    pack([{...lesson,questions:[{...lesson.questions[0],objectiveKey:"wrong"}]}]),
    pack([lesson,lesson]),
    pack([{...lesson,questions:[lesson.questions[0],lesson.questions[0]]}]),
    pack([{...lesson,grade:"other"}]),
    pack([{...lesson,questions:[{...lesson.questions[0],options:[{left:"x",right:"y"}]}]}]),
    "not JSON",
    "x".repeat(MAX_PRIVATE_DRAFT_PACK_BYTES+1),
  ])("refuses malformed or non-draft input (case %#)",raw=>expect(()=>parsePrivateDraftPack(raw)).toThrow("Invalid private draft pack"));
  it("matches only correct grade and subject, not an adjacent curriculum",()=>{
    const [draft]=parsePrivateDraftPack(pack());
    expect(compatibleImportTopic(draft,{grade:"Grade 1",subject:"Mathematics"})).toBe(true);
    expect(compatibleImportTopic(draft,{grade:"Primary 1",subject:"mathematics"})).toBe(true);
    expect(compatibleImportTopic(draft,{grade:"Grade 2",subject:"Mathematics"})).toBe(false);
    expect(compatibleImportTopic(draft,{grade:"Grade 1",subject:"English"})).toBe(false);
  });
});
