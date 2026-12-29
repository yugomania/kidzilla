"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import LessonPlayerView, {
  type LessonPlayerViewState,
  type NextRecommendedLessonSummary,
} from "@/components/LessonPlayerView";
import { evaluateAnswer } from "@/modules/assessment";
import type { LessonBundle } from "@/modules/curriculum";
import type { RewardSummary } from "@/modules/rewards";
import { LESSON_STEP_SEQUENCE, type LessonStep } from "@/modules/sessions";
import { PREVIEW_LESSONS, PREVIEW_OWL_REPLIES, PREVIEW_QUESTIONS } from "../fixtures";

type PreviewMode =
  | "lesson"
  | "resumed"
  | "video_backup"
  | "video_unavailable"
  | "sync_pending"
  | "loading"
  | "network_error"
  | "stale_session"
  | "locked"
  | "daily_limit"
  | "consent_required";

const STEP_BUTTON_LABELS: Record<LessonStep, string> = {
  not_started: "1. Intro",
  watching: "2. Video",
  explained: "3. Key Idea + Owl",
  practising: "4. Practice",
  assignment: "5. Assignment",
  completed: "6. Complete",
};

function buildPreviewLessonBundle(subject: "mathematics" | "english"): LessonBundle {
  const source =
    subject === "mathematics" ? PREVIEW_LESSONS[1] : PREVIEW_LESSONS[3];
  const practiceQs =
    subject === "mathematics"
      ? [PREVIEW_QUESTIONS[0], PREVIEW_QUESTIONS[1]]
      : [PREVIEW_QUESTIONS[0]];
  const assignQs = [PREVIEW_QUESTIONS[2], PREVIEW_QUESTIONS[3]];

  return {
    id: source.id,
    topicId: "preview-topic",
    subjectCode: subject,
    gradeLevel: source.gradeLevel,
    title: source.title,
    shortExplanation: source.shortExplanation,
    orderIndex: subject === "mathematics" ? 2 : 1,
    durationSeconds: 300,
    objectives: [
      ...source.objectives,
      subject === "mathematics"
        ? "Check your total by counting every object one more time"
        : "Say each word aloud and listen carefully for the vowel sound",
    ],
    primaryYoutubeId: "preview-primary",
    fallbackYoutubeId: "preview-backup",
    practiceQuestions: practiceQs.map((q) => ({
      ...q,
      isAssignment: false,
      status: "approved",
    })),
    assignmentQuestions: assignQs.map((q) => ({
      ...q,
      isAssignment: true,
      status: "approved",
    })),
  };
}

export default function PreviewLessonPage() {
  const [subject, setSubject] = useState<"mathematics" | "english">("mathematics");
  const [step, setStep] = useState<LessonStep>("not_started");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("lesson");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(new Set());
  const [assignmentScore, setAssignmentScore] = useState(2);
  const [failNextSave, setFailNextSave] = useState(false);
  const [syncPending, setSyncPending] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const lastSubmissionRef = useRef<string | null>(null);

  const lesson = useMemo(() => buildPreviewLessonBundle(subject), [subject]);

  const nextLesson: NextRecommendedLessonSummary =
    subject === "mathematics"
      ? {
          id: "preview-math-3",
          title: "Number Bonds to 5",
          subjectCode: "mathematics",
          href: "/preview/subject",
        }
      : {
          id: "preview-eng-2",
          title: "Reading Everyday Sight Words",
          subjectCode: "english",
          href: "/preview/subject",
        };

  const rewardSummary: RewardSummary = {
    childId: "preview-child-zainab",
    points: syncPending ? 120 : 150,
    stars: syncPending ? 10 : 13,
    currentStreakDays: 3,
    badges: [
      {
        code: "first_lesson",
        title: "First Explorer",
        description: "Completed your very first lesson!",
        earnedAt: "2026-12-20T09:00:00Z",
      },
      {
        code: "first_perfect_assignment",
        title: "Star Scholar",
        description: "Got every assignment question right!",
        earnedAt: "2026-12-26T10:00:00Z",
      },
    ],
  };

  let viewState: LessonPlayerViewState = "ready";
  if (previewMode === "loading") viewState = "loading";
  else if (previewMode === "network_error") viewState = "network_error";
  else if (previewMode === "stale_session") viewState = "stale_session";
  else if (previewMode === "locked") viewState = "unavailable_or_locked";
  else if (previewMode === "daily_limit") viewState = "daily_limit";
  else if (previewMode === "consent_required") viewState = "consent_required";

  const videoPreviewState =
    previewMode === "video_unavailable"
      ? "unavailable"
      : previewMode === "video_backup"
        ? "backup"
        : "approved";

  const applyStepJump = (target: LessonStep) => {
    setStep(target);
    setQuestionIndex(0);
    setAnsweredIds(new Set());
    if (previewMode !== "resumed" && previewMode !== "sync_pending") {
      setPreviewMode("lesson");
    }
    if (target === "completed" && previewMode === "sync_pending") {
      setSyncPending(true);
    } else if (target !== "completed") {
      setSyncPending(false);
    }
  };

  const selectPreviewMode = (mode: PreviewMode) => {
    setPreviewMode(mode);
    if (mode === "resumed") {
      setStep("practising");
      setQuestionIndex(0);
      setAnsweredIds(new Set());
      setSyncPending(false);
    } else if (mode === "video_backup" || mode === "video_unavailable") {
      setStep("watching");
      setSyncPending(false);
    } else if (mode === "sync_pending") {
      setStep("completed");
      setAssignmentScore(2);
      setSyncPending(true);
    } else {
      setSyncPending(false);
    }
  };

  const handleRetryRewardsSync = () => {
    setIsRetryingSync(true);
    window.setTimeout(() => {
      setSyncPending(false);
      setPreviewMode("lesson");
      setIsRetryingSync(false);
    }, 350);
  };

  return (
    <div className="min-h-screen bg-cream">
      {/* Development-Only Preview Inspector Bar */}
      <div
        role="region"
        aria-label="Development preview controls"
        className="w-full border-b-2 border-ink bg-sun-tint px-4 py-3"
      >
        <div className="max-w-[960px] mx-auto space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-heading text-caption text-ink">
              DEV PREVIEW · Milestone 11F Lesson Player (Synthetic Fixtures Only)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/preview/assessment"
                className="inline-flex items-center min-h-[48px] px-2 rounded-sm underline font-heading text-caption text-ink focus-ring"
              >
                Assessment Preview
              </Link>
              <Link
                href="/preview"
                className="inline-flex items-center min-h-[48px] px-2 rounded-sm underline font-heading text-caption text-ink focus-ring"
              >
                All Previews
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSubject("mathematics");
                setQuestionIndex(0);
                setAnsweredIds(new Set());
              }}
              className={`min-h-[48px] px-3.5 rounded-sm border-2 border-ink font-heading text-caption cursor-pointer ${
                subject === "mathematics" ? "bg-coral text-ink" : "bg-paper text-ink"
              }`}
            >
              Mathematics
            </button>
            <button
              type="button"
              onClick={() => {
                setSubject("english");
                setQuestionIndex(0);
                setAnsweredIds(new Set());
              }}
              className={`min-h-[48px] px-3.5 rounded-sm border-2 border-ink font-heading text-caption cursor-pointer ${
                subject === "english" ? "bg-teal text-ink" : "bg-paper text-ink"
              }`}
            >
              English
            </button>

            <label className="inline-flex items-center gap-2 min-h-[48px] px-3 rounded-sm border-2 border-ink bg-paper font-body text-caption text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={failNextSave}
                onChange={(e) => setFailNextSave(e.target.checked)}
                className="w-5 h-5"
              />
              <span>Simulate Temp Save Error</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {LESSON_STEP_SEQUENCE.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => applyStepJump(s)}
                className={`min-h-[48px] px-3 rounded-sm border-2 border-ink font-heading text-caption cursor-pointer ${
                  viewState === "ready" && step === s
                    ? "bg-ink text-cream"
                    : "bg-cream text-ink"
                }`}
              >
                {STEP_BUTTON_LABELS[s]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["lesson", "Normal"],
                ["resumed", "Resumed"],
                ["video_backup", "Backup Video"],
                ["video_unavailable", "Video Unavailable"],
                ["sync_pending", "Sync Pending"],
                ["loading", "Loading"],
                ["network_error", "Network Error"],
                ["stale_session", "Stale Session"],
                ["locked", "Locked"],
                ["daily_limit", "Daily Limit"],
                ["consent_required", "Consent Renewal"],
              ] as Array<[PreviewMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => selectPreviewMode(mode)}
                className={`min-h-[48px] px-3 rounded-sm border-2 border-ink font-body text-caption cursor-pointer ${
                  previewMode === mode ? "bg-sun text-ink font-bold" : "bg-paper text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Exact Production LessonPlayerView */}
      <LessonPlayerView
        isPreview
        viewState={viewState}
        child={{
          firstName: "Zainab",
          gradeLevel: "grade_1",
          dailyTimeLimitMinutes: 20,
        }}
        lesson={lesson}
        currentStep={step}
        currentQuestionIndex={questionIndex}
        answeredQuestionIds={answeredIds}
        assignmentScore={assignmentScore}
        rewardSummary={rewardSummary}
        nextRecommendedLesson={nextLesson}
        isResumedSession={previewMode === "resumed"}
        syncPending={syncPending}
        isRetryingSync={isRetryingSync}
        videoPreviewState={videoPreviewState}
        backToSubjectsHref="/preview/child-home"
        backToLessonsHref="/preview/subject"
        stickersHref="/preview/rewards"
        onOwlAskOverride={async (mode) => ({
          reply: PREVIEW_OWL_REPLIES[mode],
          source: `${lesson.title} (synthetic preview)`,
          generated: false,
        })}
        onTransition={(nextStep) => {
          setStep(nextStep);
          setQuestionIndex(0);
          if (nextStep === "completed" && previewMode === "sync_pending") {
            setSyncPending(true);
          }
        }}
        onAdvanceQuestion={() => setQuestionIndex((prev) => prev + 1)}
        onAnswerSubmitted={async (questionId, givenAnswer, submissionId) => {
          if (failNextSave) {
            setFailNextSave(false);
            lastSubmissionRef.current = submissionId;
            throw new Error("Temporary preview save failure.");
          }
          const q = [...lesson.practiceQuestions, ...lesson.assignmentQuestions].find(
            (item) => item.id === questionId
          );
          if (!q) {
            throw new Error("Question unavailable.");
          }
          const isCorrect = evaluateAnswer(q.type, givenAnswer, q.correctAnswer);
          setAnsweredIds((prev) => {
            const next = new Set(prev);
            next.add(questionId);
            return next;
          });
          if (q.isAssignment && isCorrect) {
            setAssignmentScore((prev) => Math.min(lesson.assignmentQuestions.length, prev + 1));
          }
          const reusedSameId = lastSubmissionRef.current === submissionId;
          lastSubmissionRef.current = submissionId;
          return {
            isCorrect,
            explanation: reusedSameId
              ? `${q.explanation} (Retry succeeded with the same submission ID.)`
              : q.explanation,
          };
        }}
        onRetryLoad={() => setPreviewMode("lesson")}
        onRetryRewardsSync={handleRetryRewardsSync}
      />
    </div>
  );
}
