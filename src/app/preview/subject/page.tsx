"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ChildSubjectView from "@/components/ChildSubjectView";
import { Button, FeedbackBanner, StatusBadge } from "@/components/design";
import {
  buildPreviewTopicGroups,
  PREVIEW_CHILDREN,
  PREVIEW_COMPLETED_LESSON_IDS,
  PREVIEW_DASHBOARD_METRICS,
} from "../fixtures";

type PreviewMode = "populated" | "empty" | "loading" | "error" | "daily_limit";

function PreviewSubjectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRoom = searchParams.get("room") === "english" ? "english" : "mathematics";

  const [subject, setSubject] = useState<"mathematics" | "english">(initialRoom);
  const [mode, setMode] = useState<PreviewMode>("populated");
  const [gateNotice, setGateNotice] = useState<string | null>(null);

  useEffect(() => {
    const paramRoom = searchParams.get("room");
    if (paramRoom === "english" || paramRoom === "mathematics") {
      setSubject(paramRoom);
    }
  }, [searchParams]);

  const activeChild = PREVIEW_CHILDREN[0];
  const metrics = PREVIEW_DASHBOARD_METRICS[activeChild.id as keyof typeof PREVIEW_DASHBOARD_METRICS];
  const topicGroups = mode === "empty" ? [] : buildPreviewTopicGroups(subject);
  const completedLessonIds =
    mode === "empty"
      ? new Set<string>()
      : (PREVIEW_COMPLETED_LESSON_IDS[activeChild.id] ?? new Set<string>());

  const modes: Array<{ id: PreviewMode; label: string }> = [
    { id: "populated", label: "Populated" },
    { id: "empty", label: "Empty" },
    { id: "loading", label: "Loading" },
    { id: "error", label: "Error" },
    { id: "daily_limit", label: "Daily Limit" },
  ];

  const previewControls = (
    <div className="bg-paper border-2 border-lavender-border rounded-md p-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="warning">Development Preview</StatusBadge>
          <span className="font-body text-caption text-ink-soft">
            Synthetic data · Locked lessons stay non-navigable
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={subject === "mathematics" ? "primary" : "secondary"}
            onClick={() => {
              setSubject("mathematics");
              setGateNotice(null);
            }}
          >
            Number Workshop (Maths)
          </Button>
          <Button
            type="button"
            variant={subject === "english" ? "primary" : "secondary"}
            onClick={() => {
              setSubject("english");
              setGateNotice(null);
            }}
          >
            Story Treehouse (English)
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Preview state toggles">
        {modes.map((item) => (
          <Button
            key={item.id}
            type="button"
            variant={mode === item.id ? "primary" : "secondary"}
            onClick={() => {
              setMode(item.id);
              setGateNotice(null);
            }}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {gateNotice && <FeedbackBanner variant="correct" message={gateNotice} />}
    </div>
  );

  return (
    <ChildSubjectView
      isPreview
      previewBannerSlot={previewControls}
      child={{
        firstName: activeChild.firstName,
        avatar: activeChild.avatar,
        gradeLevel: activeChild.gradeLevel,
        dailyTimeLimitMinutes: activeChild.dailyTimeLimitMinutes,
      }}
      subjectCode={subject}
      workingLevel={subject === "mathematics" ? activeChild.mathLevel : activeChild.englishLevel}
      topicGroups={topicGroups}
      completedLessonIds={completedLessonIds}
      starsCount={metrics.stars}
      badgesCount={2}
      dailyLimitReached={mode === "daily_limit"}
      isLoading={mode === "loading"}
      errorMessage={
        mode === "error"
          ? "Preview error state: we could not load the lessons for this room."
          : null
      }
      onRetry={() => setMode("populated")}
      routes={{
        home: "/preview/child-home",
        subjects: "/preview/child-home#subjects",
        achievements: "/preview/rewards",
        lessonHref: () => "/preview/lesson",
      }}
      onNavigateLesson={() => router.push("/preview/lesson")}
      onParentExitSuccess={() =>
        setGateNotice("Parent Gate passed (preview mode — no session was changed).")
      }
    />
  );
}

export default function PreviewSubjectPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-cream flex items-center justify-center p-6 font-heading text-h2 text-deep-purple">
          Loading preview room...
        </div>
      }
    >
      <PreviewSubjectContent />
    </Suspense>
  );
}
