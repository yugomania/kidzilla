"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Mascot from "@/components/Mascot";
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
import {
  checkChildDailyTimeLimit,
  DailyTimeLimitReachedError,
  fetchLessonSessionProgress,
  LESSON_STEP_SEQUENCE,
  performLessonTransition,
  type LessonStep,
} from "@/modules/sessions";
import { fetchLessonBundle, type LessonBundle } from "@/modules/curriculum";
import { recordQuestionAttempt } from "@/modules/assessment";
import { canAccessChildProfile, type ChildProfile } from "@/modules/identity";
import {
  completeLessonAndUpdateProjections,
} from "@/modules/analytics";
import {
  computeStarsForAssignment,
  type RewardSummary,
} from "@/modules/rewards";
import { createClient } from "@/lib/supabase/client";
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
  const [currentStep, setCurrentStep] = useState<LessonStep>("not_started");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answeredQuestionIds, setAnsweredQuestionIds] = useState<Set<string>>(new Set());
  const [assignmentScore, setAssignmentScore] = useState(0);
  const [dailyLimitBlocked, setDailyLimitBlocked] = useState(false);
  const [limitReachedAfterQuestion, setLimitReachedAfterQuestion] = useState(false);
  const [rewardSummary, setRewardSummary] = useState<RewardSummary | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function loadPlayerData() {
      setIsLoading(true);
      setErrorMsg(null);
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

      const [bundle, limitStatus] = await Promise.all([
        fetchLessonBundle(supabase, lessonId),
        checkChildDailyTimeLimit({
          supabase,
          childId: childRow.id as string,
        }),
      ]);
      setLesson(bundle);

      if (bundle) {
        const resumed = await fetchLessonSessionProgress(
          supabase,
          childRow.id as string,
          lessonId,
          bundle.practiceQuestions.map((q) => q.id),
          bundle.assignmentQuestions.map((q) => q.id)
        );
        setCurrentStep(resumed.currentStep);
        setCurrentQuestionIndex(resumed.currentQuestionIndex);
        setAnsweredQuestionIds(resumed.answeredQuestionIds);
        setAssignmentScore(resumed.assignmentScore);

        if (limitStatus.limitReached) {
          // Block starting a new lesson or advancing outside an active question
          if (
            resumed.currentStep === "not_started" ||
            resumed.currentStep === "watching" ||
            resumed.currentStep === "explained"
          ) {
            setDailyLimitBlocked(true);
          } else {
            // Let child finish the current question in practising/assignment first
            setLimitReachedAfterQuestion(true);
          }
        }
      } else if (limitStatus.limitReached) {
        setDailyLimitBlocked(true);
      }

      const schoolGrade = childRow.grade_level as GradeLevel;
      setActiveChild({
        id: childRow.id as string,
        parentId: childRow.parent_id as string,
        firstName: childRow.first_name as string,
        avatar: childRow.avatar as string,
        gradeLevel: schoolGrade,
        englishLevel: schoolGrade,
        mathLevel: schoolGrade,
        dailyTimeLimitMinutes: childRow.daily_time_limit_minutes as number,
        createdAt: childRow.created_at as string,
        updatedAt: childRow.updated_at as string,
      });
      setIsLoading(false);
    }

    if (lessonId) {
      loadPlayerData();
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
      const supabase = createClient();
      if (nextStep === "completed" && currentStep === "assignment") {
        const { rewards } = await completeLessonAndUpdateProjections({
          supabase,
          activeChildId: activeChild.id,
          targetChildId: activeChild.id,
          lessonId: lesson.id,
          assignmentScore,
          assignmentTotal: lesson.assignmentQuestions.length,
        });
        setCurrentStep(nextStep);
        setCurrentQuestionIndex(0);
        setRewardSummary(rewards);
      } else {
        await performLessonTransition({
          supabase,
          activeChildId: activeChild.id,
          targetChildId: activeChild.id,
          lessonId: lesson.id,
          fromStep: currentStep,
          toStep: nextStep,
          assignmentScore,
          assignmentTotal: lesson.assignmentQuestions.length,
          enforceDailyTimeLimit: currentStep === "not_started" && nextStep === "watching",
        });

        setCurrentStep(nextStep);
        setCurrentQuestionIndex(0);
      }
    } catch (err: unknown) {
      if (err instanceof DailyTimeLimitReachedError) {
        setDailyLimitBlocked(true);
        return;
      }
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
    isCorrect: boolean,
    isAssignment: boolean
  ) => {
    if (!activeChild || !lesson) return;
    setErrorMsg(null);

    setAnsweredQuestionIds((prev) => {
      const next = new Set(prev);
      next.add(questionId);
      return next;
    });

    if (isAssignment && isCorrect) {
      setAssignmentScore((prev) => prev + 1);
    }

    try {
      const supabase = createClient();
      await recordQuestionAttempt({
        supabase,
        activeChildId: activeChild.id,
        targetChildId: activeChild.id,
        lessonId: lesson.id,
        questionId,
        givenAnswer,
        isCorrect,
        isAssignment,
      });

      const limitStatus = await checkChildDailyTimeLimit({
        supabase,
        childId: activeChild.id,
      });
      if (limitStatus.limitReached) {
        setLimitReachedAfterQuestion(true);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save your answer.");
    }
  };

  if (isLoading || !activeChild) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Loading lesson...
      </div>
    );
  }

  if (dailyLimitBlocked) {
    return (
      <DailyLimitScreen
        childName={activeChild.firstName}
        dailyLimitMinutes={activeChild.dailyTimeLimitMinutes}
        starsCount={rewardSummary?.stars ?? 0}
      />
    );
  }

  const density = activeChild.gradeLevel === "grade_1" ? "early" : "standard";

  if (!lesson) {
    return (
      <div data-density={density} className="flex flex-col flex-1 p-5 bg-cream gap-4">
        <Link href="/child/home">
          <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
            Back to Subjects
          </Button>
        </Link>
        <Card variant="sun-tint" className="space-y-2">
          <h1 className="font-heading text-h2 text-ink">Lesson not found</h1>
          <p className="font-body text-body text-ink">
            Pick another lesson from your subject room.
          </p>
        </Card>
      </div>
    );
  }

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

            <div className={styles.welcome}><Mascot variant="owl" className={styles.character} sizes="120px" /><p>Here is the big idea.</p></div>
            <div className="p-5 bg-cream border-3 border-ink rounded-md">
              <p className="font-body text-lesson text-ink leading-relaxed max-w-[60ch]">
                {lesson.shortExplanation}
              </p>
            </div>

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
                  onAnswerSubmitted={(givenAnswer, isCorrect) => {
                    void handleAnswer(currentPracticeQ.id, givenAnswer, isCorrect, false);
                  }}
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
                  onAnswerSubmitted={(givenAnswer, isCorrect) => {
                    void handleAnswer(currentAssignmentQ.id, givenAnswer, isCorrect, true);
                  }}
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
