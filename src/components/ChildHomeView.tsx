"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Mascot from "@/components/Mascot";
import ChildNavBar from "@/components/ChildNavBar";
import ParentGateModal from "@/components/ParentGateModal";
import DailyLimitScreen from "@/components/DailyLimitScreen";
import {
  AVATAR_PALETTE_OPTIONS,
  Button,
  Card,
  EmptyState,
  ProgressTrail,
  SpeakerButton,
  StatusBadge,
  SubjectTile,
  type TrailNode,
} from "@/components/design";
import {
  CurvedArrowIcon,
  LockIcon,
  PlayIcon,
  StarIcon,
} from "@/components/icons";
import {
  computeLessonProgression,
  formatGradeLevelLabel,
  getSubjectDisplayMeta,
  selectContinueLearningTarget,
  type GradeLevel,
  type TopicGroup,
} from "@/modules/curriculum";
import styles from "@/app/child/home/home.module.css";

export interface ChildHomeSubjectInput {
  subjectCode: string;
  workingLevel: GradeLevel;
  topics: TopicGroup[];
  completedLessonIds: ReadonlySet<string>;
  href: string;
}

export interface ChildHomeViewProps {
  child: {
    firstName: string;
    avatar: string;
    gradeLevel: GradeLevel;
    dailyTimeLimitMinutes: number;
  } | null;
  subjects: ChildHomeSubjectInput[];
  starsCount: number;
  pointsCount?: number;
  badgesCount: number;
  streakDays?: number;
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
  onParentExitSuccess: () => void;
  isPreview?: boolean;
  previewBannerSlot?: React.ReactNode;
}

export default function ChildHomeView({
  child,
  subjects,
  starsCount,
  pointsCount = 0,
  badgesCount,
  streakDays = 0,
  dailyLimitReached,
  isLoading = false,
  errorMessage = null,
  onRetry,
  routes,
  onParentExitSuccess,
  isPreview = false,
  previewBannerSlot,
}: ChildHomeViewProps) {
  const router = useRouter();
  const [isGateOpen, setIsGateOpen] = useState(false);

  const density = child?.gradeLevel === "grade_1" ? "early" : "standard";

  const handleGateSuccess = () => {
    setIsGateOpen(false);
    onParentExitSuccess();
  };

  if (isLoading) {
    return (
      <div className={styles.shell} data-density={density}>
        <main className={styles.content}>
          {previewBannerSlot}
          <Card variant="paper" className="flex flex-col items-center justify-center gap-4 py-12 text-center">
            <Mascot variant="dinosaur" className={styles.mascot} sizes="140px" />
            <h1 className="font-heading text-h1 text-deep-purple text-center">
              Opening your treehouse...
            </h1>
            <p className="font-body text-body text-ink-soft text-center max-w-[44ch]">
              Getting your learning rooms and stars ready.
            </p>
          </Card>
        </main>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className={styles.shell} data-density={density}>
        <main className={styles.content}>
          {previewBannerSlot}
          <EmptyState
            icon={<CurvedArrowIcon size={30} />}
            title="We could not open your treehouse"
            description={errorMessage}
            actionLabel={onRetry ? "Try Again" : undefined}
            onAction={onRetry}
          />
        </main>
      </div>
    );
  }

  if (!child) {
    return (
      <div className={styles.shell} data-density={density}>
        <main className={styles.content}>
          {previewBannerSlot}
          <EmptyState
            icon={<LockIcon size={30} />}
            title="No active learner selected"
            description="Ask a grown-up to choose a learner profile from the Family Hub."
          />
        </main>
      </div>
    );
  }

  if (dailyLimitReached && isPreview) {
    return (
      <div className={styles.shell} data-density={density}>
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

  const avatarOption =
    AVATAR_PALETTE_OPTIONS.find((item) => item.id === child.avatar) ??
    AVATAR_PALETTE_OPTIONS[0];

  const subjectSummaries = subjects.map((subject) => {
    const meta = getSubjectDisplayMeta(subject.subjectCode);
    const lessons = subject.topics.flatMap((topic) => topic.lessons);
    const progression = computeLessonProgression(lessons, subject.completedLessonIds);
    const completedCount = progression.filter((item) => item.state === "completed").length;

    return {
      ...subject,
      meta,
      lessons,
      progression,
      completedCount,
      totalCount: lessons.length,
    };
  });

  const totalCompleted = subjectSummaries.reduce((sum, item) => sum + item.completedCount, 0);
  const totalLessons = subjectSummaries.reduce((sum, item) => sum + item.totalCount, 0);

  const continueTarget = selectContinueLearningTarget(
    subjectSummaries.map((item) => ({
      subjectCode: item.subjectCode,
      workingLevel: item.workingLevel,
      lessons: item.lessons,
      completedLessonIds: item.completedLessonIds,
    }))
  );

  // Pick the active subject for the compact Learning Journey preview
  const journeySubject =
    (continueTarget
      ? subjectSummaries.find((item) => item.meta.code === continueTarget.subjectCode)
      : undefined) ?? subjectSummaries.find((item) => item.totalCount > 0);

  const journeyNodes: TrailNode[] = journeySubject
    ? journeySubject.progression.slice(0, 4).map((item) => ({
        id: item.lesson.id,
        label: item.lesson.title.replace(" (Sample)", ""),
        state:
          item.state === "completed"
            ? "done"
            : item.state === "available"
              ? "current"
              : "locked",
      }))
    : [];

  const greetingLine =
    totalCompleted === 0
      ? "Ready for your very first adventure today?"
      : totalLessons > 0 && totalCompleted >= totalLessons
        ? "You completed every lesson ready right now!"
        : "Welcome back! Your next step is waiting for you.";

  return (
    <div data-density={density} className={styles.shell}>
      <main className={styles.content}>
        {previewBannerSlot}

        <ChildNavBar
          activeTab="home"
          homeHref={routes.home}
          subjectsHref={routes.subjects}
          achievementsHref={routes.achievements}
          starsCount={starsCount}
          badgesCount={badgesCount}
          onOpenParentGate={() => setIsGateOpen(true)}
        />

        {/* Personalised Welcome Card */}
        <section aria-label="Welcome" className={styles.welcomeCard}>
          <div className={styles.welcomeCopy}>
            <div className={styles.identityRow}>
              <div className={styles.avatar} aria-hidden="true">
                {avatarOption.svg(true)}
              </div>
              <div className="min-w-0">
                <span className="font-body text-caption text-ink-soft block">
                  Welcome to your treehouse
                </span>
                <h1 className="font-heading text-h1 text-deep-purple leading-tight">
                  Hi, {child.firstName}!
                </h1>
              </div>
            </div>

            <p className="font-body text-lesson text-ink max-w-[52ch]">{greetingLine}</p>

            <div className={styles.welcomeActions}>
              <StatusBadge tone="warning">
                <StarIcon size={16} className="fill-gold text-ink" />
                <span>
                  {badgesCount} {badgesCount === 1 ? "Sticker" : "Stickers"}
                </span>
              </StatusBadge>
              {streakDays > 0 && (
                <StatusBadge tone="success">
                  <span>
                    {streakDays}-day streak
                  </span>
                </StatusBadge>
              )}
              {pointsCount > 0 && (
                <StatusBadge tone="lavender">
                  <span>{pointsCount} points</span>
                </StatusBadge>
              )}
              <SpeakerButton
                label="Read welcome message aloud"
                textToRead={`Hi ${child.firstName}! ${greetingLine} You have ${starsCount} stars and ${badgesCount} stickers.`}
              />
            </div>
          </div>

          <div className={styles.heroArt} aria-hidden="true">
            <Mascot variant="dinosaur" className={styles.mascot} sizes="160px" />
          </div>
        </section>

        {/* Daily Learning Limit Notice (production inline banner when reached) */}
        {dailyLimitReached && (
          <Card variant="gold-tint" className="space-y-3">
            <h2 className="font-heading text-h2 text-ink">
              Great work today, see you tomorrow!
            </h2>
            <p className="font-body text-body text-ink max-w-[60ch]">
              You reached your {child.dailyTimeLimitMinutes}-minute daily learning limit.
              Visit My Achievements to admire your stickers, or ask a grown-up to adjust your time.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href={routes.achievements}>
                <Button type="button" variant="primary" icon={<StarIcon size={20} />}>
                  Open My Achievements
                </Button>
              </Link>
              <Button
                type="button"
                variant="secondary"
                icon={<LockIcon size={20} />}
                onClick={() => setIsGateOpen(true)}
              >
                Ask a Grown-Up
              </Button>
            </div>
          </Card>
        )}

        {/* Prominent Continue Learning Card */}
        <section aria-label="Continue learning">
          {totalLessons === 0 ? (
            <EmptyState
              icon={<StarIcon size={30} className="fill-gold text-ink" />}
              title="No lessons ready yet"
              description="Lessons for your learning level will appear here once they are published. Ask a grown-up if you want to check back later."
            />
          ) : continueTarget ? (
            <div className={styles.continueCard}>
              <div className={styles.continueHeader}>
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone="purple">Next Up</StatusBadge>
                    <StatusBadge
                      tone={
                        continueTarget.subjectCode === "mathematics"
                          ? "coral"
                          : continueTarget.subjectCode === "english"
                            ? "teal"
                            : "lavender"
                      }
                    >
                      {continueTarget.roomName}
                    </StatusBadge>
                    <StatusBadge tone="warning">
                      {formatGradeLevelLabel(continueTarget.workingLevel)}
                    </StatusBadge>
                    <StatusBadge tone="neutral">
                      {continueTarget.lesson.durationMinutes} min
                    </StatusBadge>
                  </div>
                  <h2 className="font-heading text-h1 text-deep-purple leading-tight">
                    Continue Learning: {continueTarget.lesson.title}
                  </h2>
                </div>

                <SpeakerButton
                  label={`Read ${continueTarget.lesson.title} aloud`}
                  textToRead={`Next up in ${continueTarget.roomName}: ${continueTarget.lesson.title}. ${continueTarget.lesson.shortExplanation}`}
                />
              </div>

              <p className="font-body text-lesson text-ink max-w-[60ch]">
                {continueTarget.lesson.shortExplanation}
              </p>

              <div className={styles.continueFooter}>
                <span className="font-body text-body text-ink-soft">
                  {continueTarget.completedInSubject} of {continueTarget.totalInSubject} lessons
                  completed in {continueTarget.subjectTitle}
                </span>

                {dailyLimitReached ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="main"
                    disabled
                    icon={<LockIcon size={20} />}
                  >
                    Come Back Tomorrow
                  </Button>
                ) : (
                  <Link href={routes.lessonHref(continueTarget.lesson.id)}>
                    <Button
                      type="button"
                      variant="primary"
                      size="main"
                      icon={<PlayIcon size={20} />}
                    >
                      Start Next Lesson
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className={styles.continueCard}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-2">
                  <StatusBadge tone="success">All Caught Up</StatusBadge>
                  <h2 className="font-heading text-h1 text-deep-purple leading-tight">
                    Amazing job, {child.firstName}!
                  </h2>
                  <p className="font-body text-lesson text-ink max-w-[56ch]">
                    You finished all {totalCompleted} lessons available right now. Pick any room
                    below to replay a favourite lesson or visit My Achievements.
                  </p>
                </div>
                <Link href={routes.achievements}>
                  <Button type="button" variant="primary" size="main" icon={<StarIcon size={20} />}>
                    See My Stickers
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* Subject Selection Section (Data-Driven & Extensible) */}
        <section id="subjects" aria-label="Subjects" className={styles.subjectsSection}>
          <div className="space-y-1">
            <h2 className="font-heading text-h1 text-deep-purple">Choose your learning room</h2>
            <p className="font-body text-body text-ink-soft">
              Each room matches your working level so every lesson feels just right.
            </p>
          </div>

          <div className={styles.subjectsGrid}>
            {subjectSummaries.map((item) => (
              <SubjectTile
                key={item.meta.code}
                subject={item.meta.code}
                title={item.meta.title}
                roomName={item.meta.roomName}
                tagline={item.meta.tagline}
                levelLabel={formatGradeLevelLabel(item.workingLevel)}
                completedNodesCount={item.completedCount}
                totalNodesCount={item.totalCount}
                onClick={() => router.push(item.href)}
              />
            ))}
          </div>
        </section>

        {/* Learning Journey Preview */}
        <section aria-label="Learning journey" className={styles.journeyCard}>
          <div className={styles.journeyGrid}>
            <div className={styles.journeySummary}>
              <h2 className="font-heading text-h1 text-deep-purple">Your Learning Journey</h2>
              <p className="font-body text-lesson text-ink max-w-[46ch]">
                {totalLessons > 0
                  ? `${totalCompleted} of ${totalLessons} lessons completed across your learning rooms. Complete the next step to unlock what comes after!`
                  : "Once lessons are added, you will see each step along your learning path right here."}
              </p>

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

              <Link href={routes.achievements} className={styles.rewardLink}>
                <StarIcon size={22} className="fill-gold text-paper" />
                <span>Open My Achievements</span>
              </Link>
            </div>

            {journeySubject && journeyNodes.length > 0 ? (
              <Card variant="paper" className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-heading text-h2 text-deep-purple">
                    {journeySubject.meta.roomName}
                  </span>
                  <StatusBadge tone="lavender">
                    {formatGradeLevelLabel(journeySubject.workingLevel)}
                  </StatusBadge>
                </div>
                <ProgressTrail
                  nodes={journeyNodes}
                  onNodeClick={(node) => {
                    if (node.state !== "locked" && !dailyLimitReached) {
                      router.push(routes.lessonHref(node.id));
                    }
                  }}
                />
              </Card>
            ) : (
              <Card variant="paper" className="py-8 text-center">
                <p className="font-body text-body text-ink-soft text-center">
                  Your stepping stones will light up as soon as you start a lesson.
                </p>
              </Card>
            )}
          </div>
        </section>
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
          Kidzilla Child Mode{isPreview ? " · Development Preview (Synthetic Data)" : " · Ask a grown-up to tap Parents to switch profiles"}
        </p>
      </footer>
    </div>
  );
}
