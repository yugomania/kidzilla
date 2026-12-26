"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Mascot from "@/components/Mascot";
import OwlTutor from "@/components/OwlTutor";
import styles from "./lesson.module.css";
import { useParams, useRouter } from "next/navigation";
import {
  Button,
  Card,
  FeedbackBanner,
  SpeakerButton,
  StarCounter,
} from "@/components/design";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  PlayIcon,
  StarIcon,
} from "@/components/icons";
import YouTubePlayer from "@/components/YouTubePlayer";
import QuestionCard from "@/components/QuestionCard";
import DailyLimitScreen from "@/components/DailyLimitScreen";
import ConsentRenewalRequiredScreen from "@/components/ConsentRenewalRequiredScreen";
import {
  LESSON_STEP_SEQUENCE,
  type LessonStep,
} from "@/modules/sessions";
import { type LessonBundle } from "@/modules/curriculum";
import { type ChildProfile } from "@/modules/identity";
import {
  computeStarsForAssignment,
  type RewardSummary,
} from "@/modules/rewards";
import type { GradeLevel } from "@/types/database.types";

const STEP_LABELS: Record<LessonStep, { title: string; stepNumber: number }> = {
  not_started: { title: "Lesson Preview", stepNumber: 1 },
  watching: { title: "Watch Video", stepNumber: 2 },
  explained: { title: "Lesson Key", stepNumber: 3 },
  practising: { title: "Practice", stepNumber: 4 },
  assignment: { title: "Assignment", stepNumber: 5 },
  completed: { title: "Lesson Complete", stepNumber: 6 },
};

export default function LessonPlayerPage() {
  const params = useParams();
  const router = useRouter();
  const lessonId = (params.lessonId as string) || "";

  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);
  const [lesson, setLesson] = useState<LessonBundle | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [runId, setRunId] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<LessonStep>("not_started");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answeredQuestionIds, setAnsweredQuestionIds] = useState<Set<string>>(new Set());
  const [assignmentScore, setAssignmentScore] = useState(0);
  const [dailyLimitBlocked, setDailyLimitBlocked] = useState(false);
  const [limitReachedAfterQuestion, setLimitReachedAfterQuestion] = useState(false);
  const [rewardSummary, setRewardSummary] = useState<RewardSummary | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [denialMessage, setDenialMessage] = useState<string | null>(null);
  const [consentRequiredVersion, setConsentRequiredVersion] = useState<string | null>(null);
  const [limitChildInfo, setLimitChildInfo] = useState<{
    firstName: string;
    dailyLimitMinutes: number;
  } | null>(null);

  useEffect(() => {
    async function loadPlayerData() {
      setIsLoading(true);
      setErrorMsg(null);
      setDenialMessage(null);
      setConsentRequiredVersion(null);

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
          setIsLoading(false);
          return;
        }
        if (data.code === "daily_limit_reached") {
          setLimitChildInfo({
            firstName: data.childName ?? "Learner",
            dailyLimitMinutes: data.dailyLimitMinutes ?? 20,
          });
          setDailyLimitBlocked(true);
          setIsLoading(false);
          return;
        }
        setLesson(null);
        setDenialMessage(data.error ?? "Pick another lesson from your subject room.");
        setIsLoading(false);
        return;
      }

      if (!data.child || !data.lesson) {
        setLesson(null);
        setDenialMessage("Lesson unavailable.");
        setIsLoading(false);
        return;
      }

      const childRow = data.child;
      const resumed = data.sessionProgress;
      setLesson(data.lesson);

      if (resumed) {
        setRunId(resumed.runId ?? null);
        setCurrentStep(resumed.currentStep);
        setCurrentQuestionIndex(resumed.currentQuestionIndex);
        setAnsweredQuestionIds(new Set(resumed.answeredQuestionIds));
        setAssignmentScore(resumed.assignmentScore);

        if (data.dailyLimitReached) {
          if (
            resumed.currentStep === "not_started" ||
            resumed.currentStep === "watching" ||
            resumed.currentStep === "explained"
          ) {
            setDailyLimitBlocked(true);
          } else {
            setLimitReachedAfterQuestion(true);
          }
        }
      }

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
      setIsLoading(false);
    }

    if (lessonId) {
      void loadPlayerData();
    }
  }, [lessonId, router]);

  const handleTransition = async (nextStep: LessonStep) => {
    if (!activeChild || !lesson || isTransitioning) return;
    if (limitReachedAfterQuestion && nextStep !== "completed") {
      setDailyLimitBlocked(true);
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
      };

      if (!res.ok) {
        if (data.code === "CONSENT_REQUIRED") {
          setConsentRequiredVersion(data.requiredVersion ?? "current");
          return;
        }
        if (data.code === "daily_limit_reached") {
          setDailyLimitBlocked(true);
          return;
        }
        setErrorMsg(data.error ?? "Could not advance lesson step.");
        return;
      }

      if (typeof data.runId === "string" && data.runId) {
        setRunId(data.runId);
      }
      setCurrentStep(data.nextStep ?? nextStep);
      setCurrentQuestionIndex(0);
      if (typeof data.assignmentScore === "number") {
        setAssignmentScore(data.assignmentScore);
      }
      if (data.rewards) {
        setRewardSummary(data.rewards);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Could not advance lesson step.");
    } finally {
      setIsTransitioning(false);
    }
  };

  const handleAdvanceQuestion = () => {
    if (limitReachedAfterQuestion) {
      setDailyLimitBlocked(true);
      return;
    }
    setCurrentQuestionIndex((prev) => prev + 1);
  };

  const handleAnswer = async (
    questionId: string,
    givenAnswer: string,
    submissionId: string
  ): Promise<{ isCorrect: boolean; explanation: string }> => {
    if (!activeChild || !lesson || !runId) {
      throw new Error("Lesson unavailable.");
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

  if (consentRequiredVersion) {
    return <ConsentRenewalRequiredScreen requiredVersion={consentRequiredVersion} />;
  }

  if (dailyLimitBlocked && (activeChild || limitChildInfo)) {
    return (
      <DailyLimitScreen
        childName={activeChild?.firstName ?? limitChildInfo?.firstName ?? "Learner"}
        dailyLimitMinutes={
          activeChild?.dailyTimeLimitMinutes ?? limitChildInfo?.dailyLimitMinutes ?? 20
        }
        starsCount={rewardSummary?.stars ?? 0}
      />
    );
  }

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Loading lesson...
      </div>
    );
  }

  if (!lesson || !activeChild) {
    const density = activeChild?.gradeLevel === "grade_1" ? "early" : "standard";
    return (
      <div data-density={density} className="flex flex-col flex-1 p-5 bg-cream gap-4">
        <Link href="/child/home">
          <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
            Back to Subjects
          </Button>
        </Link>
        <Card variant="sun-tint" className="space-y-2">
          <h1 className="font-heading text-h2 text-ink">Lesson unavailable</h1>
          <p className="font-body text-body text-ink">
            {denialMessage ?? "Pick another lesson from your subject room."}
          </p>
        </Card>
      </div>
    );
  }

  const density = activeChild.gradeLevel === "grade_1" ? "early" : "standard";

  const isMath = lesson.subjectCode === "mathematics";
  const currentPracticeQ = lesson.practiceQuestions[currentQuestionIndex];
  const currentAssignmentQ = lesson.assignmentQuestions[currentQuestionIndex];
  const isCurrentPracticeAnswered = currentPracticeQ
    ? answeredQuestionIds.has(currentPracticeQ.id)
    : true;
  const isCurrentAssignmentAnswered = currentAssignmentQ
    ? answeredQuestionIds.has(currentAssignmentQ.id)
    : true;

  return (
    <div
      data-density={density}
      className={styles.shell}
    >
      <main className={styles.content}>
        {/* Top Bar & Step Indicator */}
        <header className={styles.header}>
          <Link href={`/child/subject/${lesson.subjectCode}`}>
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Lessons
            </Button>
          </Link>

          <div className="text-right">
            <span className="font-heading text-body text-ink block leading-tight">
              {STEP_LABELS[currentStep].title}
            </span>
            <span className="font-body text-caption text-ink-soft">
              Step {STEP_LABELS[currentStep].stepNumber} of 6
            </span>
          </div>
        </header>

        {/* 6-Step Strip (flat color + ink border, no countdowns) */}
        <div
          className={styles.steps} role="progressbar" aria-valuemin={1} aria-valuemax={6} aria-valuenow={STEP_LABELS[currentStep].stepNumber}
          aria-label={`Lesson progress: step ${STEP_LABELS[currentStep].stepNumber} of 6`}
        >
          {LESSON_STEP_SEQUENCE.map((step, idx) => {
            const currentIdx = STEP_LABELS[currentStep].stepNumber - 1;
            const isDone = idx < currentIdx;
            const isCurrent = idx === currentIdx;

            return (
              <div
                key={step}
                className={isDone ? styles.done : isCurrent ? styles.current : styles.future}
              />
            );
          })}
        </div>

        {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

        {/* STEP 1: NOT STARTED */}
        {currentStep === "not_started" && (
          <Card variant={isMath ? "coral-tint" : "teal-tint"} className={styles.panel}>
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <span className="inline-block px-3 py-1 bg-cream border-2 border-ink rounded-full font-heading text-caption text-ink">
                  {isMath ? "Mathematics" : "English"} •{" "}
                  {lesson.gradeLevel.replace("_", " ").toUpperCase()}
                </span>
                <h1 className="font-heading text-h1 text-ink leading-tight">
                  {lesson.title}
                </h1>
              </div>

              <SpeakerButton
                label="Read lesson goals aloud"
                textToRead={`${lesson.title}. Today you will learn: ${lesson.objectives.join(". ")}`}
              />
            </div>

            <div className={styles.welcome}><Mascot variant="dinosaur" className={styles.character} sizes="120px" /><p>Ready for a new adventure?</p></div>
            <div className="p-4 bg-cream border-2 border-ink rounded-md space-y-2">
              <h2 className="font-heading text-body text-ink">What you will learn today:</h2>
              <ul className="list-disc pl-5 space-y-1 font-body text-body text-ink max-w-[60ch]">
                {lesson.objectives.map((obj, idx) => (
                  <li key={idx}>{obj}</li>
                ))}
              </ul>
            </div>

            <Button
              type="button"
              variant="primary"
              size="main"
              disabled={isTransitioning}
              onClick={() => handleTransition("watching")}
              icon={<PlayIcon size={22} />}
              className={styles.action}
            >
              Start &amp; Watch Video
            </Button>
          </Card>
        )}

        {/* STEP 2: WATCHING */}
        {currentStep === "watching" && (
          <div className={styles.stack}>
            <Card variant="cream" className={styles.stack}>
              <div className="flex items-center justify-between gap-3">
                <h1 className="font-heading text-h2 text-ink">Watch the Lesson Video</h1>
                <SpeakerButton
                  label="Read video step instruction aloud"
                  textToRead={`Watch the lesson video for ${lesson.title}, then tap I Finished Watching.`}
                />
              </div>

              <YouTubePlayer
                primaryVideoId={lesson.primaryYoutubeId}
                fallbackVideoId={lesson.fallbackYoutubeId}
                title={lesson.title}
              />
            </Card>

            <Button
              type="button"
              variant="primary"
              size="main"
              disabled={isTransitioning}
              onClick={() => handleTransition("explained")}
              icon={<ArrowRightIcon size={22} />}
              className={styles.action}
            >
              I Finished Watching
            </Button>
          </div>
        )}

        {/* STEP 3: EXPLAINED (Static Lesson Text Only, No AI) */}
        {currentStep === "explained" && (
          <Card variant="sun-tint" className={styles.panel}>
            <div className="flex items-center justify-between gap-3">
              <h1 className="font-heading text-h2 text-ink">Lesson Key Idea</h1>
              <SpeakerButton
                label="Read lesson explanation aloud"
                textToRead={lesson.shortExplanation}
              />
            </div>


            <div className="p-5 bg-cream border-3 border-ink rounded-md">
              <p className="font-body text-lesson text-ink leading-relaxed max-w-[60ch]">
                {lesson.shortExplanation}
              </p>
            </div>

            <OwlTutor key={lesson.id} lessonId={lesson.id} />
            <Button
              type="button"
              variant="primary"
              size="main"
              disabled={isTransitioning}
              onClick={() => handleTransition("practising")}
              icon={<ArrowRightIcon size={22} />}
              className={styles.action}
            >
              Start Practice Questions
            </Button>
          </Card>
        )}

        {/* STEP 4: PRACTISING (Approved Questions Only, One Per Screen) */}
        {currentStep === "practising" && (
          <div className={styles.stack}>
            {currentPracticeQ ? (
              <>
                <QuestionCard
                  key={currentPracticeQ.id}
                  question={currentPracticeQ}
                  questionNumber={currentQuestionIndex + 1}
                  totalQuestions={lesson.practiceQuestions.length}
                  onAnswerSubmitted={(givenAnswer, submissionId) =>
                    handleAnswer(currentPracticeQ.id, givenAnswer, submissionId)
                  }
                />

                {currentQuestionIndex < lesson.practiceQuestions.length - 1 ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    disabled={!isCurrentPracticeAnswered}
                    onClick={handleAdvanceQuestion}
                    icon={<ArrowRightIcon size={22} />}
                    className={styles.action}
                  >
                    {limitReachedAfterQuestion ? "Finish Question" : "Next Practice Question"}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    disabled={!isCurrentPracticeAnswered || isTransitioning}
                    onClick={() => handleTransition("assignment")}
                    icon={<ArrowRightIcon size={22} />}
                    className={styles.action}
                  >
                    {limitReachedAfterQuestion ? "Finish Question" : "Start Assignment"}
                  </Button>
                )}
              </>
            ) : (
              <Card variant="cream" className={styles.stack}>
                <p className="font-body text-lesson text-ink">
                  No practice questions yet for this lesson. Continue to the assignment!
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="main"
                  disabled={isTransitioning}
                  onClick={() => handleTransition("assignment")}
                  icon={<ArrowRightIcon size={22} />}
                  className={styles.action}
                >
                  Continue to Assignment
                </Button>
              </Card>
            )}
          </div>
        )}

        {/* STEP 5: ASSIGNMENT (Approved Questions Only, One Per Screen) */}
        {currentStep === "assignment" && (
          <div className={styles.stack}>
            {currentAssignmentQ ? (
              <>
                <QuestionCard
                  key={currentAssignmentQ.id}
                  question={currentAssignmentQ}
                  questionNumber={currentQuestionIndex + 1}
                  totalQuestions={lesson.assignmentQuestions.length}
                  onAnswerSubmitted={(givenAnswer, submissionId) =>
                    handleAnswer(currentAssignmentQ.id, givenAnswer, submissionId)
                  }
                />

                {currentQuestionIndex < lesson.assignmentQuestions.length - 1 ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    disabled={!isCurrentAssignmentAnswered}
                    onClick={handleAdvanceQuestion}
                    icon={<ArrowRightIcon size={22} />}
                    className={styles.action}
                  >
                    {limitReachedAfterQuestion ? "Finish Question" : "Next Assignment Question"}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    disabled={!isCurrentAssignmentAnswered || isTransitioning}
                    onClick={() => handleTransition("completed")}
                    icon={<CheckIcon size={22} />}
                    className={styles.action}
                  >
                    Finish Lesson
                  </Button>
                )}
              </>
            ) : (
              <Card variant="cream" className={styles.stack}>
                <p className="font-body text-lesson text-ink">
                  Great work! Tap below to complete this lesson.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="main"
                  disabled={isTransitioning}
                  onClick={() => handleTransition("completed")}
                  icon={<CheckIcon size={22} />}
                  className={styles.action}
                >
                  Finish Lesson
                </Button>
              </Card>
            )}
          </div>
        )}

        {/* STEP 6: COMPLETED */}
        {currentStep === "completed" && (
          <Card variant="sun-tint" className={styles.stack}>
            <div className="flex items-center justify-between gap-3">
              {/* One celebration moment respecting prefers-reduced-motion */}
              <div className="w-16 h-16 rounded-md bg-sun border-3 border-ink shadow-sm flex items-center justify-center ">
                <StarIcon size={36} className="text-ink fill-sun" />
              </div>

              <StarCounter
                count={
                  rewardSummary?.stars ??
                  computeStarsForAssignment(assignmentScore, lesson.assignmentQuestions.length)
                }
                size="large"
              />
            </div>

            <div className={styles.welcome}><Mascot variant="dinosaur" className={styles.character} sizes="120px" /><p>Great effort!</p></div>
            <div className="space-y-2">
              <h1 className="font-heading text-h1 text-ink leading-tight">
                Well done, {activeChild.firstName}!
              </h1>
              <p className="font-body text-lesson text-ink max-w-[60ch]">
                You earned{" "}
                {computeStarsForAssignment(assignmentScore, lesson.assignmentQuestions.length)}{" "}
                star(s) for completing {lesson.title}.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 bg-cream border-2 border-ink rounded-md space-y-1">
                <span className="font-heading text-caption uppercase text-ink-soft block">
                  Assignment Score
                </span>
                <span className="font-heading text-h2 text-ink">
                  {assignmentScore} / {lesson.assignmentQuestions.length} Correct
                </span>
              </div>

              <div className="p-4 bg-leaf border-2 border-ink rounded-md space-y-1">
                <span className="font-heading text-caption uppercase text-ink block">
                  Total Points &amp; Badges
                </span>
                <span className="font-heading text-h2 text-ink">
                  {rewardSummary?.points ?? 50} pts • {rewardSummary?.badges.length ?? 0} Sticker(s)
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Link href="/child/stickers" className="flex-1">
                <Button
                  type="button"
                  variant="primary"
                  size="main"
                  icon={<StarIcon size={22} />}
                  className={styles.action}
                >
                  Open Sticker Book
                </Button>
              </Link>
              <Link href={`/child/subject/${lesson.subjectCode}`} className="flex-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="main"
                  icon={<ArrowRightIcon size={22} />}
                  className={styles.action}
                >
                  Back to Lessons
                </Button>
              </Link>
            </div>
          </Card>
        )}
      </main>

      <footer className="pt-6 pb-2 text-center">
        <p className="font-body text-caption text-ink-soft">
          Kidzilla Guided Lesson • Step {STEP_LABELS[currentStep].stepNumber} of 6
        </p>
      </footer>
    </div>
  );
}
