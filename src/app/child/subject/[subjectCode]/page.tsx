"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import ChildSubjectView from "@/components/ChildSubjectView";
import ConsentRenewalRequiredScreen from "@/components/ConsentRenewalRequiredScreen";
import { createClient } from "@/lib/supabase/client";
import {
  extractCompletedLessonIds,
  fetchLessonsForChildSubject,
  type GradeLevel,
  type SubjectCode,
  type TopicGroup,
} from "@/modules/curriculum";
import { canAccessChildProfile, type ChildProfile } from "@/modules/identity";
import { fetchChildRewards } from "@/modules/rewards";
import { checkChildDailyTimeLimit } from "@/modules/sessions";

export default function SubjectLessonsPage() {
  const params = useParams();
  const router = useRouter();
  const rawSubject = (params.subjectCode as string) || "mathematics";
  const subjectCode: SubjectCode = rawSubject === "english" ? "english" : "mathematics";

  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);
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
      const [{ workingLevel: resolvedLevel, topics }, { data: events }, limitStatus, rewards] =
        await Promise.all([
          fetchLessonsForChildSubject({
            supabase,
            childId: childRow.id,
            subjectCode,
            schoolGrade,
          }),
          supabase
            .from("learning_events")
            .select("lesson_id, event_type, payload")
            .eq("child_id", childRow.id)
            .in("event_type", ["lesson_completed", "step_transition"]),
          checkChildDailyTimeLimit({
            supabase,
            childId: childRow.id,
          }),
          fetchChildRewards({
            supabase,
            childId: childRow.id,
          }),
        ]);

      setDailyLimitReached(limitStatus.limitReached);
      setStarsCount(rewards.stars);
      setBadgesCount(rewards.badges.length);

      const doneIds = extractCompletedLessonIds(events ?? []);

      setWorkingLevel(resolvedLevel);
      setTopicGroups(topics);
      setCompletedLessonIds(doneIds);
      setActiveChild({
        id: childRow.id,
        parentId: childRow.parent_id,
        firstName: childRow.first_name,
        avatar: childRow.avatar,
        gradeLevel: schoolGrade,
        englishLevel: resolvedLevel,
        mathLevel: resolvedLevel,
        dailyTimeLimitMinutes: childRow.daily_time_limit_minutes,
        createdAt: childRow.created_at,
        updatedAt: childRow.updated_at,
      });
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
