"use client";

import React, { useState } from "react";
import Link from "next/link";
import Mascot from "@/components/Mascot";
import ChildNavBar from "@/components/ChildNavBar";
import ParentGateModal from "@/components/ParentGateModal";
import DailyLimitScreen from "@/components/DailyLimitScreen";
import {
  Button,
  Card,
  EmptyState,
  ProgressTrail,
  SpeakerButton,
  StatusBadge,
  type TrailNode,
} from "@/components/design";
import {
  ArrowLeftIcon,
  CheckIcon,
  CurvedArrowIcon,
  LockIcon,
  MathWorkshopIcon,
  PlayIcon,
  StarIcon,
  StoryTreehouseIcon,
} from "@/components/icons";
import {
  computeLessonProgression,
  formatGradeLevelLabel,
  getSubjectDisplayMeta,
  type GradeLevel,
  type LessonProgressState,
  type TopicGroup,
} from "@/modules/curriculum";
import styles from "@/app/child/subject/[subjectCode]/subject.module.css";

export interface ChildSubjectViewProps {
  child: {
    firstName: string;
    avatar: string;
    gradeLevel: GradeLevel;
    dailyTimeLimitMinutes: number;
  } | null;
  subjectCode: string;
  workingLevel: GradeLevel;
  topicGroups: TopicGroup[];
  completedLessonIds: ReadonlySet<string>;
  starsCount: number;
  badgesCount?: number;
  dailyLimitReached: boolean;
  isLoading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  routes: {
    home: string;
    subjects: string;
    achievements: string;
    lessonHref: (lessonId: string) => string;
  };
  onNavigateLesson: (lessonId: string) => void;
  onParentExitSuccess: () => void;
  isPreview?: boolean;
  previewBannerSlot?: React.ReactNode;
}

export default function ChildSubjectView({
  child,
  subjectCode,
  workingLevel,
  topicGroups,
  completedLessonIds,
  starsCount,
  badgesCount,
  dailyLimitReached,
  isLoading = false,
  errorMessage = null,
  onRetry,
  routes,
  onNavigateLesson,
  onParentExitSuccess,
  isPreview = false,
  previewBannerSlot,
}: ChildSubjectViewProps) {
  const [isGateOpen, setIsGateOpen] = useState(false);

  const meta = getSubjectDisplayMeta(subjectCode);
  const density = child?.gradeLevel === "grade_1" ? "early" : "standard";
  const levelLabel = formatGradeLevelLabel(workingLevel);

  const handleGateSuccess = () => {
    setIsGateOpen(false);
    onParentExitSuccess();
  };

  if (isLoading) {
    return (
      <div
        className={styles.shell}
        data-density={density}
        data-subject={meta.code}
        data-theme={meta.theme}
      >
        <main className={styles.content}>
          {previewBannerSlot}
          <Card variant="paper" className="flex flex-col items-center justify-center gap-4 py-12 text-center">
            <Mascot variant={meta.mascot} className={styles.roomMascot} sizes="110px" />
            <h1 className="font-heading text-h1 text-deep-purple text-center">
              Opening {meta.roomName}...
            </h1>
            <p className="font-body text-body text-ink-soft text-center max-w-[44ch]">
              Loading your lessons and learning trail.
            </p>
          </Card>
        </main>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div
        className={styles.shell}
        data-density={density}
        data-subject={meta.code}
        data-theme={meta.theme}
      >
        <main className={styles.content}>
          {previewBannerSlot}
          <EmptyState
            icon={<CurvedArrowIcon size={30} />}
            title="We could not load this learning room"
            description={errorMessage}
            actionLabel={onRetry ? "Try Again" : "Back to Home"}
            onAction={onRetry}
            actionHref={onRetry ? undefined : routes.home}
          />
        </main>
      </div>
    );
  }

  if (!child) return null;

  if (dailyLimitReached) {
    return (
      <div
        className={styles.shell}
        data-density={density}
        data-subject={meta.code}
        data-theme={meta.theme}
      >
        <main className={styles.content}>
          {previewBannerSlot}
          <DailyLimitScreen
            childName={child.firstName}
            isPreview={isPreview}
            dailyLimitMinutes={child.dailyTimeLimitMinutes}
            starsCount={starsCount}
          />
        </main>
      </div>
    );
  }

  const allLessons = topicGroups.flatMap((group) => group.lessons);
  const progressedLessons = computeLessonProgression(allLessons, completedLessonIds);
  const stateByLessonId = new Map<string, { state: LessonProgressState; sequenceNumber: number }>(
    progressedLessons.map((item) => [
      item.lesson.id,
      { state: item.state, sequenceNumber: item.sequenceNumber },
    ])
  );

  const completedCount = progressedLessons.filter((item) => item.state === "completed").length;
  const totalCount = allLessons.length;
  const completionPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const trailNodes: TrailNode[] = progressedLessons.map((item) => ({
    id: item.lesson.id,
    label: item.lesson.title.replace(" (Sample)", ""),
    state:
      item.state === "completed"
        ? "done"
        : item.state === "available"
          ? "current"
          : "locked",
  }));

  return (
    <div
      data-density={density}
      data-subject={meta.code}
      data-theme={meta.theme}
      className={styles.shell}
    >
      <main className={styles.content}>
        {previewBannerSlot}

        <ChildNavBar
          activeTab="subjects"
          homeHref={routes.home}
          subjectsHref={routes.subjects}
          achievementsHref={routes.achievements}
          starsCount={starsCount}
          badgesCount={badgesCount}
          onOpenParentGate={() => setIsGateOpen(true)}
        />

        {/* Room Top Bar */}
        <div className={styles.topBar}>
          <Link href={routes.home}>
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={20} />}>
              Back to Home
            </Button>
          </Link>

          <StatusBadge tone="warning">Working Level: {levelLabel}</StatusBadge>
        </div>

        {/* Subject Hero Banner */}
        <section aria-label={`${meta.title} room`} className={styles.banner}>
          <div className={styles.bannerInfo}>
            <div className={styles.bannerIcon} aria-hidden="true">
              {meta.code === "mathematics" ? (
                <MathWorkshopIcon size={32} className="text-deep-purple" />
              ) : meta.code === "english" ? (
                <StoryTreehouseIcon size={32} className="text-deep-purple" />
              ) : (
                <StarIcon size={30} className="text-deep-purple fill-gold" />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <span className="font-heading text-caption text-deep-purple block">
                {meta.roomName}
              </span>
              <h1 className="font-heading text-h1 text-deep-purple leading-tight">
                {meta.title}
              </h1>
              <p className="font-body text-body text-ink">
                {totalCount > 0
                  ? `${completedCount} of ${totalCount} lessons completed`
                  : meta.tagline}
              </p>
            </div>
          </div>

          <div className={styles.bannerMedia}>
            <SpeakerButton
              label={`Read ${meta.title} room instructions aloud`}
              textToRead={`Welcome to ${meta.roomName} for ${meta.title}, ${levelLabel}! Start your next unlocked lesson below.`}
            />
            <Mascot variant={meta.mascot} className={styles.roomMascot} sizes="108px" />
          </div>
        </section>

        {topicGroups.length === 0 ? (
          <EmptyState
            icon={<StarIcon size={30} className="fill-gold text-ink" />}
            title="No lessons ready yet"
            description={`Lessons for ${meta.title} at ${levelLabel} will appear here once they are published.`}
            actionLabel="Back to Home"
            actionHref={routes.home}
          />
        ) : (
          <>
            {/* Visual Learning Trail */}
            <section aria-label="Learning trail" className={styles.trailCard}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="font-heading text-h2 text-deep-purple">Your Learning Trail</h2>
                  <p className="font-body text-body text-ink-soft">
                    {completedCount} of {totalCount} lessons completed ({completionPct}%)
                  </p>
                </div>

                <div className={styles.legend} aria-label="Lesson state legend">
                  <span className={styles.legendItem}>
                    <span className={styles.legendDotDone} aria-hidden="true" />
                    Completed
                  </span>
                  <span className={styles.legendItem}>
                    <span className={styles.legendDotAvailable} aria-hidden="true" />
                    Next up
                  </span>
                  <span className={styles.legendItem}>
                    <span className={styles.legendDotLocked} aria-hidden="true" />
                    Locked
                  </span>
                </div>
              </div>

              <div
                className={styles.progressTrack}
                role="progressbar"
                aria-label={`${meta.title} completion progress`}
                aria-valuemin={0}
                aria-valuemax={totalCount}
                aria-valuenow={completedCount}
              >
                <div className={styles.progressFill} style={{ width: `${completionPct}%` }} />
              </div>

              <ProgressTrail
                nodes={trailNodes}
                onNodeClick={(node) => {
                  if (node.state !== "locked") {
                    onNavigateLesson(node.id);
                  }
                }}
              />
            </section>

            {/* Topics and Lessons List */}
            <section aria-label="Topics and lessons" className={styles.topics}>
              {topicGroups.map((group) => (
                <div key={group.id} className={styles.topic}>
                  <div className="space-y-1">
                    {group.strandTitle && (
                      <span className="font-heading text-caption text-ink-soft block">
                        {group.strandTitle}
                      </span>
                    )}
                    <h2 className="font-heading text-h1 text-deep-purple">{group.title}</h2>
                    {group.description && (
                      <p className="font-body text-body text-ink-soft max-w-[60ch]">
                        {group.description}
                      </p>
                    )}
                  </div>

                  <div className={styles.lessons}>
                    {group.lessons.map((lesson) => {
                      const info = stateByLessonId.get(lesson.id) ?? {
                        state: "locked" as LessonProgressState,
                        sequenceNumber: lesson.orderIndex,
                      };
                      const isDone = info.state === "completed";
                      const isAvailable = info.state === "available";
                      const isLocked = info.state === "locked";

                      const cardStateClass = isDone
                        ? styles.lessonCompleted
                        : isAvailable
                          ? styles.lessonAvailable
                          : styles.lessonLocked;

                      return (
                        <article
                          key={lesson.id}
                          className={`${styles.lessonCard} ${cardStateClass}`}
                          aria-label={`Lesson ${info.sequenceNumber}: ${lesson.title} (${
                            isDone ? "Completed" : isAvailable ? "Next up" : "Locked"
                          })`}
                        >
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <StatusBadge tone="neutral">
                                  Lesson {info.sequenceNumber}
                                </StatusBadge>
                                <StatusBadge tone="warning">
                                  {lesson.durationMinutes} min
                                </StatusBadge>
                                {isDone && (
                                  <StatusBadge tone="success">
                                    <CheckIcon size={14} />
                                    Completed
                                  </StatusBadge>
                                )}
                                {isAvailable && (
                                  <StatusBadge tone="purple">
                                    <StarIcon size={14} className="fill-gold text-paper" />
                                    Next Up
                                  </StatusBadge>
                                )}
                                {isLocked && (
                                  <StatusBadge tone="neutral">
                                    <LockIcon size={14} />
                                    Locked
                                  </StatusBadge>
                                )}
                              </div>

                              <SpeakerButton
                                label={`Read ${lesson.title} summary aloud`}
                                textToRead={`${lesson.title}. ${lesson.shortExplanation}`}
                              />
                            </div>

                            <h3 className="font-heading text-h2 text-deep-purple leading-snug">
                              {lesson.title}
                            </h3>

                            <p className="font-body text-body text-ink max-w-[60ch]">
                              {lesson.shortExplanation}
                            </p>
                          </div>

                          <div className="space-y-2">
                            {isLocked ? (
                              <>
                                <p className={styles.lockedHint}>
                                  <LockIcon size={16} />
                                  <span>Complete the lesson before this one to unlock</span>
                                </p>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="main"
                                  disabled
                                  aria-disabled="true"
                                  icon={<LockIcon size={20} />}
                                  className={styles.lessonAction}
                                >
                                  Locked
                                </Button>
                              </>
                            ) : (
                              <Link href={routes.lessonHref(lesson.id)} className="block">
                                <Button
                                  type="button"
                                  variant={isAvailable ? "primary" : "secondary"}
                                  size="main"
                                  icon={<PlayIcon size={20} />}
                                  className={styles.lessonAction}
                                >
                                  {isDone ? "Play Lesson Again" : "Start Lesson"}
                                </Button>
                              </Link>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
      </main>

      <ParentGateModal
        isOpen={isGateOpen}
        previewOnly={isPreview}
        onSuccess={handleGateSuccess}
        onCancel={() => setIsGateOpen(false)}
        title="Exit to Parent Mode"
      />

      <footer className="pt-2 pb-2 text-center">
        <p className="font-body text-caption text-ink-soft">
          Kidzilla Guided Learning{isPreview ? " · Development Preview (Synthetic Data)" : " · Hand-Curated Lessons"}
        </p>
      </footer>
    </div>
  );
}
