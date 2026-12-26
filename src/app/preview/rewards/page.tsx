"use client";

import React from "react";
import Link from "next/link";
import { Button, Card, SpeakerButton, StarCounter } from "@/components/design";
import { ArrowLeftIcon, CheckIcon, LockIcon, StarIcon } from "@/components/icons";
import { BADGE_CATALOG } from "@/modules/rewards";
import { PREVIEW_CHILDREN, PREVIEW_DASHBOARD_METRICS } from "../fixtures";

export default function PreviewRewardsPage() {
  const child = PREVIEW_CHILDREN[0];
  const metrics = PREVIEW_DASHBOARD_METRICS["preview-child-zainab"];
  const earnedCodes = new Set(["first_lesson", "three_day_streak"]);

  return (
    <main className="w-full max-w-[780px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/preview/child-home">
          <Button variant="secondary" icon={<ArrowLeftIcon size={20} />}>
            Subjects Home
          </Button>
        </Link>
        <StarCounter count={metrics.stars} size="large" />
      </header>

      <Card variant="sun-tint" className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-heading text-h1 text-ink">{child.firstName}&apos;s Sticker Book</h1>
            <p className="font-body text-body text-ink">
              {metrics.points} points · {metrics.streakDays}-day streak · {metrics.lessonsCompleted}{" "}
              lessons completed
            </p>
          </div>
          <SpeakerButton
            label="Read sticker book summary aloud"
            textToRead={`Great job ${child.firstName}! You have ${metrics.stars} stars and ${earnedCodes.size} stickers.`}
          />
        </div>
      </Card>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4" aria-label="Stickers">
        {BADGE_CATALOG.map((badge) => {
          const earned = earnedCodes.has(badge.code);
          return (
            <Card key={badge.code} variant={earned ? "cream" : "paper"} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`w-14 h-14 rounded-full border-3 border-ink flex items-center justify-center ${
                    earned ? "bg-sun" : "bg-cream"
                  }`}
                >
                  {earned ? (
                    <StarIcon size={28} className="fill-sun text-ink" />
                  ) : (
                    <LockIcon size={24} className="text-ink-soft" />
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border-2 border-ink font-heading text-caption ${
                    earned ? "bg-leaf" : "bg-cream"
                  }`}
                >
                  {earned ? (
                    <>
                      <CheckIcon size={16} /> Earned
                    </>
                  ) : (
                    "Locked"
                  )}
                </span>
              </div>
              <h2 className="font-heading text-h2 text-ink">{badge.title}</h2>
              <p className="font-body text-body text-ink-soft">{badge.description}</p>
              <p className="font-heading text-caption text-ink">+{badge.bonusPoints} bonus pts</p>
            </Card>
          );
        })}
      </section>
    </main>
  );
}
