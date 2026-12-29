"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ChildHomeView from "@/components/ChildHomeView";
import ConsentRenewalRequiredScreen from "@/components/ConsentRenewalRequiredScreen";
import type {GradeLevel,TopicGroup} from "@/modules/curriculum";
import type {ChildNavigationResponse,NavigationChild} from "@/types/child-navigation";

export default function ChildHomePage() {
  const router = useRouter();
  const [activeChild, setActiveChild] = useState<NavigationChild | null>(null);
  const [mathWorkingLevel, setMathWorkingLevel] = useState<GradeLevel>("grade_1");
  const [englishWorkingLevel, setEnglishWorkingLevel] = useState<GradeLevel>("grade_1");
  const [mathTopics, setMathTopics] = useState<TopicGroup[]>([]);
  const [englishTopics, setEnglishTopics] = useState<TopicGroup[]>([]);
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<string>>(new Set());
  const [starsCount, setStarsCount] = useState(0);
  const [pointsCount, setPointsCount] = useState(0);
  const [badgesCount, setBadgesCount] = useState(0);
  const [streakDays, setStreakDays] = useState(0);
  const [dailyLimitReached, setDailyLimitReached] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [consentRequiredVersion, setConsentRequiredVersion] = useState<string | null>(null);

  const loadChildHome = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    setConsentRequiredVersion(null);

    try {
      const response=await fetch("/api/child/navigation?view=home",{cache:"no-store"});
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
      const math=payload.subjects.find(s=>s.subjectCode==="mathematics"),english=payload.subjects.find(s=>s.subjectCode==="english");
      if(!math||!english)throw Error("Navigation unavailable");
      setMathWorkingLevel(math.workingLevel);setEnglishWorkingLevel(english.workingLevel);
      setMathTopics(math.topics);setEnglishTopics(english.topics);
      setPointsCount(payload.pointsCount);setStreakDays(payload.streakDays);
    } catch {
      setErrorMessage("Please check your connection and try opening your treehouse again.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadChildHome();
  }, [loadChildHome]);

  if (consentRequiredVersion) {
    return <ConsentRenewalRequiredScreen requiredVersion={consentRequiredVersion} />;
  }

  return (
    <ChildHomeView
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
      subjects={[
        {
          subjectCode: "mathematics",
          workingLevel: mathWorkingLevel,
          topics: mathTopics,
          completedLessonIds,
          href: "/child/subject/mathematics",
        },
        {
          subjectCode: "english",
          workingLevel: englishWorkingLevel,
          topics: englishTopics,
          completedLessonIds,
          href: "/child/subject/english",
        },
      ]}
      starsCount={starsCount}
      pointsCount={pointsCount}
      badgesCount={badgesCount}
      streakDays={streakDays}
      dailyLimitReached={dailyLimitReached}
      isLoading={isLoading}
      errorMessage={errorMessage}
      onRetry={() => void loadChildHome()}
      routes={{
        home: "/child/home",
        subjects: "/child/home#subjects",
        achievements: "/child/stickers",
        lessonHref: (lessonId) => `/child/lesson/${lessonId}`,
      }}
      onParentExitSuccess={() => router.push("/family")}
    />
  );
}
