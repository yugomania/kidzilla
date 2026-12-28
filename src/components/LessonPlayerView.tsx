"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";
import Mascot from "@/components/Mascot";
import OwlTutor, { type OwlTutorMode, type OwlTutorReply } from "@/components/OwlTutor";
import YouTubePlayer from "@/components/YouTubePlayer";
import QuestionCard, { type AnswerSubmissionResult } from "@/components/QuestionCard";
import DailyLimitScreen from "@/components/DailyLimitScreen";
import ConsentRenewalRequiredScreen from "@/components/ConsentRenewalRequiredScreen";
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
  MathWorkshopIcon,
  PlayIcon,
  RefreshIcon,
  StarIcon,
  StoryTreehouseIcon,
} from "@/components/icons";
import type { LessonBundle } from "@/modules/curriculum";
import type { ChildProfile } from "@/modules/identity";
import { computeStarsForAssignment, type RewardSummary } from "@/modules/rewards";
import { LESSON_STEP_SEQUENCE, type LessonStep } from "@/modules/sessions";
import styles from "@/app/child/lesson/[lessonId]/lesson.module.css";

export interface NextRecommendedLessonSummary {
  id: string;
  title: string;
  subjectCode: "mathematics" | "english";
  href: string;
}

export type LessonPlayerViewState =
  | "loading"
  | "ready"
  | "consent_required"
  | "daily_limit"
  | "network_error"
  | "stale_session"
  | "unavailable_or_locked";

export interface LessonPlayerViewProps {
  viewState: LessonPlayerViewState;
  child: Pick<
    ChildProfile,
    "firstName" | "gradeLevel" | "dailyTimeLimitMinutes"
  > | null;
  lesson: LessonBundle | null;
  currentStep: LessonStep;
  currentQuestionIndex: number;
  answeredQuestionIds: ReadonlySet<string>;
  assignmentScore: number;
  rewardSummary: RewardSummary | null;
  nextRecommendedLesson: NextRecommendedLessonSummary | null;
  isResumedSession?: boolean;
  isTransitioning?: boolean;
  limitReachedAfterQuestion?: boolean;
  syncPending?: boolean;
  isRetryingSync?: boolean;
  errorMsg?: string | null;
  denialMessage?: string | null;
  consentRequiredVersion?: string | null;
  backToSubjectsHref?: string;
  backToLessonsHref?: string;
  stickersHref?: string;
  /** Preview-only overrides (never set in production). */
  isPreview?: boolean;
  videoPreviewState?: "approved" | "backup" | "unavailable";
  onOwlAskOverride?: (mode: OwlTutorMode) => Promise<OwlTutorReply>;
  onTransition: (nextStep: LessonStep) => void;
  onAdvanceQuestion: () => void;
  onAnswerSubmitted: (
    questionId: string,
    givenAnswer: string,
    submissionId: string
  ) => Promise<AnswerSubmissionResult>;
  onRetryLoad?: () => void;
  onRetryRewardsSync?: () => void;
}

const STEP_META: Record<LessonStep, { title: string; short: string; stepNumber: number }> = {
  not_started: { title: "Lesson Preview", short: "Intro", stepNumber: 1 },
  watching: { title: "Watch Video", short: "Video", stepNumber: 2 },
  explained: { title: "Lesson Key Idea", short: "Key Idea", stepNumber: 3 },
  practising: { title: "Practice", short: "Practice", stepNumber: 4 },
  assignment: { title: "Assignment", short: "Quiz", stepNumber: 5 },
  completed: { title: "Lesson Complete", short: "Done", stepNumber: 6 },
};

export default function LessonPlayerView({
  viewState,
  child,
  lesson,
  currentStep,
  currentQuestionIndex,
  answeredQuestionIds,
  assignmentScore,
  rewardSummary,
  nextRecommendedLesson,
  isResumedSession = false,
  isTransitioning = false,
  limitReachedAfterQuestion = false,
  syncPending = false,
  isRetryingSync = false,
  errorMsg = null,
  denialMessage = null,
  consentRequiredVersion = null,
  backToSubjectsHref = "/child/home",
  backToLessonsHref,
  stickersHref = "/child/stickers",
  isPreview = false,
  videoPreviewState,
  onOwlAskOverride,
  onTransition,
  onAdvanceQuestion,
  onAnswerSubmitted,
  onRetryLoad,
  onRetryRewardsSync,
}: LessonPlayerViewProps) {
  const density = child?.gradeLevel === "grade_1" ? "early" : "standard";

  if (viewState === "consent_required") {
    return (
      <ConsentRenewalRequiredScreen requiredVersion={consentRequiredVersion ?? "current"} isPreview={isPreview} />
    );
  }

  if (viewState === "daily_limit") {
    return (
      <DailyLimitScreen
        isPreview={isPreview}
        childName={child?.firstName ?? "Learner"}
        dailyLimitMinutes={child?.dailyTimeLimitMinutes ?? 20}
        starsCount={rewardSummary?.stars ?? 0}
      />
    );
  }

  if (viewState === "loading") {
    return (
      <div data-density={density} className={`${styles.shell} bg-treehouse-pattern`}>
        <main className={styles.content} aria-busy="true">
          <Card variant="cream" className={styles.panel}>
            <div className={styles.welcomeStrip}>
              <Mascot variant="owl" className={styles.character} sizes="96px" />
              <div className="space-y-1">
                <h1 className="font-heading text-h2 text-ink">Opening your lesson…</h1>
                <p className="font-body text-body text-ink-soft">
                  Getting your video, story, and questions ready.
                </p>
              </div>
            </div>
          </Card>
        </main>
      </div>
    );
  }

  if (viewState === "network_error") {
    return (
      <div data-density={density} className={`${styles.shell} bg-treehouse-pattern`}>
        <main className={styles.content}>
          <Link href={backToSubjectsHref}>
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Back to Subjects
            </Button>
          </Link>
          <Card variant="cream" className={styles.panel}>
            <div className="space-y-2">
              <h1 className="font-heading text-h1 text-ink">Connection hiccup</h1>
              <p className="font-body text-lesson text-ink max-w-[60ch]">
                {denialMessage ??
                  "We could not load your lesson just now. Check the internet and try again."}
              </p>
            </div>
            {onRetryLoad && (
              <Button
                type="button"
                variant="primary"
                size="main"
                icon={<RefreshIcon size={22} />}
                onClick={onRetryLoad}
                className={styles.primaryAction}
              >
                Try Again
              </Button>
            )}
          </Card>
        </main>
      </div>
    );
  }

  if (viewState === "stale_session") {
    return (
      <div data-density={density} className={`${styles.shell} bg-treehouse-pattern`}>
        <main className={styles.content}>
          <Link href={backToSubjectsHref}>
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Back to Subjects
            </Button>
          </Link>
          <Card variant="sun-tint" className={styles.panel}>
            <div className={styles.welcomeStrip}>
              <Mascot variant="owl" className={styles.character} sizes="96px" />
              <div className="space-y-1">
                <h1 className="font-heading text-h1 text-ink">Let&apos;s refresh your spot</h1>
                <p className="font-body text-body text-ink max-w-[60ch]">
                  {denialMessage ??
                    "This lesson was updated on another tab or moment ago. Reload to pick up safely right where you left off."}
                </p>
              </div>
            </div>
            {onRetryLoad && (
              <Button
                type="button"
                variant="primary"
                size="main"
                icon={<RefreshIcon size={22} />}
                onClick={onRetryLoad}
                className={styles.primaryAction}
              >
                Reload Lesson
              </Button>
            )}
          </Card>
        </main>
      </div>
    );
  }

  if (viewState === "unavailable_or_locked" || !lesson || !child) {
    return (
      <div data-density={density} className={`${styles.shell} bg-treehouse-pattern`}>
        <main className={styles.content}>
          <Link href={backToSubjectsHref}>
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Back to Subjects
            </Button>
          </Link>
          <Card variant="sun-tint" className={styles.panel}>
            <div className={styles.welcomeStrip}>
              <Mascot variant="dinosaur" className={styles.character} sizes="96px" />
              <div className="space-y-1">
                <h1 className="font-heading text-h1 text-ink">Lesson unavailable</h1>
                <p className="font-body text-lesson text-ink max-w-[60ch]">
                  {denialMessage ??
                    "Finish the earlier lesson first, or pick another lesson from your subject room."}
                </p>
              </div>
            </div>
            <Link href={backToSubjectsHref}>
              <Button
                type="button"
                variant="primary"
                size="main"
                icon={<ArrowRightIcon size={22} />}
                className={styles.primaryAction}
              >
                Go to Subject Rooms
              </Button>
            </Link>
          </Card>
        </main>
      </div>
    );
  }

  const isMath = lesson.subjectCode === "mathematics";
  const resolvedBackToLessons = backToLessonsHref ?? `/child/subject/${lesson.subjectCode}`;
  const currentStepMeta = STEP_META[currentStep];
  const currentStepIndex = currentStepMeta.stepNumber - 1;
  const currentPracticeQ = lesson.practiceQuestions[currentQuestionIndex];
  const currentAssignmentQ = lesson.assignmentQuestions[currentQuestionIndex];
  const isCurrentPracticeAnswered = currentPracticeQ
    ? answeredQuestionIds.has(currentPracticeQ.id)
    : true;
  const isCurrentAssignmentAnswered = currentAssignmentQ
    ? answeredQuestionIds.has(currentAssignmentQ.id)
    : true;

  const lessonStars = computeStarsForAssignment(
    assignmentScore,
    lesson.assignmentQuestions.length
  );

  return (
    <div data-density={density} className={`${styles.shell} bg-treehouse-pattern`}>
      <main className={styles.content}>
        {/* Top Navigation & Stage Status */}
        <header className={styles.header}>
          <Link href={resolvedBackToLessons}>
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Lessons
            </Button>
          </Link>

          <div className={styles.stepStatus}>
            <span className={styles.stepPill}>
              Step {currentStepMeta.stepNumber} of 6 · {currentStepMeta.title}
            </span>
          </div>
        </header>

        {/* Non-interactive 6-Stage Visual Progress Rail (cannot bypass stages) */}
        <ol
          className={styles.rail}
          aria-label={`Lesson progress: step ${currentStepMeta.stepNumber} of 6, ${currentStepMeta.title}`}
        >
          {LESSON_STEP_SEQUENCE.map((step, idx) => {
            const isDone = idx < currentStepIndex;
            const isCurrent = idx === currentStepIndex;
            const meta = STEP_META[step];

            return (
              <li
                key={step}
                className={styles.railItem}
                aria-current={isCurrent ? "step" : undefined}
              >
                <span
                  className={`${styles.railNode} ${
                    isDone ? styles.railNodeDone : isCurrent ? styles.railNodeCurrent : ""
                  }`}
                >
                  {isDone ? <CheckIcon size={18} /> : meta.stepNumber}
                </span>
                <span
                  className={`${styles.railLabel} ${isCurrent ? styles.railLabelCurrent : ""}`}
                >
                  {meta.short}
                </span>
              </li>
            );
          })}
        </ol>

        {isResumedSession &&
          currentStep !== "not_started" &&
          currentStep !== "completed" && (
            <div role="status" className={styles.resumedBanner}>
              <span>
                Welcome back, {child.firstName}! You picked up right at{" "}
                <strong>{currentStepMeta.title}</strong>.
              </span>
            </div>
          )}

        {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

        {/* STAGE 1: LESSON INTRODUCTION */}
        {currentStep === "not_started" && (
          <section
            aria-label="Lesson introduction"
            className={`${styles.panel} ${isMath ? styles.panelMath : styles.panelEnglish}`}
          >
            <div className={styles.heroGrid}>
              <div className={styles.stack}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span
                    className={
                      isMath ? styles.subjectBadgeMath : styles.subjectBadgeEnglish
                    }
                  >
                    {isMath ? (
                      <MathWorkshopIcon size={18} />
                    ) : (
                      <StoryTreehouseIcon size={18} />
                    )}
                    {isMath ? "Number Workshop" : "Story Treehouse"} ·{" "}
                    {lesson.gradeLevel.replace("_", " ").toUpperCase()}
                  </span>

                  <SpeakerButton
                    label="Read lesson goals aloud"
                    textToRead={`${lesson.title}. Today you will learn: ${lesson.objectives.join(". ")}`}
                  />
                </div>

                <h1 className="font-heading text-display text-ink leading-tight">
                  {lesson.title}
                </h1>

                <div className={styles.welcomeStrip}>
                  <Mascot
                    variant="dinosaur"
                    className={styles.character}
                    sizes="96px"
                    priority
                  />
                  <p className={styles.welcomeStripText}>
                    Hi {child.firstName}! Ready for today&apos;s adventure?
                  </p>
                </div>
              </div>

              <div className={styles.photoFrame}>
                <Image
                  src={
                    isMath
                      ? "/assets/children/math-learning.webp"
                      : "/assets/children/english-reading.webp"
                  }
                  alt={
                    isMath
                      ? "Smiling child exploring mathematics with colourful blocks"
                      : "Smiling child enjoying reading a storybook"
                  }
                  fill
                  sizes="(max-width: 720px) 100vw, 380px"
                  className={styles.photoImg}
                  priority
                />
              </div>
            </div>

            <div className={styles.objectivesBox}>
              <h2 className="font-heading text-h2 text-ink">
                What you will learn today
              </h2>
              <ul className={styles.objectivesList}>
                {lesson.objectives.map((obj, idx) => (
                  <li key={idx} className={styles.objectiveItem}>
                    <span className={styles.objectiveCheck} aria-hidden="true">
                      <CheckIcon size={16} />
                    </span>
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </div>

            <Button
              type="button"
              variant="primary"
              size="main"
              disabled={isTransitioning}
              onClick={() => onTransition("watching")}
              icon={<PlayIcon size={22} />}
              className={styles.primaryAction}
            >
              {isTransitioning ? "Starting Lesson…" : "Start & Watch Video"}
            </Button>
          </section>
        )}

        {/* STAGE 2: EDUCATIONAL VIDEO */}
        {currentStep === "watching" && (
          <div className={styles.stack}>
            <section aria-label="Lesson video" className={styles.panel}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h1 className="font-heading text-h1 text-ink">Watch the Lesson Video</h1>
                  <p className="font-body text-body text-ink-soft max-w-[60ch]">
                    Watch closely, then tap I Finished Watching to read the key idea.
                  </p>
                </div>
                <SpeakerButton
                  label="Read video step instruction aloud"
                  textToRead={`Watch the lesson video for ${lesson.title}, then tap I Finished Watching.`}
                />
              </div>

              <YouTubePlayer
                primaryVideoId={lesson.primaryYoutubeId}
                fallbackVideoId={lesson.fallbackYoutubeId}
                title={lesson.title}
                previewState={videoPreviewState}
              />
            </section>

            <Button
              type="button"
              variant="primary"
              size="main"
              disabled={isTransitioning}
              onClick={() => onTransition("explained")}
              icon={<ArrowRightIcon size={22} />}
              className={styles.primaryAction}
            >
              {isTransitioning ? "Opening Key Idea…" : "I Finished Watching"}
            </Button>
          </div>
        )}

        {/* STAGE 3: EXPLANATION & OWL TUTOR */}
        {currentStep === "explained" && (
          <div className={styles.stack}>
            <section aria-label="Lesson explanation" className={styles.panel}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h1 className="font-heading text-h1 text-ink">Lesson Key Idea</h1>
                  <p className="font-body text-body text-ink-soft">
                    Read along or tap the speaker to hear it.
                  </p>
                </div>
                <SpeakerButton
                  label="Read lesson explanation aloud"
                  textToRead={lesson.shortExplanation}
                />
              </div>

              <div className={styles.keyIdeaBox}>
                <p className={styles.lessonCopy}>{lesson.shortExplanation}</p>
              </div>

              <OwlTutor
                key={lesson.id}
                lessonId={lesson.id}
                lessonTitle={lesson.title}
                onAskOverride={onOwlAskOverride}
              />
            </section>

            <Button
              type="button"
              variant="primary"
              size="main"
              disabled={isTransitioning}
              onClick={() => onTransition("practising")}
              icon={<ArrowRightIcon size={22} />}
              className={styles.primaryAction}
            >
              {isTransitioning ? "Starting Practice…" : "Start Practice Questions"}
            </Button>
          </div>
        )}

        {/* STAGE 4: PRACTICE QUESTIONS */}
        {currentStep === "practising" && (
          <div className={styles.stack}>
            <div className={styles.stageIntroBar}>
              <div className="space-y-1">
                <h1 className="font-heading text-h2 text-ink">Practice Time</h1>
                <p className="font-body text-body text-ink-soft">
                  Try each question at your own pace. Mistakes help you learn!
                </p>
              </div>
              <SpeakerButton
                label="Read practice instructions aloud"
                textToRead="Practice time! Try each question at your own pace."
              />
            </div>

            {currentPracticeQ ? (
              <>
                <QuestionCard
                  key={currentPracticeQ.id}
                  question={currentPracticeQ}
                  questionNumber={currentQuestionIndex + 1}
                  totalQuestions={lesson.practiceQuestions.length}
                  stageLabel="Practice"
                  onAnswerSubmitted={(givenAnswer, submissionId) =>
                    onAnswerSubmitted(currentPracticeQ.id, givenAnswer, submissionId)
                  }
                />

                {currentQuestionIndex < lesson.practiceQuestions.length - 1 ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    disabled={!isCurrentPracticeAnswered}
                    onClick={onAdvanceQuestion}
                    icon={<ArrowRightIcon size={22} />}
                    className={styles.primaryAction}
                  >
                    {limitReachedAfterQuestion
                      ? "Finish Question"
                      : "Next Practice Question"}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    disabled={!isCurrentPracticeAnswered || isTransitioning}
                    onClick={() => onTransition("assignment")}
                    icon={<ArrowRightIcon size={22} />}
                    className={styles.primaryAction}
                  >
                    {limitReachedAfterQuestion
                      ? "Finish Question"
                      : isTransitioning
                        ? "Starting Assignment…"
                        : "Start Assignment"}
                  </Button>
                )}
              </>
            ) : (
              <Card variant="cream" className={styles.panel}>
                <p className="font-body text-lesson text-ink">
                  No practice questions yet for this lesson. Continue to the assignment!
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="main"
                  disabled={isTransitioning}
                  onClick={() => onTransition("assignment")}
                  icon={<ArrowRightIcon size={22} />}
                  className={styles.primaryAction}
                >
                  Continue to Assignment
                </Button>
              </Card>
            )}
          </div>
        )}

        {/* STAGE 5: ASSIGNMENT QUESTIONS */}
        {currentStep === "assignment" && (
          <div className={styles.stack}>
            <div className={styles.stageIntroBar}>
              <div className="space-y-1">
                <h1 className="font-heading text-h2 text-ink">Your Assignment</h1>
                <p className="font-body text-body text-ink-soft">
                  Show what you learned to earn stars for your sticker book!
                </p>
              </div>
              <SpeakerButton
                label="Read assignment instructions aloud"
                textToRead="Your assignment! Answer each question carefully to earn stars."
              />
            </div>

            {currentAssignmentQ ? (
              <>
                <QuestionCard
                  key={currentAssignmentQ.id}
                  question={currentAssignmentQ}
                  questionNumber={currentQuestionIndex + 1}
                  totalQuestions={lesson.assignmentQuestions.length}
                  stageLabel="Assignment"
                  onAnswerSubmitted={(givenAnswer, submissionId) =>
                    onAnswerSubmitted(currentAssignmentQ.id, givenAnswer, submissionId)
                  }
                />

                {currentQuestionIndex < lesson.assignmentQuestions.length - 1 ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    disabled={!isCurrentAssignmentAnswered}
                    onClick={onAdvanceQuestion}
                    icon={<ArrowRightIcon size={22} />}
                    className={styles.primaryAction}
                  >
                    {limitReachedAfterQuestion
                      ? "Finish Question"
                      : "Next Assignment Question"}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    disabled={!isCurrentAssignmentAnswered || isTransitioning}
                    onClick={() => onTransition("completed")}
                    icon={<CheckIcon size={22} />}
                    className={styles.primaryAction}
                  >
                    {isTransitioning ? "Saving Your Stars…" : "Finish Lesson"}
                  </Button>
                )}
              </>
            ) : (
              <Card variant="cream" className={styles.panel}>
                <p className="font-body text-lesson text-ink">
                  Great work! Tap below to complete this lesson.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="main"
                  disabled={isTransitioning}
                  onClick={() => onTransition("completed")}
                  icon={<CheckIcon size={22} />}
                  className={styles.primaryAction}
                >
                  Finish Lesson
                </Button>
              </Card>
            )}
          </div>
        )}

        {/* STAGE 6: VERIFIED COMPLETION & NEXT LESSON */}
        {currentStep === "completed" && (
          <section
            aria-label="Lesson complete"
            className={`${styles.panel} ${styles.panelComplete}`}
          >
            <div className={styles.celebrationTop}>
              <div className={styles.starBurst} aria-hidden="true">
                <StarIcon size={36} className="text-ink fill-sun" />
              </div>

              {rewardSummary ? (
                <div className="flex flex-col items-end gap-1">
                  <span className="font-body text-caption text-ink-soft">Total saved stars</span>
                  <StarCounter count={rewardSummary.stars} size="large" />
                </div>
              ) : (
                <span className="font-body text-caption text-ink-soft">Sticker Book updating</span>
              )}
            </div>

            <div className={styles.welcomeStrip}>
              <Mascot variant="dinosaur" className={styles.character} sizes="96px" />
              <div className="space-y-1">
                <h1 className="font-heading text-display text-ink leading-tight">
                  Well done, {child.firstName}!
                </h1>
                <p className="font-body text-lesson text-ink max-w-[54ch]">
                  You finished {lesson.title}! This lesson result is {lessonStars} out of 3
                  stars. Your Sticker Book keeps your best result for each lesson.
                </p>
              </div>
            </div>

            <div className={styles.statsGrid}>
              <div className={styles.statCard}>
                <span className="font-heading text-caption uppercase text-ink-soft">
                  Verified Assignment Score
                </span>
                <span className="font-heading text-h2 text-ink">
                  {assignmentScore} / {lesson.assignmentQuestions.length} Correct
                </span>
              </div>

              <div className={`${styles.statCard} ${styles.statCardSuccess}`}>
                <span className="font-heading text-caption uppercase text-ink">
                  Total Points &amp; Badges
                </span>
                <span className="font-heading text-h2 text-ink">
                  {rewardSummary
                    ? `${rewardSummary.points} pts · ${rewardSummary.badges.length} Sticker(s)`
                    : "Updating your sticker book…"}
                </span>
              </div>
            </div>

            {syncPending && (
              <div role="status" className={styles.syncBanner}>
                <p className="font-body text-body text-ink max-w-[60ch]">
                  Your lesson is safely finished and saved! Your stars and progress summary
                  need one quick refresh.
                </p>
                {onRetryRewardsSync && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isRetryingSync}
                    onClick={onRetryRewardsSync}
                    icon={<RefreshIcon size={20} />}
                  >
                    {isRetryingSync ? "Refreshing Rewards…" : "Retry Rewards Sync"}
                  </Button>
                )}
              </div>
            )}

            {limitReachedAfterQuestion ? (
              <div className={styles.nextLessonCard}>
                <div className="space-y-1">
                  <h2 className="font-heading text-h2 text-ink">Great work today!</h2>
                  <p className="font-body text-body text-ink-soft">Your learning time for today is finished. You can enjoy your Sticker Book or take a break.</p>
                </div>
              </div>
            ) : nextRecommendedLesson ? (
              <div className={styles.nextLessonCard}>
                <div className="space-y-1">
                  <span className="font-heading text-caption uppercase text-deep-purple">
                    Up Next
                  </span>
                  <h2 className="font-heading text-h2 text-ink">
                    {nextRecommendedLesson.title}
                  </h2>
                </div>
                <Link href={nextRecommendedLesson.href}>
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    icon={<ArrowRightIcon size={22} />}
                  >
                    Start Next Lesson
                  </Button>
                </Link>
              </div>
            ) : (
              <div className={styles.nextLessonCard}>
                <div className="space-y-1">
                  <span className="font-heading text-caption uppercase text-deep-purple">
                    Room Complete
                  </span>
                  <h2 className="font-heading text-h2 text-ink">
                    You finished every lesson in this room!
                  </h2>
                </div>
              </div>
            )}

            <div className={styles.completeActions}>
              <Link href={stickersHref}>
                <Button
                  type="button"
                  variant="primary"
                  size="main"
                  icon={<StarIcon size={22} />}
                  className={styles.primaryAction}
                >
                  Open Sticker Book
                </Button>
              </Link>
              <Link href={resolvedBackToLessons}>
                <Button
                  type="button"
                  variant="secondary"
                  size="main"
                  icon={<ArrowLeftIcon size={22} />}
                  className="w-full min-h-[60px]"
                >
                  Back to Lessons
                </Button>
              </Link>
            </div>
          </section>
        )}
      </main>

      <footer className={styles.footer}>
        <p className="font-body text-caption text-ink-soft">
          Kidzilla Guided Lesson · Step {currentStepMeta.stepNumber} of 6
        </p>
      </footer>
    </div>
  );
}
