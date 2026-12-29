import {type NextRequest} from "next/server";
import {noStoreJson,requireAuthorizedChildSession} from "@/lib/supabase/child-access";
import {readCompleteRows} from "@/lib/supabase/complete-read";
import {fetchLessonsForChildSubject,extractCompletedLessonIds,type SubjectCode} from "@/modules/curriculum";
import {fetchChildRewards} from "@/modules/rewards";
import {checkChildDailyTimeLimit} from "@/modules/sessions";
import type {ChildNavigationResponse} from "@/types/child-navigation";

/** Server-projected learner navigation. No caller-selected child/working grade,
 * parent ID, raw events, rewards ledger, questions, answers, or write operations. */
export async function GET(request:NextRequest){
  const query=request.nextUrl.searchParams;
  const view=query.get("view");
  if(query.getAll("view").length!==1||[...query.keys()].some(k=>k!=="view")||
    (view!=="home"&&view!=="mathematics"&&view!=="english"))
    return noStoreJson({error:"Choose a learning room.",code:"INVALID_VIEW"},400);
  const auth=await requireAuthorizedChildSession(request);
  if(!auth.ok)return auth.response;
  try{
    const supabase=auth.supabase,child=auth.child;
    const codes:SubjectCode[]=view==="home"?["mathematics","english"]:[view];
    const [subjects,events,rewards,limit]=await Promise.all([
      Promise.all(codes.map(async subjectCode=>({subjectCode,...await fetchLessonsForChildSubject({supabase,childId:child.id,subjectCode,schoolGrade:child.grade_level})}))),
      readCompleteRows((from,to)=>supabase.from("learning_events").select("id,lesson_id,event_type,payload",{count:"exact"})
        .eq("child_id",child.id).in("event_type",["lesson_completed","step_transition"]).order("id").range(from,to),"Learning progress unavailable."),
      fetchChildRewards({supabase,childId:child.id}),
      checkChildDailyTimeLimit({supabase,childId:child.id}),
    ]);
    // Whitelist each learner-facing field, even if a data loader later expands.
    const projected=subjects.map(s=>({subjectCode:s.subjectCode,workingLevel:s.workingLevel,topics:s.topics.map(t=>({
      id:t.id,title:t.title,description:t.description,strandTitle:t.strandTitle,
      lessons:t.lessons.map(l=>({id:l.id,topicId:l.topicId,title:l.title,shortExplanation:l.shortExplanation,orderIndex:l.orderIndex,durationMinutes:l.durationMinutes,isSample:l.isSample})),
    }))}));
    const visible=new Set(projected.flatMap(s=>s.topics.flatMap(t=>t.lessons.map(l=>l.id))));
    const done=[...extractCompletedLessonIds(events)].filter(id=>visible.has(id)).sort();
    const payload:ChildNavigationResponse={child:{firstName:child.first_name,avatar:child.avatar,gradeLevel:child.grade_level,dailyTimeLimitMinutes:child.daily_time_limit_minutes},
      subjects:projected,completedLessonIds:done,starsCount:rewards.stars,pointsCount:rewards.points,badgesCount:rewards.badges.length,
      streakDays:rewards.currentStreakDays,dailyLimitReached:limit.limitReached};
    return noStoreJson(payload);
  }catch{return noStoreJson({error:"Could not load the learning room. Please try again.",code:"NAVIGATION_UNAVAILABLE"},503);}
}
