"use client";

import React, { useState } from "react";
import ChildHomeView from "@/components/ChildHomeView";
import { Button, FeedbackBanner, StatusBadge } from "@/components/design";
import {
  buildPreviewTopicGroups,
  PREVIEW_CHILDREN,
  PREVIEW_COMPLETED_LESSON_IDS,
  PREVIEW_DASHBOARD_METRICS,
} from "../fixtures";

type PreviewMode = "populated" | "all_done" | "empty" | "loading" | "error" | "daily_limit";

export default function PreviewChildHomePage() {
  const [childIndex, setChildIndex] = useState(0);
  const [mode, setMode] = useState<PreviewMode>("populated");
  const [gateNotice, setGateNotice] = useState<string | null>(null);

  const activeChild = PREVIEW_CHILDREN[childIndex];
  const metrics =
    PREVIEW_DASHBOARD_METRICS[activeChild.id as keyof typeof PREVIEW_DASHBOARD_METRICS];

  const mathTopics = mode === "empty" ? [] : buildPreviewTopicGroups("mathematics");
  const englishTopics = mode === "empty" ? [] : buildPreviewTopicGroups("english");

  const allMathIds = mathTopics.flatMap((topic) => topic.lessons.map((lesson) => lesson.id));
  const allEnglishIds = englishTopics.flatMap((topic) => topic.lessons.map((lesson) => lesson.id));

  const baseCompleted =
    PREVIEW_COMPLETED_LESSON_IDS[activeChild.id] ?? new Set<string>();
  const completedLessonIds =
    mode === "all_done"
      ? new Set<string>([...allMathIds, ...allEnglishIds])
      : mode === "empty"
        ? new Set<string>()
        : baseCompleted;

  const modes: Array<{ id: PreviewMode; label: string }> = [
    { id: "populated", label: "Populated" },
    { id: "all_done", label: "All Done" },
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
            Synthetic data · No database or live session used
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {PREVIEW_CHILDREN.map((child, idx) => (
            <Button
              key={child.id}
              type="button"
              variant={idx === childIndex ? "primary" : "secondary"}
              onClick={() => {
                setChildIndex(idx);
                setGateNotice(null);
              }}
            >
              {child.firstName} ({child.gradeLevel.replace("_", " ")})
            </Button>
          ))}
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
    <ChildHomeView
      isPreview
      previewBannerSlot={previewControls}
      child={{
        firstName: activeChild.firstName,
        avatar: activeChild.avatar,
        gradeLevel: activeChild.gradeLevel,
        dailyTimeLimitMinutes: activeChild.dailyTimeLimitMinutes,
      }}
      subjects={[
        {
          subjectCode: "mathematics",
          workingLevel: activeChild.mathLevel,
          topics: mathTopics,
          completedLessonIds,
          href: "/preview/subject",
        },
        {
          subjectCode: "english",
          workingLevel: activeChild.englishLevel,
          topics: englishTopics,
          completedLessonIds,
          href: "/preview/subject?room=english",
        },
      ]}
      starsCount={metrics.stars}
      pointsCount={metrics.points}
      badgesCount={childIndex === 0 ? 2 : 3}
      streakDays={metrics.streakDays}
      dailyLimitReached={mode === "daily_limit"}
      isLoading={mode === "loading"}
      errorMessage={
        mode === "error"
          ? "Preview error state: we could not reach your treehouse right now."
          : null
      }
      onRetry={() => setMode("populated")}
      routes={{
        home: "/preview/child-home",
        subjects: "/preview/child-home#subjects",
        achievements: "/preview/rewards",
        lessonHref: () => "/preview/lesson",
      }}
      onParentExitSuccess={() =>
        setGateNotice("Parent Gate passed (preview mode — no session was changed).")
      }
    />
  );
}
