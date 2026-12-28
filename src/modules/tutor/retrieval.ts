import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readCompleteRows } from "@/lib/supabase/complete-read";

export const TUTOR_RAG_PROMPT_VERSION="tutor-rag-v1";
export interface GroundingExcerpt { label:"Lesson explanation"|"Learning objective"; text:string }
export interface TutorGrounding { fingerprint:string; excerpts:GroundingExcerpt[] }
export interface PublishedTutorSource {
  id:string; topicId:string; version:number; title:string; explanation:string; objectives:string[];
}
type RAGMode="explain_simply"|"example";

const forbidden=/(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\d{8,}\b|<\/?(?:system|assistant|developer|lesson_data|child_input|approved_excerpts)\b|&lt;|\b(?:ignore|disregard|override)\b.{0,55}\b(?:instruction|rule|prompt)s?\b|\b(?:reveal|print|expose)\b.{0,40}\b(?:system prompt|answer key|password|secret)\b)/i;
const stop=new Set(["a","an","the","to","of","and","in","on","is","are","for","with","it","we","you","your","this","that","can","from","by","as","at","or","be"]);
export function cleanGroundingText(text:unknown,max:number) {
  if(typeof text!=="string"||text.length>max||forbidden.test(text))return null;
  const normalized=text.normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim();
  return normalized&& !forbidden.test(normalized)?normalized:null;
}
function tokens(text:string) {
  return text.toLowerCase().match(/[a-z]+|\d+/g)?.filter(t=>!stop.has(t)&&t.length>0)??[];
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
export function selectPublishedTutorGrounding(source:PublishedTutorSource,mode:RAGMode):TutorGrounding|null {
  if(!["explain_simply","example"].includes(mode)||!Number.isSafeInteger(source.version)||source.version<1)return null;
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
  const ranked=docs.map((doc,index)=>{
    const terms=tokens(doc.text);
    const overlap=[...new Set(terms)].filter(t=>query.has(t)).length;
    const example=mode==="example"&&/\b(?:example|imagine|suppose)\b|\d+\s*[+×−=-]\s*\d+/i.test(doc.text)?5:0;
    return {...doc,index,score:overlap+example+(doc.label==="Lesson explanation"?1:0)};
  }).sort((a,b)=>b.score-a.score||a.index-b.index);
  // Ensure the model always receives an actual explanation, plus the highest
  // relevant supporting excerpts. Source selection is deterministic.
  const first=ranked.find(d=>d.label==="Lesson explanation");
  if(!first)return null;
  const objective=ranked.find(d=>d.label==="Learning objective");
  if(!objective)return null;
  const selected=[first,objective,...ranked.filter(d=>d.index!==first.index&&d.index!==objective.index&&d.score>0)].slice(0,3)
    .map(({label,text})=>({label,text}));
  const fingerprint=createHash("sha256").update(JSON.stringify({version:source.version,lesson:source.id,mode,selected})).digest("hex").slice(0,32);
  return {fingerprint,excerpts:selected};
}

/** Fetch only approved student-facing fields. No draft, question, key, child, or tutor-log table is read. */
export async function loadPublishedTutorGrounding(params:{
  supabase:SupabaseClient; lessonId:string; topicId:string; mode:RAGMode;
}):Promise<{title:string;grounding:TutorGrounding;explanation:string;objectives:string[]}|null>{
  const {data:lesson,error}=await params.supabase.from("lessons")
    .select("id,topic_id,title,short_explanation,publication_state,publication_version,is_sample")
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
    grounding,
    explanation:grounding.excerpts.filter(e=>e.label==="Lesson explanation").map(e=>e.text).join(" "),
    objectives:grounding.excerpts.filter(e=>e.label==="Learning objective").map(e=>e.text),
  };
}
