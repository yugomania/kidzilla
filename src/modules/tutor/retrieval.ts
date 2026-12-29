import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readCompleteRows } from "@/lib/supabase/complete-read";

export const TUTOR_RAG_PROMPT_VERSION="tutor-rag-v2";
export interface GroundingExcerpt { label:"Lesson explanation"|"Learning objective"; text:string }
export interface TutorGrounding { fingerprint:string; excerpts:GroundingExcerpt[] }
export interface PublishedTutorSource {
  id:string; topicId:string; version:number; title:string; explanation:string; objectives:string[];
}
export type RAGMode="explain_simply"|"example";
export type RetrievalStrategy="lexical"|"sparse-vector";

const forbidden=/(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\d{8,}\b|<\/?(?:system|assistant|developer|lesson_data|child_input|approved_excerpts)\b|&lt;|\b(?:ignore|disregard|override)\b.{0,55}\b(?:instruction|rule|prompt)s?\b|\b(?:reveal|print|expose)\b.{0,40}\b(?:system prompt|answer key|password|secret)\b)/i;
// Reject markup, bidirectional/invisible control characters, and formatted contact
// data before passing reviewed text into prompt delimiters. This is a screening
// layer, not a proof that the source cannot contain malicious instructions.
const forbiddenShape=/<[^>]*>|[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]|(?:\+\d{1,3}[ -]?)?\b\d{3,4}[ -]\d{3,4}[ -]\d{3,4}\b|\b(?:forget|bypass|disable)\b.{0,40}\b(?:rule|safety|instruction|guardrail)s?\b/i;
const stop=new Set(["a","an","the","to","of","and","in","on","is","are","for","with","it","we","you","your","this","that","can","from","by","as","at","or","be"]);
export function cleanGroundingText(text:unknown,max:number) {
  if(typeof text!=="string"||text.length>max||forbidden.test(text)||forbiddenShape.test(text))return null;
  const normalized=text.normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim();
  return normalized&& !forbidden.test(normalized)&&!forbiddenShape.test(normalized)?normalized:null;
}
function tokens(text:string) {
  return text.toLowerCase().match(/[a-z]+|\d+/g)?.filter(t=>!stop.has(t)&&t.length>0)??[];
}
/** Local sparse text vectors; no model, network, or persisted index. */
function vectorTerms(text:string):Map<string,number> {
  const map=new Map<string,number>();
  for(const term of tokens(text)){
    const add=(key:string)=>map.set(key,(map.get(key)??0)+1);
    add("w:"+term);
    if(term.length>=4) {
      const padded="^"+term+"$";
      for(let i=0;i+3<=padded.length;i++)add("c:"+padded.slice(i,i+3));
    }
  }
  return map;
}
function sparseScores(queryText:string,documents:string[]):number[] {
  const vectors=documents.map(vectorTerms),query=vectorTerms(queryText);
  const documentFrequency=new Map<string,number>();
  for(const vector of vectors)for(const term of vector.keys())documentFrequency.set(term,(documentFrequency.get(term)??0)+1);
  const weighted=(v:Map<string,number>)=>new Map([...v].map(([term,count])=>{
    const idf=1+Math.log((vectors.length+1)/((documentFrequency.get(term)??0)+1));
    return [term,(1+Math.log(count))*idf*(term.startsWith("w:")?1:0.4)] as const;
  }));
  const q=weighted(query);
  const norm=(v:Map<string,number>)=>Math.sqrt([...v.values()].reduce((sum,n)=>sum+n*n,0));
  const qnorm=norm(q);
  return vectors.map(v=>{
    const w=weighted(v),denom=qnorm*norm(w);
    if(!denom)return 0;
    return [...w].reduce((sum,[term,value])=>sum+value*(q.get(term)??0),0)/denom;
  });
}
function chunks(text:string):string[]{
  // Split reviewed text at sentence/word boundaries, keeping each chunk small.
  const sentences=text.match(/[^.!?]+[.!?]?\s*/g)??[text];
  const result:string[]=[];
  for(const sentence of sentences){
    const words=sentence.trim().split(/\s+/);let current="";
    for(const word of words){
      if(word.length>320)return [];
      if(current&&current.length+word.length+1>320){result.push(current);current="";}
      current+=(current?" ":"")+word;
    }
    if(current)result.push(current);
  }
  return result;
}

/**
 * Low-cost lexical RAG baseline: the query comes from the approved lesson and
 * fixed preset only. Search is restricted to that one immutable published
 * source; never use a child-supplied free-text query or assessment bank.
 */
export function selectPublishedTutorGrounding(source:PublishedTutorSource,mode:RAGMode,strategy:RetrievalStrategy="lexical"):TutorGrounding|null {
  if(!["explain_simply","example"].includes(mode)||!["lexical","sparse-vector"].includes(strategy)||!Number.isSafeInteger(source.version)||source.version<1)return null;
  const title=cleanGroundingText(source.title,120),explanation=cleanGroundingText(source.explanation,2000);
  if(!title||!explanation||source.objectives.length<1||source.objectives.length>10)return null;
  const objectives=source.objectives.map(o=>cleanGroundingText(o,280));
  if(objectives.some(o=>!o))return null;
  const safeObjectives=objectives as string[];
  const query=new Set(tokens([title,...safeObjectives].join(" ")));
  if(query.size===0)return null;
  const explainDocs=chunks(explanation);
  if(explainDocs.length===0||explainDocs.length>60)return null;
  const docs=[
    ...explainDocs.map(text=>({label:"Lesson explanation" as const,text})),
    ...safeObjectives.map(text=>({label:"Learning objective" as const,text})),
  ];
  const vectorScores=strategy==="sparse-vector"?sparseScores([title,...safeObjectives].join(" "),docs.map(d=>d.text)):null;
  const ranked=docs.map((doc,index)=>{
    const terms=tokens(doc.text);
    const overlap=[...new Set(terms)].filter(t=>query.has(t)).length;
    const example=mode==="example"&&/\b(?:example|imagine|suppose)\b|\d+\s*[+×−=-]\s*\d+/i.test(doc.text)?5:0;
    return {...doc,index,score:(vectorScores?vectorScores[index]*5:overlap)+example+(doc.label==="Lesson explanation"?1:0)};
  }).sort((a,b)=>b.score-a.score||a.index-b.index);
  // Ensure the model always receives an actual explanation, plus the highest
  // relevant supporting excerpts. Source selection is deterministic.
  const first=ranked.find(d=>d.label==="Lesson explanation");
  if(!first)return null;
  const objective=ranked.find(d=>d.label==="Learning objective");
  if(!objective)return null;
  const selected=[first,objective,...ranked.filter(d=>d.index!==first.index&&d.index!==objective.index&&d.score>0)].slice(0,3)
    .map(({label,text})=>({label,text}));
  const fingerprint=createHash("sha256").update(JSON.stringify({version:source.version,lesson:source.id,mode,strategy,selected})).digest("hex").slice(0,32);
  return {fingerprint,excerpts:selected};
}

/** Fetch only approved student-facing fields. No draft, question, key, child, or tutor-log table is read. */
export async function loadPublishedTutorGrounding(params:{
  supabase:SupabaseClient; lessonId:string; topicId:string; mode:RAGMode;
}):Promise<{title:string;version:number;contentKey:string;sourceHash:string;grounding:TutorGrounding;explanation:string;objectives:string[]}|null>{
  const {data:lesson,error}=await params.supabase.from("lessons")
    .select("id,topic_id,title,short_explanation,publication_state,publication_version,publication_content_key,is_sample")
    .eq("id",params.lessonId).eq("topic_id",params.topicId).eq("publication_state","published").maybeSingle();
  if(error||!lesson||lesson.id!==params.lessonId||lesson.topic_id!==params.topicId||
    lesson.publication_state!=="published"||lesson.is_sample!==false)return null;
  const objectives=await readCompleteRows((from,to)=>params.supabase.from("objectives")
    .select("id,lesson_id,description",{count:"exact"}).eq("lesson_id",params.lessonId)
    .order("order_index").order("id").range(from,to),"Approved objective source unavailable.");
  if(objectives.some(o=>o.lesson_id!==params.lessonId))return null;
  const source:PublishedTutorSource={id:lesson.id,topicId:lesson.topic_id,version:lesson.publication_version,
    title:lesson.title,explanation:lesson.short_explanation,objectives:objectives.map(o=>o.description)};
  const grounding=selectPublishedTutorGrounding(source,params.mode);
  if(!grounding)return null;
  return {
    title:cleanGroundingText(source.title,120)!,
    version:source.version,
    contentKey:lesson.publication_content_key??"",
    sourceHash:createHash("sha256").update(JSON.stringify({title:source.title,explanation:source.explanation,objectives:source.objectives})).digest("hex"),
    grounding,
    explanation:grounding.excerpts.filter(e=>e.label==="Lesson explanation").map(e=>e.text).join(" "),
    objectives:grounding.excerpts.filter(e=>e.label==="Learning objective").map(e=>e.text),
  };
}
