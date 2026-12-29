"use client";

import { useState } from "react";
import StickerBookView from "@/components/StickerBookView";
import { Button, FeedbackBanner, StatusBadge } from "@/components/design";
import { BADGE_CATALOG, type RewardSummary } from "@/modules/rewards";
import { PREVIEW_CHILDREN, PREVIEW_DASHBOARD_METRICS } from "../fixtures";

type PreviewMode = "populated" | "empty" | "all_earned" | "loading" | "error";

const modes: Array<{ id: PreviewMode; label: string }> = [
  { id: "populated", label: "Populated" },
  { id: "empty", label: "First Visit" },
  { id: "all_earned", label: "All Earned" },
  { id: "loading", label: "Loading" },
  { id: "error", label: "Network Error" },
];

export default function PreviewRewardsPage() {
  const [childIndex, setChildIndex] = useState(0);
  const [mode, setMode] = useState<PreviewMode>("populated");
  const [gateNotice, setGateNotice] = useState(false);
  const child = PREVIEW_CHILDREN[childIndex];
  const metrics = PREVIEW_DASHBOARD_METRICS[child.id as keyof typeof PREVIEW_DASHBOARD_METRICS];
  const earnedCodes = mode === "all_earned" ? BADGE_CATALOG.map(b => b.code)
    : mode === "empty" ? []
    : childIndex === 0 ? ["first_lesson", "three_day_streak"] : ["first_lesson", "first_perfect_assignment", "five_lessons_completed"];
  const rewards: RewardSummary = {
    childId: child.id,
    stars: mode === "empty" ? 0 : metrics.stars,
    points: mode === "empty" ? 0 : metrics.points,
    currentStreakDays: mode === "empty" ? 0 : metrics.streakDays,
    badges: BADGE_CATALOG.filter(b => earnedCodes.includes(b.code)).map(b => ({
      code: b.code, title: b.title, description: b.description, earnedAt: "2026-12-23T12:00:00Z",
    })),
  };

  const controls = (
    <div className="bg-paper border-2 border-lavender-border rounded-md p-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="warning">Development Preview</StatusBadge>
        <span className="font-body text-caption text-ink-soft">Synthetic rewards · no database or live session used</span>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Preview children">
        {PREVIEW_CHILDREN.map((item, idx) => (
          <Button key={item.id} type="button" variant={idx === childIndex ? "primary" : "secondary"}
            aria-pressed={idx === childIndex} onClick={() => { setChildIndex(idx); setGateNotice(false); }}>
            {item.firstName}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Preview states">
        {modes.map((item) => (
          <Button key={item.id} type="button" variant={mode === item.id ? "primary" : "secondary"}
            aria-pressed={mode === item.id} onClick={() => { setMode(item.id); setGateNotice(false); }}>
            {item.label}
          </Button>
        ))}
      </div>
      {gateNotice && <FeedbackBanner variant="correct" message="Parent Gate passed in preview; no live session changed." />}
    </div>
  );

  return (
    <StickerBookView
      child={{ id: child.id, firstName: child.firstName, gradeLevel: child.gradeLevel }}
      rewards={mode === "error" || mode === "loading" ? null : rewards}
      isLoading={mode === "loading"}
      errorMessage={mode === "error" ? "Please check your connection and try again." : null}
      onRetry={() => setMode("populated")}
      isPreview
      previewBannerSlot={controls}
      routes={{ home: "/preview/child-home", subjects: "/preview/child-home#subjects", achievements: "/preview/rewards" }}
      onParentExitSuccess={() => setGateNotice(true)}
    />
  );
}
