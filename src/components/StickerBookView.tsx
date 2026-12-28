"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { BookOpen, CalendarDays, Compass, Medal, Sparkles, Trophy } from "lucide-react";
import Mascot from "@/components/Mascot";
import ChildNavBar from "@/components/ChildNavBar";
import ParentGateModal from "@/components/ParentGateModal";
import { EmptyState, SpeakerButton } from "@/components/design";
import { CheckIcon, LockIcon, StarIcon } from "@/components/icons";
import { BADGE_CATALOG, formatStreakDisplay, type RewardSummary } from "@/modules/rewards";
import type { BadgeCode, GradeLevel } from "@/types/database.types";
import styles from "@/app/child/stickers/stickers.module.css";

const stickerDetails = {
  first_lesson: { Icon: Compass, goal: "Finish your first lesson.", tone: "gold" },
  three_day_streak: { Icon: CalendarDays, goal: "Learn on three consecutive days.", tone: "green" },
  first_perfect_assignment: { Icon: Sparkles, goal: "Answer every assignment question correctly in one lesson.", tone: "purple" },
  five_lessons_completed: { Icon: Trophy, goal: "Complete five different lessons.", tone: "teal" },
} satisfies Record<BadgeCode, { Icon: typeof Compass; goal: string; tone: string }>;

export interface StickerBookChild {
  id: string;
  firstName: string;
  gradeLevel: GradeLevel;
}

export interface StickerBookViewProps {
  child: StickerBookChild | null;
  rewards: RewardSummary | null;
  isLoading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  routes: { home: string; subjects: string; achievements: string };
  onParentExitSuccess: () => void;
  previewBannerSlot?: ReactNode;
  isPreview?: boolean;
}

export default function StickerBookView({
  child,
  rewards,
  isLoading = false,
  errorMessage = null,
  onRetry,
  routes,
  onParentExitSuccess,
  previewBannerSlot,
  isPreview = false,
}: StickerBookViewProps) {
  const [gateOpen, setGateOpen] = useState(false);
  const density = child?.gradeLevel === "grade_1" ? "early" : "standard";

  // Never show cached rewards from a different learner or invent zero totals on a failed load.
  const summary = child && rewards?.childId === child.id ? rewards : null;
  const earned = new Set(summary?.badges.map((badge) => badge.code) ?? []);
  const earnedCount = BADGE_CATALOG.filter((badge) => earned.has(badge.code)).length;

  return (
    <div className={styles.shell} data-density={density}>
      <main className={styles.content}>
        {previewBannerSlot}
        {isLoading ? (
          <section className={styles.stateCard} role="status" aria-live="polite">
            <Mascot variant="dinosaur" className={styles.stateMascot} sizes="100px" />
            <h1>Opening your Sticker Book...</h1>
            <p>Getting your stars and stickers ready.</p>
          </section>
        ) : errorMessage || !child || !summary ? (
          <section className={styles.stateCard} aria-label="Sticker book unavailable">
            <EmptyState
              icon={<BookOpen aria-hidden="true" size={30} />}
              title="We could not open your Sticker Book"
              description={errorMessage ?? "Ask a grown-up to choose your learning profile."}
              actionLabel={onRetry ? "Try Again" : undefined}
              onAction={onRetry}
            />
            <Link className={styles.secondaryLink} href={routes.home}>Back to Learning Home</Link>
          </section>
        ) : (
          <>
            <ChildNavBar
              activeTab="achievements"
              homeHref={routes.home}
              subjectsHref={routes.subjects}
              achievementsHref={routes.achievements}
              starsCount={summary.stars}
              badgesCount={earnedCount}
              onOpenParentGate={() => setGateOpen(true)}
            />

            <section className={styles.hero} aria-labelledby="sticker-book-heading">
              <div className={styles.heroCopy}>
                <div className={styles.eyebrow}><Medal size={22} aria-hidden="true" /> My Achievements</div>
                <h1 id="sticker-book-heading">{child.firstName}&apos;s Sticker Book</h1>
                <p>Look how much you&apos;ve learned! Every star and sticker tells a little part of your learning adventure.</p>
                <div className={styles.heroActions}>
                  <SpeakerButton
                    label="Read sticker book summary aloud"
                    textToRead={`You have ${summary.stars} stars and ${earnedCount} stickers! Every bit of learning counts.`}
                  />
                  <span>Every bit of learning counts.</span>
                </div>
              </div>
              <Mascot variant="dinosaur" className={styles.heroMascot} sizes="(min-width: 768px) 160px, 100px" />
            </section>

            <section className={styles.metrics} aria-label="My learning achievements">
              <div className={styles.metric}>
                <span className={styles.metricIcon} data-tone="gold"><StarIcon aria-hidden="true" size={30} /></span>
                <div><p>Total Stars</p><strong>{summary.stars}</strong></div>
              </div>
              <div className={styles.metric}>
                <span className={styles.metricIcon} data-tone="purple"><Medal aria-hidden="true" size={30} /></span>
                <div><p>Points Earned</p><strong>{summary.points}</strong></div>
              </div>
              <div className={styles.metric}>
                <span className={styles.metricIcon} data-tone="green"><CalendarDays aria-hidden="true" size={30} /></span>
                <div><p>Daily Rhythm</p><strong>{formatStreakDisplay(summary.currentStreakDays)}</strong></div>
              </div>
              <div className={styles.metric}>
                <span className={styles.metricIcon} data-tone="teal"><Trophy aria-hidden="true" size={30} /></span>
                <div><p>Stickers</p><strong>{earnedCount} of {BADGE_CATALOG.length}</strong></div>
              </div>
            </section>

            <section className={styles.collection} aria-labelledby="sticker-collection-heading">
              <div className={styles.sectionHeading}>
                <div>
                  <h2 id="sticker-collection-heading">My Sticker Collection</h2>
                  <p>{earnedCount === 0 ? "Your adventure is just beginning." : "Celebrate the stickers you've collected."}</p>
                </div>
                <div className={styles.collectionProgress}>
                  <span id="sticker-progress-label">{earnedCount} of {BADGE_CATALOG.length} collected</span>
                  <progress aria-labelledby="sticker-progress-label" value={earnedCount} max={BADGE_CATALOG.length} />
                </div>
              </div>
              <ul className={styles.stickerGrid}>
                {BADGE_CATALOG.map((badge) => {
                  const isEarned = earned.has(badge.code);
                  const { Icon, goal, tone } = stickerDetails[badge.code];
                  return (
                    <li className={styles.sticker} key={badge.code} data-earned={isEarned}>
                      <div className={styles.stickerTop}>
                        <span className={styles.stickerArt} data-tone={isEarned ? tone : "locked"}>
                          {isEarned ? <Icon aria-hidden="true" size={38} strokeWidth={2.3} /> : <LockIcon aria-hidden="true" size={32} />}
                        </span>
                        <span className={styles.status} data-earned={isEarned}>
                          {isEarned ? <CheckIcon aria-hidden="true" size={18} /> : <LockIcon aria-hidden="true" size={18} />}
                          {isEarned ? "Earned" : "To Discover"}
                        </span>
                      </div>
                      <h3>{badge.title}</h3>
                      <p>{isEarned ? badge.description : goal}</p>
                      {isEarned && <span className={styles.bonus}>+{badge.bonusPoints} bonus points</span>}
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className={styles.nextCard}>
              <div>
                <h2>Learn at your own pace</h2>
                <p>Your stickers stay with you. Take breaks and come back whenever a grown-up says it is time to learn.</p>
              </div>
              <Link href={routes.home} className={styles.primaryLink}>Back to Learning Home</Link>
            </section>

            <ParentGateModal
              isOpen={gateOpen}
              previewOnly={isPreview}
              onSuccess={() => {
                setGateOpen(false);
                onParentExitSuccess();
              }}
              onCancel={() => setGateOpen(false)}
              title="Exit to Parent Mode"
            />
          </>
        )}
      </main>
      <footer className={styles.footer}>
        Kidzilla Sticker Book{isPreview ? " · Development Preview" : ""}
      </footer>
    </div>
  );
}
