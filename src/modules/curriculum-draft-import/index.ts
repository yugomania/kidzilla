/** Client-only transformation of an educator's local draft pack.
 * No fetch, persistence, model call, file upload, or publication.
 */
type Obj=Record<string,unknown>;
type Grade="grade_1"|"grade_2"|"grade_3";
type Subject="mathematics"|"english";
type Pair={left:string;right:string};
type DraftQuestion={objectiveKey:string;isAssignment:boolean;orderIndex:number;type:string;prompt:string;options:(string|Pair)[];correctAnswer:string;explanation:string};
export interface ImportableLesson {
  key:string;grade:Grade;subject:Subject;title:string;
  payload:{title:string;shortExplanation:string;orderIndex:number;objectives:{key:string;description:string}[];questions:DraftQuestion[];videos:never[]};
}
export const MAX_PRIVATE_DRAFT_PACK_BYTES=512_000;
const obj=(x:unknown):x is Obj=>Boolean(x&&typeof x==="object"&&!Array.isArray(x));
const str=(x:unknown,min:number,max:number):x is string=>typeof x==="string"&&x.trim().length>=min&&x.length<=max;
const int=(x:unknown,min:number,max:number):x is number=>typeof x==="number"&&Number.isInteger(x)&&x>=min&&x<=max;
const slug=(x:unknown):x is string=>typeof x==="string"&&/^[a-z0-9][a-z0-9-]{2,79}$/.test(x);
const safeError=()=>new Error("Invalid private draft pack. Only original, unpublished educator-review drafts are accepted.");

export function parsePrivateDraftPack(raw:string):ImportableLesson[]{
  if(new TextEncoder().encode(raw).length>MAX_PRIVATE_DRAFT_PACK_BYTES)throw safeError();
  let pack:unknown;try{pack=JSON.parse(raw);}catch{throw safeError();}
  if(!obj(pack)||pack.schemaVersion!==1||pack.publicationStatus!=="draft_only"||pack.alignmentStatus!=="educator_review_required"||
    !Array.isArray(pack.lessons)||pack.lessons.length<1||pack.lessons.length>60)throw safeError();
  const keys=new Set<string>();
  return pack.lessons.map((l:unknown):ImportableLesson=>{
    if(!obj(l)||!slug(l.key)||keys.has(l.key)||!["grade_1","grade_2","grade_3"].includes(String(l.grade))||
      !["mathematics","english"].includes(String(l.subject))||!str(l.title,3,120)||!str(l.shortExplanation,10,2000)||
      !int(l.sequence,1,9999)||l.publicationStatus!=="draft_only"||l.reviewStatus!=="educator_review_required"||
      !Array.isArray(l.objectives)||!l.objectives.length||l.objectives.length>10||!Array.isArray(l.questions)||l.questions.length>30||
      !obj(l.mediaReview)||l.mediaReview.status!=="human_review_required"||l.mediaReview.primary!==null||l.mediaReview.backup!==null)throw safeError();
    keys.add(l.key);
    const objectiveKeys=new Set<string>();
    const objectives=l.objectives.map((o:unknown)=>{
      if(!obj(o)||!slug(o.key)||objectiveKeys.has(o.key)||!str(o.description,3,280))throw safeError();
      objectiveKeys.add(o.key);return {key:o.key,description:o.description};
    });
    const orders=new Set<string>(),prompts=new Set<string>();
    const questions=l.questions.map((q:unknown):DraftQuestion=>{
      if(!obj(q)||q.status!=="draft"||!slug(q.objectiveKey)||!objectiveKeys.has(q.objectiveKey)||
        typeof q.isAssignment!=="boolean"||!int(q.orderIndex,1,99)||!str(q.prompt,3,500)||!str(q.explanation,3,1000)||
        !str(q.correctAnswer,1,1000)||typeof q.type!=="string"||!["number_entry","true_false","multiple_choice","tap_to_match"].includes(q.type)||
        !Array.isArray(q.options)||q.options.length>4)throw safeError();
      const order=q.isAssignment+":"+q.orderIndex,prompt=q.prompt.trim().toLowerCase();
      if(orders.has(order)||prompts.has(prompt))throw safeError();
      orders.add(order);prompts.add(prompt);
      const options=q.options.map((o:unknown):string|Pair=>{
        if(q.type==="tap_to_match"){
          if(!obj(o)||!str(o.left,1,120)||!str(o.right,1,120))throw safeError();
          return {left:o.left,right:o.right};
        }
        if(!str(o,1,140))throw safeError();
        return o;
      });
      if(q.type==="number_entry"&&options.length!==0)throw safeError();
      if(q.type!=="number_entry"&&options.length<2)throw safeError();
      return {objectiveKey:q.objectiveKey,isAssignment:q.isAssignment,orderIndex:q.orderIndex,type:q.type,
        prompt:q.prompt,options,correctAnswer:q.correctAnswer,explanation:q.explanation};
    });
    // Only whitelist exact authoring fields. Deliberately drop source metadata,
    // review attestations, prerequisite hints, URLs and any unrecognized keys.
    return {key:l.key,grade:l.grade as Grade,subject:l.subject as Subject,title:l.title,payload:{
      title:l.title,shortExplanation:l.shortExplanation,orderIndex:l.sequence,objectives,questions,videos:[],
    }};
  });
}

export function compatibleImportTopic(lesson:Pick<ImportableLesson,"grade"|"subject">,topic:{grade:string;subject:string}):boolean{
  const clean=(s:string)=>s.toLowerCase().trim().replace(/[ _-]+/g,"");
  const n=lesson.grade.at(-1);
  const grade=clean(String(topic.grade));
  return [clean(lesson.grade),"primary"+n].includes(grade)&&clean(String(topic.subject))===clean(lesson.subject);
}
