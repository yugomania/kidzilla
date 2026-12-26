"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ChildHomeView from "@/components/ChildHomeView";
import ConsentRenewalRequiredScreen from "@/components/ConsentRenewalRequiredScreen";
import { createClient } from "@/lib/supabase/client";
import {
  extractCompletedLessonIds,
  fetchLessonsForChildSubject,
  type GradeLevel,
  type TopicGroup,
} from "@/modules/curriculum";
import { canAccessChildProfile, type ChildProfile } from "@/modules/identity";
import { fetchChildRewards } from "@/modules/rewards";
import { checkChildDailyTimeLimit } from "@/modules/sessions";

export default function ChildHomePage() {
  const router = useRouter();
  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);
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
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const activeRes = await fetch("/api/child/active-child", { cache: "no-store" });
      if (!activeRes.ok) {
        const errPayload = (await activeRes.json().catch(() => ({}))) as {
          code?: string;
          requiredVersion?: string;
        };
        if (activeRes.status === 403 && errPayload.code === "CONSENT_REQUIRED") {
          setConsentRequiredVersion(errPayload.requiredVersion ?? "current");
          return;
        }
        router.replace("/family");
        return;
      }

      const { child: childRow } = (await activeRes.json()) as {
        child?: {
          id: string;
          parent_id: string;
          first_name: string;
          avatar: string;
          grade_level: string;
          daily_time_limit_minutes: number;
          created_at: string;
          updated_at: string;
        };
      };

      if (!childRow || !canAccessChildProfile({ parentId: childRow.parent_id }, user.id)) {
        router.replace("/family");
        return;
      }

      const schoolGrade = childRow.grade_level as GradeLevel;

      const [mathResult, englishResult, eventsRes, rewardSummary, timeLimitStatus] =
        await Promise.all([
          fetchLessonsForChildSubject({
            supabase,
            childId: childRow.id,
            subjectCode: "mathematics",
            schoolGrade,
          }),
          fetchLessonsForChildSubject({
            supabase,
            childId: childRow.id,
            subjectCode: "english",
            schoolGrade,
          }),
          supabase
            .from("learning_events")
            .select("lesson_id, event_type, payload")
            .eq("child_id", childRow.id)
            .in("event_type", ["lesson_completed", "step_transition"]),
          fetchChildRewards({
            supabase,
            childId: childRow.id,
          }),
          checkChildDailyTimeLimit({
            supabase,
            childId: childRow.id,
          }),
        ]);

      const doneIds = extractCompletedLessonIds(eventsRes.data ?? []);

      setMathWorkingLevel(mathResult.workingLevel);
      setEnglishWorkingLevel(englishResult.workingLevel);
      setMathTopics(mathResult.topics);
      setEnglishTopics(englishResult.topics);
      setCompletedLessonIds(doneIds);
      setStarsCount(rewardSummary.stars);
      setPointsCount(rewardSummary.points);
      setBadgesCount(rewardSummary.badges.length);
      setStreakDays(rewardSummary.currentStreakDays);
      setDailyLimitReached(timeLimitStatus.limitReached);

      setActiveChild({
        id: childRow.id,
        parentId: childRow.parent_id,
        firstName: childRow.first_name,
        avatar: childRow.avatar,
        gradeLevel: schoolGrade,
        englishLevel: englishResult.workingLevel,
        mathLevel: mathResult.workingLevel,
        dailyTimeLimitMinutes: childRow.daily_time_limit_minutes,
        createdAt: childRow.created_at,
        updatedAt: childRow.updated_at,
      });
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
