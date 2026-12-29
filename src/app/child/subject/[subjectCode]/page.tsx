"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import ChildSubjectView from "@/components/ChildSubjectView";
import ConsentRenewalRequiredScreen from "@/components/ConsentRenewalRequiredScreen";
import type {GradeLevel,SubjectCode,TopicGroup} from "@/modules/curriculum";
import type {ChildNavigationResponse,NavigationChild} from "@/types/child-navigation";

export default function SubjectLessonsPage() {
  const params = useParams();
  const router = useRouter();
  const rawSubject = (params.subjectCode as string) || "mathematics";
  const subjectCode: SubjectCode = rawSubject === "english" ? "english" : "mathematics";

  const [activeChild, setActiveChild] = useState<NavigationChild | null>(null);
  const [workingLevel, setWorkingLevel] = useState<GradeLevel>("grade_1");
  const [topicGroups, setTopicGroups] = useState<TopicGroup[]>([]);
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<string>>(new Set());
  const [dailyLimitReached, setDailyLimitReached] = useState(false);
  const [starsCount, setStarsCount] = useState(0);
  const [badgesCount, setBadgesCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [consentRequiredVersion, setConsentRequiredVersion] = useState<string | null>(null);

  const loadSubjectPage = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    setConsentRequiredVersion(null);

    try {
      const response=await fetch("/api/child/navigation?view="+subjectCode,{cache:"no-store"});
      const data=await response.json().catch(()=>null);
      if(!response.ok){
        if(response.status===401){router.replace("/auth/login");return;}
        if(response.status===403&&data?.code==="CONSENT_REQUIRED"){setConsentRequiredVersion(data.requiredVersion??"current");return;}
        if(response.status===403&&(data?.code==="NO_ACTIVE_CHILD"||data?.code==="CHILD_OWNERSHIP_DENIED")){router.replace("/family");return;}
        throw Error("Navigation unavailable");
      }
      const payload=data as ChildNavigationResponse;
      if(!payload?.child||!Array.isArray(payload.subjects)||!Array.isArray(payload.completedLessonIds))throw Error("Navigation unavailable");
      setActiveChild(payload.child);
      setCompletedLessonIds(new Set(payload.completedLessonIds));
      setStarsCount(payload.starsCount);setBadgesCount(payload.badgesCount);
      setDailyLimitReached(payload.dailyLimitReached);
      const subject=payload.subjects.find(s=>s.subjectCode===subjectCode);
      if(!subject)throw Error("Navigation unavailable");
      setWorkingLevel(subject.workingLevel);setTopicGroups(subject.topics);
    } catch {
      setErrorMessage("Please check your connection and try opening this learning room again.");
    } finally {
      setIsLoading(false);
    }
  }, [router, subjectCode]);

  useEffect(() => {
    void loadSubjectPage();
  }, [loadSubjectPage]);

  if (consentRequiredVersion) {
    return <ConsentRenewalRequiredScreen requiredVersion={consentRequiredVersion} />;
  }

  return (
    <ChildSubjectView
      child={
        activeChild
          ? {
              firstName: activeChild.firstName,
              avatar: activeChild.avatar,
              gradeLevel: activeChild.gradeLevel,
              dailyTimeLimitMinutes: activeChild.dailyTimeLimitMinutes,
            }
          : null
      }
      subjectCode={subjectCode}
      workingLevel={workingLevel}
      topicGroups={topicGroups}
      completedLessonIds={completedLessonIds}
      starsCount={starsCount}
      badgesCount={badgesCount}
      dailyLimitReached={dailyLimitReached}
      isLoading={isLoading}
      errorMessage={errorMessage}
      onRetry={() => void loadSubjectPage()}
      routes={{
        home: "/child/home",
        subjects: "/child/home#subjects",
        achievements: "/child/stickers",
        lessonHref: (lessonId) => `/child/lesson/${lessonId}`,
      }}
      onNavigateLesson={(lessonId) => router.push(`/child/lesson/${lessonId}`)}
      onParentExitSuccess={() => router.push("/family")}
    />
  );
}
