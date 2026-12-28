import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleClient, requireAdminApiClient } from "@/lib/supabase/admin-auth";
import { reauthenticateParent } from "@/lib/supabase/parent-reauth";
import { isSameOriginMutation } from "@/lib/request-origin";
import { readCompleteRows } from "@/lib/supabase/complete-read";
import { LESSON_UUID_REGEX } from "@/modules/curriculum";
import { validateCurriculumPublication } from "@/modules/curriculum-publication";
import { MAX_PASSWORD_LENGTH } from "@/modules/identity";

function reply(body:object,status=200) {
  return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
}
const obj=(x:unknown):x is Record<string,unknown> => Boolean(x&&typeof x==="object"&&!Array.isArray(x));
const id=(x:unknown):x is string => typeof x==="string"&&LESSON_UUID_REGEX.test(x);
const validRevision=(x:unknown,min=1):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=min;
const validPassword=(x:unknown):x is string=>typeof x==="string"&&x.length>0&&x.length<=MAX_PASSWORD_LENGTH;

export async function GET(request:NextRequest) {
  const auth=await requireAdminApiClient(request);
  if(!auth.ok)return auth.response;
  const service=createServiceRoleClient();
  if(!service)return reply({error:"Draft service unavailable."},503);
  try {
    const draftId=request.nextUrl.searchParams.get("id");
    if(draftId!==null) {
      if(!id(draftId))return reply({error:"Invalid draft ID."},400);
      const {data,error}=await service.from("curriculum_drafts").select("*").eq("id",draftId).maybeSingle();
      if(error)return reply({error:"Draft unavailable."},503);
      if(!data)return reply({error:"Draft not found."},404);
      return reply({draft:data,issues:validateCurriculumPublication(data.payload)});
    }
    const message="Draft list unavailable.";
    const [drafts,topics,strands,subjects,levels]=await Promise.all([
      readCompleteRows((from,to)=>service.from("curriculum_drafts").select("id,content_key,version,revision,topic_id,status,reviewed_revision,review_note,published_lesson_id",{count:"exact"}).order("content_key").order("version").order("id").range(from,to),message),
      readCompleteRows((from,to)=>service.from("topics").select("id,title,strand_id",{count:"exact"}).order("id").range(from,to),message),
      readCompleteRows((from,to)=>service.from("strands").select("id,subject_id",{count:"exact"}).order("id").range(from,to),message),
      readCompleteRows((from,to)=>service.from("subjects").select("id,level_id,name",{count:"exact"}).order("id").range(from,to),message),
      readCompleteRows((from,to)=>service.from("levels").select("id,name",{count:"exact"}).order("id").range(from,to),message),
    ]);
    const levelById=new Map(levels.map(l=>[l.id,l.name]));
    const subjectById=new Map(subjects.map(s=>[s.id,{subject:s.name,grade:levelById.get(s.level_id)}]));
    const strandById=new Map(strands.map(s=>[s.id,subjectById.get(s.subject_id)]));
    return reply({drafts,topics:topics.map(t=>({id:t.id,title:t.title,...strandById.get(t.strand_id)}))});
  }catch{return reply({error:"Draft list unavailable."},503);}
}

export async function POST(request:NextRequest) {
  if(!isSameOriginMutation(request))return reply({error:"Invalid request origin."},403);
  const auth=await requireAdminApiClient(request);
  if(!auth.ok)return auth.response;
  const service=createServiceRoleClient();
  if(!service)return reply({error:"Draft service unavailable."},503);
  try {
    const body=await request.json().catch(()=>null);
    if(!obj(body))return reply({error:"Invalid draft request."},400);
    const {action}=body;
    if(action==="save") {
      if((body.id!==null&&!id(body.id))||!validRevision(body.expectedRevision,0)||
        typeof body.contentKey!=="string"||!/^[a-z0-9][a-z0-9-]{2,79}$/.test(body.contentKey)||
        !validRevision(body.version)||body.version>1000||!id(body.topicId)||!obj(body.payload)||
        new TextEncoder().encode(JSON.stringify(body.payload)).length>100000)
        return reply({error:"Choose a topic, content key, version, current revision and valid JSON draft."},400);
      const {data,error}=await service.rpc("save_curriculum_draft",{p_admin_id:auth.userId,p_draft_id:body.id,
        p_content_key:body.contentKey,p_version:body.version,p_topic_id:body.topicId,p_expected_revision:body.expectedRevision,p_payload:body.payload});
      const draft=Array.isArray(data)?data[0]:data;
      if(error||!draft?.id)return reply({error:"Draft changed or invalid. Refresh and try again."},error?.code==="40001"||error?.code==="23505"?409:400);
      return reply({draft,issues:validateCurriculumPublication(draft.payload)});
    }
    if(!["review","publish","retire"].includes(String(action))||!id(body.id)||!validRevision(body.expectedRevision)||!validPassword(body.password))
      return reply({error:"Select the exact draft revision and enter your admin password."},400);
    if(action==="review"&&(body.educatorReviewed!==true||body.mediaReviewed!==true))return reply({error:"Confirm both educator and media review."},400);
    if((action==="publish"||action==="retire")&&body.confirm!==true)return reply({error:"Explicit confirmation required."},400);
    if((action==="review"||action==="retire")&&(typeof body.note!=="string"||body.note.trim().length<8||body.note.length>500))
      return reply({error:"Record a review or retirement reason (8–500 characters)."},400);

    const {data:{user},error:authError}=await auth.supabase.auth.getUser();
    if(authError||!user?.email||user.id!==auth.userId)return reply({error:"Please log in again."},401);
    const verified=await reauthenticateParent({id:user.id,email:user.email},body.password);
    if(verified==="invalid")return reply({error:"Password did not match."},403);
    if(verified==="rate_limited")return reply({error:"Too many attempts. Try again later."},429);
    if(verified!=="verified")return reply({error:"Reauthentication unavailable."},503);
    if(action==="review"||action==="publish") {
      const {data,error}=await service.from("curriculum_drafts").select("payload,revision,status").eq("id",body.id).maybeSingle();
      if(error)return reply({error:"Draft unavailable."},503);
      if(!data)return reply({error:"Draft not found."},404);
      if(data.revision!==body.expectedRevision)return reply({error:"Draft revision changed. Reload before proceeding."},409);
      const issues=validateCurriculumPublication(data.payload);
      if(issues.length)return reply({error:"Draft is not ready for publication.",issues},422);
    }
    const common={p_admin_id:auth.userId,p_draft_id:body.id,p_expected_revision:body.expectedRevision};
    const result=action==="review"?await service.rpc("review_curriculum_draft",{...common,p_review_note:body.note}):
      action==="publish"?await service.rpc("publish_curriculum_draft",common):
      await service.rpc("retire_curriculum_draft",{...common,p_note:body.note});
    if(result.error||!result.data) {
      const status=result.error?.code==="40001"||result.error?.code==="23505"?409:result.error?.code==="42501"?403:400;
      return reply({error:"Requested status change was refused. Check review, active runs and current revision."},status);
    }
    return reply(action==="review"?{draft:Array.isArray(result.data)?result.data[0]:result.data,issues:[]}:{lessonId:result.data});
  }catch{return reply({error:"Publication service unavailable."},503);}
}
