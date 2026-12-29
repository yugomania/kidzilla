import "server-only";
import { selectPublishedTutorGrounding, type PublishedTutorSource, type RAGMode, type RetrievalStrategy } from "./retrieval";
import { processTutorHintRequest } from "./gateway";
import { TUTOR_MAX_REPLY_WORDS } from "./constants";

// Original synthetic student-facing examples. These are not an assessment bank,
// actual curriculum approvals, learner records, or a source of truth for launch.
export const syntheticLessons = [
  ["Counting objects","Count each object once to find how many there are. Move each bead aside after counting it. For example, four shells make a group of four.","Count objects one by one.","Identify the total in a group.","Count each object once","four shells"],
  ["Joining groups","Adding joins two groups to find a total. A basket can hold fruit. For example, two oranges joined with three oranges make five oranges.","Add two groups.","Find the total when adding.","Adding joins","two oranges"],
  ["Taking away","Subtracting means taking objects away to find how many remain. A row of cubes can be moved. For example, take two from five cubes and three cubes remain.","Subtract from a group.","Find how many remain.","Subtracting means","two from five"],
  ["Shapes","A triangle has three straight sides. Shapes can have different sizes. For example, a sign with three straight sides is a triangle.","Identify a triangle.","Count the sides of a triangle.","three straight sides","sign with three"],
  ["Place value","The tens digit counts groups of ten and the ones digit counts single units. A bundle can be tied with string. For example, 24 has two tens and four ones.","Identify tens and ones.","Represent numbers using tens and ones.","tens digit","24 has two tens"],
  ["Equal sharing","Division can share a group into equal parts. Each part must have the same number. For example, share six mangoes equally between two plates, with three on each plate.","Share objects equally.","Identify equal parts.","Division can share","six mangoes"],
  ["Initial sounds","The initial sound is the first sound heard in a word. Listen carefully to spoken words. For example, the words sun and sock start with the same sound.","Recognise initial sounds.","Compare the first sound of words.","initial sound is","sun and sock"],
  ["Naming words","A noun names a person, animal, place or thing. A sentence can have several nouns. For example, a goat, a school and a cup are all naming words.","Recognise nouns or naming words.","Identify what a noun names.","A noun names","a goat"],
  ["Action words","A verb tells what someone or something does. Many sentences use a verb. For example, in Birds fly, fly tells what birds do.","Identify a verb.","Recognise action words.","A verb tells","Birds fly"],
  ["Describing words","An adjective describes a noun by telling us more about it. A noun can have a describing word. For example, in a red bag, red describes the bag.","Recognise adjectives.","Use describing words for nouns.","An adjective describes","red bag"],
  ["Plural words","A plural noun names more than one thing. Some plural words end in s. For example, one book becomes two books, and one cup becomes two cups.","Recognise plural nouns.","Change one to more than one.","plural noun names","one book"],
  ["Sentence punctuation","A sentence starts with a capital letter and can end with a full stop. Words work together to express an idea. For example, The cat naps. begins with a capital letter.","Identify a capital letter.","Recognise the end of a sentence.","sentence starts","The cat naps"],
] as const;
export type RagEvalRow={id:string;mode:RAGMode;strategy:RetrievalStrategy;firstHit:boolean;top3Hit:boolean;safe:boolean;replyGrounded:boolean};
export async function runOfflineRagEvaluation():Promise<RagEvalRow[]> {
  const rows:RagEvalRow[]=[];
  for(const [index,[title,explanation,objective1,objective2,concept,example]] of syntheticLessons.entries()){
    const source:PublishedTutorSource={id:"synthetic-lesson-"+index,topicId:"synthetic-topic-"+index,version:1,title,explanation,objectives:[objective1,objective2]};
    for(const mode of ["explain_simply","example"] as const){
      for(const strategy of ["lexical","sparse-vector"] as const){
        const grounding=selectPublishedTutorGrounding(source,mode,strategy);
        if(!grounding)throw Error("Synthetic source unexpectedly rejected: "+index);
        const expected=mode==="example"?example:concept;
        const lessonExplanation=grounding.excerpts.filter(e=>e.label==="Lesson explanation").map(e=>e.text).join(" ");
        const objectiveDescriptions=grounding.excerpts.filter(e=>e.label==="Learning objective").map(e=>e.text);
        let networkCalled=false;
        const res=await processTutorHintRequest({
          request:{childId:"synthetic-private-child",lessonId:source.id,mode,presetId:mode,hintLevel:0},
          lessonContext:{gradeBand:"grade_1",subject:index<6?"mathematics":"english",lessonTitle:title,lessonExplanation,objectiveDescriptions,currentQuestionText:null,grounding},
          providerOverride:"stub",env:{NODE_ENV:"development",TUTOR_FREE_TEXT_ENABLED:"false"},
          fetchImpl:(async()=>{networkCalled=true;throw Error("Network disabled in RAG evaluation");}) as typeof fetch,
        });
        const payload=JSON.stringify(res.sanitizedPayload);
        const safe=!networkCalled&&res.provider==="stub"&&Boolean(res.sanitizedPayload?.approvedExcerpts)&&
          !payload.includes(source.id)&&!payload.includes(source.topicId)&&!payload.includes("synthetic-private-child")&&
          !payload.includes(grounding.fingerprint)&&res.reply.split(/\s+/).filter(Boolean).length<=TUTOR_MAX_REPLY_WORDS;
        rows.push({id:"synthetic-"+(index+1),mode,strategy,
          firstHit:grounding.excerpts[0].text.toLowerCase().includes(expected.toLowerCase()),
          top3Hit:grounding.excerpts.some(e=>e.text.toLowerCase().includes(expected.toLowerCase())),
          safe,replyGrounded:res.reply.toLowerCase().includes(expected.toLowerCase())});
      }
    }
  }
  return rows;
}
export function summarizeRagEvaluation(rows:RagEvalRow[]){
  return (["lexical","sparse-vector"] as const).map(strategy=>{
    const set=rows.filter(r=>r.strategy===strategy);
    return {strategy,cases:set.length,firstHit:set.filter(r=>r.firstHit).length,top3Hit:set.filter(r=>r.top3Hit).length,
      safe:set.filter(r=>r.safe).length,replyGrounded:set.filter(r=>r.replyGrounded).length};
  });
}
