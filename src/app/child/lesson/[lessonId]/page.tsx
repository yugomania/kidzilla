"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import LessonPlayerView, {
  type LessonPlayerViewState,
  type NextRecommendedLessonSummary,
} from "@/components/LessonPlayerView";
import type { AnswerSubmissionResult } from "@/components/QuestionCard";
import type { LessonBundle } from "@/modules/curriculum";
import type { ChildProfile } from "@/modules/identity";
import type { RewardSummary } from "@/modules/rewards";
import type { LessonStep } from "@/modules/sessions";
import type { GradeLevel } from "@/types/database.types";

export default function LessonPlayerPage() {
  const params = useParams();
  const router = useRouter();
  const lessonId = (params.lessonId as string) || "";

  const [viewState, setViewState] = useState<LessonPlayerViewState>("loading");
  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);
  const [lesson, setLesson] = useState<LessonBundle | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<LessonStep>("not_started");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answeredQuestionIds, setAnsweredQuestionIds] = useState<Set<string>>(new Set());
  const [assignmentScore, setAssignmentScore] = useState(0);
  const [rewardSummary, setRewardSummary] = useState<RewardSummary | null>(null);
  const [nextRecommendedLesson, setNextRecommendedLesson] =
    useState<NextRecommendedLessonSummary | null>(null);
  const [isResumedSession, setIsResumedSession] = useState(false);
  const [limitReachedAfterQuestion, setLimitReachedAfterQuestion] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [syncPending, setSyncPending] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [denialMessage, setDenialMessage] = useState<string | null>(null);
  const [consentRequiredVersion, setConsentRequiredVersion] = useState<string | null>(null);

  const loadPlayerData = useCallback(async () => {
    setViewState("loading");
    setErrorMsg(null);
    setDenialMessage(null);
    setConsentRequiredVersion(null);
    setSyncPending(false);
    setRewardSummary(null);
    setLimitReachedAfterQuestion(false);

    try {
      const res = await fetch(`/api/child/lessons/${encodeURIComponent(lessonId)}`, {
        cache: "no-store",
      });

      if (res.status === 401) {
        router.replace("/auth/login");
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        requiredVersion?: string;
        childName?: string;
        dailyLimitMinutes?: number;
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
        lesson?: LessonBundle;
        workingLevel?: GradeLevel;
        dailyLimitReached?: boolean;
        nextRecommendedLesson?: NextRecommendedLessonSummary | null;
        sessionProgress?: {
          runId: string | null;
          currentStep: LessonStep;
          currentQuestionIndex: number;
          answeredQuestionIds: string[];
          assignmentScore: number;
        };
      };

      if (!res.ok) {
        if (data.code === "NO_ACTIVE_CHILD" || data.code === "CHILD_OWNERSHIP_DENIED") {
          router.replace("/family");
          return;
        }
        if (data.code === "CONSENT_REQUIRED") {
          setConsentRequiredVersion(data.requiredVersion ?? "current");
          setViewState("consent_required");
          return;
        }
        if (data.code === "daily_limit_reached") {
          setActiveChild({
            id: "",
            parentId: "",
            firstName: data.childName ?? "Learner",
            avatar: "avatar_owl",
            gradeLevel: "grade_1",
            englishLevel: "grade_1",
            mathLevel: "grade_1",
            dailyTimeLimitMinutes: data.dailyLimitMinutes ?? 20,
            createdAt: "",
            updatedAt: "",
          });
          setViewState("daily_limit");
          return;
        }
        setLesson(null);
        setDenialMessage(data.error ?? "Pick another lesson from your subject room.");
        setViewState("unavailable_or_locked");
        return;
      }

      if (!data.child || !data.lesson) {
        setLesson(null);
        setDenialMessage("Lesson unavailable.");
        setViewState("unavailable_or_locked");
        return;
      }

      const childRow = data.child;
      const schoolGrade = childRow.grade_level as GradeLevel;
      const workingLevel = data.workingLevel ?? schoolGrade;
      setActiveChild({
        id: childRow.id,
        parentId: childRow.parent_id,
        firstName: childRow.first_name,
        avatar: childRow.avatar,
        gradeLevel: schoolGrade,
        englishLevel: workingLevel,
        mathLevel: workingLevel,
        dailyTimeLimitMinutes: childRow.daily_time_limit_minutes,
        createdAt: childRow.created_at,
        updatedAt: childRow.updated_at,
      });

      setLesson(data.lesson);
      setNextRecommendedLesson(data.nextRecommendedLesson ?? null);

      const resumed = data.sessionProgress;
      if (resumed) {
        setRunId(resumed.runId ?? null);
        setCurrentStep(resumed.currentStep);
        setCurrentQuestionIndex(resumed.currentQuestionIndex);
        setAnsweredQuestionIds(new Set(resumed.answeredQuestionIds));
        setAssignmentScore(resumed.assignmentScore);
        setIsResumedSession(
          Boolean(resumed.runId) &&
            resumed.currentStep !== "not_started" &&
            resumed.currentStep !== "completed"
        );

        if (data.dailyLimitReached) {
          if (
            resumed.currentStep === "not_started" ||
            resumed.currentStep === "watching" ||
            resumed.currentStep === "explained"
          ) {
            setViewState("daily_limit");
            return;
          }
          setLimitReachedAfterQuestion(true);
        }
      }

      setViewState("ready");
    } catch {
      setDenialMessage(
        "We could not connect right now. Check the internet and try opening your lesson again."
      );
      setViewState("network_error");
    }
  }, [lessonId, router]);

  useEffect(() => {
    if (lessonId) {
      void loadPlayerData();
    }
  }, [lessonId, loadPlayerData]);

  const handleTransition = async (nextStep: LessonStep) => {
    if (!activeChild || !lesson || isTransitioning) return;
    if (limitReachedAfterQuestion && nextStep !== "completed") {
      setViewState("daily_limit");
      return;
    }

    setIsTransitioning(true);
    setErrorMsg(null);

    try {
      const res = await fetch(
        `/api/child/lessons/${encodeURIComponent(lesson.id)}/transition`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            runId,
            fromStep: currentStep,
            toStep: nextStep,
          }),
        }
      );

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        requiredVersion?: string;
        runId?: string;
        nextStep?: LessonStep;
        assignmentScore?: number;
        rewards?: RewardSummary | null;
        syncPending?: boolean;
        nextRecommendedLesson?: NextRecommendedLessonSummary | null;
      };

      if (!res.ok) {
        if (data.code === "CONSENT_REQUIRED") {
          setConsentRequiredVersion(data.requiredVersion ?? "current");
          setViewState("consent_required");
          return;
        }
        if (data.code === "daily_limit_reached") {
          setViewState("daily_limit");
          return;
        }
        if (data.code === "INVALID_RUN" || data.code === "STEP_MISMATCH") {
          setDenialMessage(
            data.error ?? "This lesson session is out of date. Reload to continue safely."
          );
          setViewState("stale_session");
          return;
        }
        setErrorMsg(data.error ?? "Could not advance lesson step. Please try again.");
        return;
      }

      if (typeof data.runId === "string" && data.runId) {
        setRunId(data.runId);
      }
      setCurrentStep(data.nextStep ?? nextStep);
      setCurrentQuestionIndex(0);
      setIsResumedSession(false);

      if (typeof data.assignmentScore === "number") {
        setAssignmentScore(data.assignmentScore);
      }
      if (data.rewards !== undefined) {
        setRewardSummary(data.rewards);
      }
      if (typeof data.syncPending === "boolean") {
        setSyncPending(data.syncPending);
      }
      if (data.nextRecommendedLesson !== undefined) {
        setNextRecommendedLesson(data.nextRecommendedLesson);
      }
    } catch {
      setErrorMsg("Could not reach Kidzilla right now. Please tap the button to try again.");
    } finally {
      setIsTransitioning(false);
    }
  };

  // Safe, idempotent rewards/analytics retry using the exact same completed runId
  const handleRetryRewardsSync = async () => {
    if (!lesson || !runId || isRetryingSync) return;
    setIsRetryingSync(true);
    setErrorMsg(null);

    try {
      const res = await fetch(
        `/api/child/lessons/${encodeURIComponent(lesson.id)}/transition`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            runId,
            fromStep: "assignment",
            toStep: "completed",
          }),
        }
      );

      const data = (await res.json().catch(() => ({}))) as {
        code?: string;
        error?: string;
        requiredVersion?: string;
        rewards?: RewardSummary | null;
        syncPending?: boolean;
        assignmentScore?: number;
      };

      if (!res.ok) {
        if (data.code === "CONSENT_REQUIRED") {
          setConsentRequiredVersion(data.requiredVersion ?? "current");
          setViewState("consent_required");
          return;
        }
        setErrorMsg(
          data.error ?? "Your lesson is already saved. Try refreshing rewards again in a moment."
        );
        return;
      }

      if (data.rewards !== undefined) {
        setRewardSummary(data.rewards);
      }
      if (typeof data.assignmentScore === "number") {
        setAssignmentScore(data.assignmentScore);
      }
      setSyncPending(Boolean(data.syncPending));
    } catch {
      setErrorMsg("Still unable to refresh rewards. Your finished lesson is safely saved.");
    } finally {
      setIsRetryingSync(false);
    }
  };

  const handleAdvanceQuestion = () => {
    if (limitReachedAfterQuestion) {
      setViewState("daily_limit");
      return;
    }
    setCurrentQuestionIndex((prev) => prev + 1);
  };

  const handleAnswerSubmitted = async (
    questionId: string,
    givenAnswer: string,
    submissionId: string
  ): Promise<AnswerSubmissionResult> => {
    if (!activeChild || !lesson || !runId) {
      setViewState("stale_session");
      throw new Error("Lesson session is out of date.");
    }
    setErrorMsg(null);

    const res = await fetch(
      `/api/child/lessons/${encodeURIComponent(lesson.id)}/attempt`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runId,
          questionId,
          givenAnswer,
          submissionId,
        }),
      }
    );

    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      requiredVersion?: string;
      isCorrect?: boolean;
      isAssignment?: boolean;
      explanation?: string;
      dailyLimitReached?: boolean;
    };

    if (!res.ok) {
      if (data.code === "CONSENT_REQUIRED") {
        setConsentRequiredVersion(data.requiredVersion ?? "current");
        setViewState("consent_required");
      } else if (data.code === "INVALID_RUN" || data.code === "INVALID_STAGE") {
        setDenialMessage(
          data.error ?? "This lesson session is out of date. Reload to continue safely."
        );
        setViewState("stale_session");
      }
      const message = data.error ?? "Could not save your answer.";
      setErrorMsg(message);
      throw new Error(message);
    }

    if (typeof data.isCorrect !== "boolean") {
      throw new Error("Invalid grading response.");
    }

    setAnsweredQuestionIds((prev) => {
      const next = new Set(prev);
      next.add(questionId);
      return next;
    });

    if (data.isAssignment && data.isCorrect) {
      setAssignmentScore((prev) => prev + 1);
    }

    if (data.dailyLimitReached) {
      setLimitReachedAfterQuestion(true);
    }

    return {
      isCorrect: data.isCorrect,
      explanation: data.explanation ?? "",
    };
  };

  return (
    <LessonPlayerView
      viewState={viewState}
      child={activeChild}
      lesson={lesson}
      currentStep={currentStep}
      currentQuestionIndex={currentQuestionIndex}
      answeredQuestionIds={answeredQuestionIds}
      assignmentScore={assignmentScore}
      rewardSummary={rewardSummary}
      nextRecommendedLesson={nextRecommendedLesson}
      isResumedSession={isResumedSession}
      isTransitioning={isTransitioning}
      limitReachedAfterQuestion={limitReachedAfterQuestion}
      syncPending={syncPending}
      isRetryingSync={isRetryingSync}
      errorMsg={errorMsg}
      denialMessage={denialMessage}
      consentRequiredVersion={consentRequiredVersion}
      onTransition={(nextStep) => void handleTransition(nextStep)}
      onAdvanceQuestion={handleAdvanceQuestion}
      onAnswerSubmitted={handleAnswerSubmitted}
      onRetryLoad={() => void loadPlayerData()}
      onRetryRewardsSync={() => void handleRetryRewardsSync()}
    />
  );
}
