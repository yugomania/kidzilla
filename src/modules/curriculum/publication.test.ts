import { describe,expect,it } from "vitest";
import { validateCurriculumPublication } from "./publication";

function fixture(){
  const pairs=[{left:"a",right:"1"},{left:"b",right:"2"}];
  return {title:"Synthetic publication fixture",shortExplanation:"A private test lesson for review validation.",orderIndex:12,
    objectives:[{key:"a",description:"Synthetic objective one"},{key:"b",description:"Synthetic objective two"}],
    questions:Array.from({length:10},(_,i)=>{
      const common={objectiveKey:i%2?"a":"b",isAssignment:i>=5,orderIndex:i%5+1,prompt:"Synthetic prompt "+i,explanation:"Synthetic answer explanation."};
      if(i%4===0)return {...common,type:"number_entry",options:[],correctAnswer:"2"};
      if(i%4===1)return {...common,type:"multiple_choice",options:["a","b"],correctAnswer:"a"};
      if(i%4===2)return {...common,type:"true_false",options:["True","False"],correctAnswer:"True"};
      return {...common,type:"tap_to_match",options:pairs,correctAnswer:JSON.stringify(pairs)};
    }),
    videos:["CI-test0001","CI-test0002"].map(youtubeId=>({youtubeId,channelId:"UC0000000000000000000000",channelTitle:"Synthetic channel",title:"Synthetic media fixture",durationSeconds:120,madeForKids:true,embeddable:true,hasCaptions:true,humanReviewed:true,reviewEvidence:"Synthetic CI evidence, not a real video."}))};
}
describe("curriculum publication readiness validation",()=>{
  it("accepts a structurally complete synthetic draft with all four question formats",()=>{
    expect(validateCurriculumPublication(fixture())).toEqual([]);
  });
  it("rejects an incomplete draft even when title is present",()=>{
    const f=fixture();f.questions=[];f.videos=[];
    const issues=validateCurriculumPublication(f);
    expect(issues.join(" ")).toMatch(/at least 5 practice and 5 assignment/);
    expect(issues.join(" ")).toMatch(/primary and backup/);
  });
  it("rejects seeded placeholders, duplicate videos, unreviewed media and out-of-range duration",()=>{
    const f=fixture();f.videos[0].youtubeId="DR-cfDsHCGA";f.videos[1].youtubeId="DR-cfDsHCGA";f.videos[1].humanReviewed=false;f.videos[1].durationSeconds=999;
    expect(validateCurriculumPublication(f).filter(s=>s.startsWith("Video"))).toHaveLength(2);
  });
  it("rejects ambiguous case-only choices, duplicate prompt/order and missing objective coverage",()=>{
    const f=fixture();f.questions[1].options=["a","A"];f.questions[2].prompt=f.questions[1].prompt;f.questions[2].orderIndex=f.questions[1].orderIndex;
    for(const q of f.questions)q.objectiveKey="a";
    const issues=validateCurriculumPublication(f).join(" ");
    expect(issues).toMatch(/ambiguous/);expect(issues).toMatch(/duplicates/);expect(issues).toMatch(/Each objective/);
  });
  it("rejects altered matching answer keys or signed decimal numeric input unavailable in the MVP keypad",()=>{
    const f=fixture();f.questions[0].correctAnswer="-2.5";f.questions[3].correctAnswer="[]";
    expect(validateCurriculumPublication(f).filter(s=>s.includes("invalid or ambiguous"))).toHaveLength(2);
  });
});
