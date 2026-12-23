"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Mascot from "@/components/Mascot";
import ParentGateModal from "@/components/ParentGateModal";
import DailyLimitScreen from "@/components/DailyLimitScreen";
import {
  AVATAR_PALETTE_OPTIONS,
  Button,
  Card,
  SpeakerButton,
  StarCounter,
  SubjectTile,
} from "@/components/design";
import { LockIcon, StarIcon } from "@/components/icons";
import styles from "@/app/child/home/home.module.css";
import { PREVIEW_CHILDREN, PREVIEW_DASHBOARD_METRICS } from "../fixtures";

export default function PreviewChildHomePage() {
  const router = useRouter();
  const [childIndex, setChildIndex] = useState(0);
  const [isGateOpen, setIsGateOpen] = useState(false);
  const [showDailyLimit, setShowDailyLimit] = useState(false);

  const activeChild = PREVIEW_CHILDREN[childIndex];
  const metrics =
    PREVIEW_DASHBOARD_METRICS[activeChild.id as keyof typeof PREVIEW_DASHBOARD_METRICS];
  const avatarOpt =
    AVATAR_PALETTE_OPTIONS.find((a) => a.id === activeChild.avatar) ?? AVATAR_PALETTE_OPTIONS[0];
  const density = activeChild.gradeLevel === "grade_1" ? "early" : "standard";

  if (showDailyLimit) {
    return (
      <div className="w-full max-w-[720px] mx-auto">
        <div className="p-4 flex justify-end">
          <Button variant="secondary" onClick={() => setShowDailyLimit(false)}>
            Exit Daily Limit Preview
          </Button>
        </div>
        <DailyLimitScreen
          childName={activeChild.firstName}
          dailyLimitMinutes={activeChild.dailyTimeLimitMinutes}
          starsCount={metrics.stars}
        />
      </div>
    );
  }

  return (
    <div className={styles.shell} data-density={density}>
      <div className={styles.content}>
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2">
            {PREVIEW_CHILDREN.map((child, idx) => (
              <Button
                key={child.id}
                variant={idx === childIndex ? "primary" : "secondary"}
                onClick={() => setChildIndex(idx)}
              >
                {child.firstName} ({child.gradeLevel.replace("_", " ")})
              </Button>
            ))}
          </div>
          <Button variant="secondary" onClick={() => setShowDailyLimit(true)}>
            Preview Daily Limit Screen
          </Button>
        </div>

        <header className={styles.header}>
          <div className="flex items-center gap-3">
            <div className={styles.avatar}>
              {avatarOpt.svg(true)}
            </div>
            <div>
              <h1 className="font-heading text-h1 text-ink">Hi, {activeChild.firstName}!</h1>
              <p className="font-body text-body text-ink-soft">
                School: {activeChild.gradeLevel.replace("_", " ")} · Density: {density}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <StarCounter count={metrics.stars} size="large" />
            <Button
              variant="secondary"
              icon={<LockIcon size={20} />}
              onClick={() => setIsGateOpen(true)}
            >
              Parents
            </Button>
          </div>
        </header>

        <Card variant="cream" className={styles.hero}>
          <div className={styles.heroCopy}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-display text-ink">Pick a room to explore</h2>
              <SpeakerButton
                label="Read welcome message aloud"
                textToRead={`Hi ${activeChild.firstName}! Pick the Number Workshop for Maths or the Story Treehouse for English.`}
              />
            </div>
            <p className="font-body text-lesson text-ink max-w-[50ch]">
              Tap a subject room to walk along your learning trail and earn stickers today.
            </p>
          </div>
          <div className={styles.heroArt} aria-hidden="true">
            <Mascot variant="dinosaur" className={styles.mascot} sizes="160px" />
          </div>
        </Card>

        <section className={styles.subjects} aria-label="Learning rooms">
          <SubjectTile
            subject="maths"
            title="Mathematics"
            roomName="Number Workshop"
            completedNodesCount={1}
            totalNodesCount={3}
            onClick={() => router.push("/preview/subject")}
          />
          <SubjectTile
            subject="english"
            title="English"
            roomName="Story Treehouse"
            completedNodesCount={1}
            totalNodesCount={2}
            onClick={() => router.push("/preview/subject?room=english")}
          />
        </section>

        <section className={styles.progress}>
          <h2 className="font-heading text-h2 text-ink">Your rewards</h2>
          <p className="font-body text-body text-ink">
            {metrics.lessonsCompleted} lessons completed · {metrics.streakDays}-day streak ·{" "}
            {metrics.points} points
          </p>
          <Link href="/preview/rewards" className={styles.rewardLink}>
            <StarIcon size={24} className="fill-sun text-ink" />
            <span>Open Sticker Book</span>
          </Link>
        </section>
      </div>

      <ParentGateModal
        isOpen={isGateOpen}
        onSuccess={() => setIsGateOpen(false)}
        onCancel={() => setIsGateOpen(false)}
        title="Parent Gate Preview"
      />
    </div>
  );
}
