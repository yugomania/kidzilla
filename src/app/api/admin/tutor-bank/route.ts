import {type NextRequest} from "next/server";
import {createServiceRoleClient,requireAdminApiClient} from "@/lib/supabase/admin-auth";
import {isSameOriginMutation} from "@/lib/request-origin";
import {noStoreJson} from "@/lib/supabase/child-access";
import {readCompleteRows} from "@/lib/supabase/complete-read";
import {LESSON_UUID_REGEX} from "@/modules/curriculum";
import {MAX_PASSWORD_LENGTH} from "@/modules/identity";
import {reauthenticateParent} from "@/lib/supabase/parent-reauth";
import {loadPublishedTutorGrounding,type RAGMode,latestAnswerRevision,validateReviewedAnswer} from "@/modules/tutor";
import type {SupabaseClient} from "@supabase/supabase-js";
const modeOK=(v:unknown):v is RAGMode=>v==="explain_simply"||v==="example";
const idOK=(v:unknown):v is string=>typeof v==="string"&&LESSON_UUID_REGEX.test(v);

async function sourceFor(service:SupabaseClient,lessonId:string,mode:RAGMode){
  const {data:l,error}=await service.from("lessons").select("id,topic_id").eq("id",lessonId).eq("publication_state","published").eq("is_sample",false).maybeSingle();
  if(error||!l)return null;
  return loadPublishedTutorGrounding({supabase:service,lessonId,topicId:l.topic_id,mode});
}
export async function GET(request:NextRequest){
  const auth=await requireAdminApiClient(request);if(!auth.ok)return auth.response;
  const service=createServiceRoleClient();if(!service)return noStoreJson({error:"Answer bank unavailable."},503);
  try{
    const lessonId=request.nextUrl.searchParams.get("lessonId"),mode=request.nextUrl.searchParams.get("mode");
    if(lessonId===null&&mode===null){
      const lessons=await readCompleteRows((from,to)=>service.from("lessons").select("id,title,publication_version,publication_content_key",{count:"exact"})
        .eq("publication_state","published").eq("is_sample",false).order("title").order("id").range(from,to),"Published lessons unavailable.");
      return noStoreJson({lessons});
    }
    if(!idOK(lessonId)||!modeOK(mode))return noStoreJson({error:"Choose a published lesson and preset."},400);
    const source=await sourceFor(service,lessonId,mode);
    if(!source)return noStoreJson({error:"Reviewed lesson source unavailable."},404);
    return noStoreJson({source,answer:await latestAnswerRevision(service,lessonId,mode)});
  }catch{return noStoreJson({error:"Answer bank unavailable."},503);}
}
export async function POST(request:NextRequest){
  if(!isSameOriginMutation(request))return noStoreJson({error:"Invalid request origin."},403);
  const auth=await requireAdminApiClient(request);if(!auth.ok)return auth.response;
  const service=createServiceRoleClient();if(!service)return noStoreJson({error:"Answer bank unavailable."},503);
  try{
    const raw=await request.text();
    if(raw.length>4096)return noStoreJson({error:"Invalid request."},400);
    const b=JSON.parse(raw);
    if(!b||typeof b!=="object"||Array.isArray(b)||!idOK(b.lessonId)||!modeOK(b.mode)||
      !Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<0||
      typeof b.fingerprint!=="string"||!/^[a-f0-9]{32}$/.test(b.fingerprint)||
      !["save","approve","revoke"].includes(b.action))return noStoreJson({error:"Invalid request."},400);
    const source=await sourceFor(service,b.lessonId,b.mode);
    if(!source)return noStoreJson({error:"Reviewed lesson source unavailable."},404);
    if(source.grounding.fingerprint!==b.fingerprint)return noStoreJson({error:"Source changed. Reload."},409);
    const current=await latestAnswerRevision(service,b.lessonId,b.mode);
    if((current?.revision??0)!==b.expectedRevision)return noStoreJson({error:"Answer changed. Reload."},409);
    let reply:string|null=null,note:string|null=null;
    if(b.action==="save"){
      reply=validateReviewedAnswer(b.reply,source,b.mode);
      if(!reply)return noStoreJson({error:"Reply failed automated safety or readability screening."},422);
    }else{
      if(typeof b.password!=="string"||!b.password||b.password.length>MAX_PASSWORD_LENGTH||
        typeof b.note!=="string"||b.note.trim().length<8||b.note.length>500||b.confirm!==true)
        return noStoreJson({error:"Enter password, reason and confirmation."},400);
      if(b.action==="approve"&&(b.educatorReviewed!==true||!current||!validateReviewedAnswer(current.reply,source,b.mode)))
        return noStoreJson({error:"Exact response requires educator review and automated screening."},422);
      const {data:{user},error}=await auth.supabase.auth.getUser();
      if(error||user?.id!==auth.userId||!user.email)return noStoreJson({error:"Sign in again."},401);
      const decision=await reauthenticateParent({id:user.id,email:user.email},b.password);
      if(decision!=="verified")return noStoreJson({error:"Password verification failed."},decision==="invalid"?403:decision==="rate_limited"?429:503);
      note=b.note.trim();
    }
    const result=await service.rpc("mutate_reviewed_tutor_answer",{p_admin_id:auth.userId,p_lesson_id:b.lessonId,
      p_lesson_version:source.version,p_mode:b.mode,p_expected_revision:b.expectedRevision,p_source_fingerprint:b.fingerprint,
      p_action:b.action,p_reply:reply,p_note:note});
    if(result.error||!result.data)return noStoreJson({error:"Answer transition refused. Reload."},result.error?.code==="40001"?409:403);
    return noStoreJson({answer:result.data});
  }catch{return noStoreJson({error:"Answer bank request could not be completed."},400);}
}
