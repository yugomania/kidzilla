import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {cleanGroundingText, type RAGMode, type loadPublishedTutorGrounding} from "./retrieval";
import {moderateTutorOutput} from "./moderation";
export type ReviewedSource=NonNullable<Awaited<ReturnType<typeof loadPublishedTutorGrounding>>>;
export type AnswerRevision={
  lesson_id:string;lesson_version:number;mode:RAGMode;revision:number;source_fingerprint:string;
  reply:string;status:"draft"|"approved"|"revoked";review_note:string|null;revocation_note:string|null;
};
export function validateReviewedAnswer(reply:unknown,source:ReviewedSource,mode:RAGMode):string|null {
  const text=cleanGroundingText(reply,600);
  if(!text)return null;
  const moderated=moderateTutorOutput(text,{lessonTitle:source.title,lessonExplanation:source.explanation,
    objectiveDescriptions:source.objectives,mode,hintLevel:0,hasAnsweredQuestion:false});
  return moderated.passed?text:null;
}
export async function latestAnswerRevision(supabase:SupabaseClient,lessonId:string,mode:RAGMode):Promise<AnswerRevision|null>{
  const {data,error}=await supabase.from("reviewed_tutor_answers")
    .select("lesson_id,lesson_version,mode,revision,source_fingerprint,reply,status,review_note,revocation_note")
    .eq("lesson_id",lessonId).eq("mode",mode).order("revision",{ascending:false}).limit(1).maybeSingle();
  if(error)throw Error("Answer bank unavailable");
  return data as AnswerRevision|null;
}
export async function retrieveReviewedAnswer(params:{supabase:SupabaseClient;lessonId:string;mode:RAGMode;source:ReviewedSource}):Promise<string|null>{
  try{
    const a=await latestAnswerRevision(params.supabase,params.lessonId,params.mode);
    if(!a||a.status!=="approved"||a.lesson_id!==params.lessonId||a.mode!==params.mode||
      a.lesson_version!==params.source.version||a.source_fingerprint!==params.source.grounding.fingerprint)return null;
    return validateReviewedAnswer(a.reply,params.source,params.mode);
  }catch{return null;}
}
