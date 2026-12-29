"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import ParentDashboardView from "@/components/ParentDashboardView";
import { Button } from "@/components/design";
import type { DashboardChildData } from "@/modules/analytics";
import { PREVIEW_PARENT, PREVIEW_PARENT_DASHBOARD_CHILDREN } from "../fixtures";

type PreviewViewState = "populated" | "empty" | "loading" | "error";

export default function PreviewParentDashboardPage() {
  const router = useRouter();
  const [viewState, setViewState] = useState<PreviewViewState>("populated");
  const [childrenData, setChildrenData] = useState<DashboardChildData[]>(
    PREVIEW_PARENT_DASHBOARD_CHILDREN
  );
  const [selectedChildId, setSelectedChildId] = useState<string>(
    PREVIEW_PARENT_DASHBOARD_CHILDREN[0].childId
  );
  const [parentTimezone, setParentTimezone] = useState<string>(PREVIEW_PARENT.timezone);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewControls = (
    <div
      role="region"
      aria-label="Preview state controls"
      className="flex flex-wrap items-center gap-2 p-3 rounded-md bg-lavender border-2 border-lavender-border"
    >
      <span className="font-heading text-caption text-deep-purple px-2">
        Preview state:
      </span>
      {(
        [
          ["populated", "Populated Family"],
          ["empty", "New Account (Empty)"],
          ["loading", "Loading"],
          ["error", "Error"],
        ] as Array<[PreviewViewState, string]>
      ).map(([mode, label]) => (
        <Button
          key={mode}
          type="button"
          variant={viewState === mode ? "primary" : "secondary"}
          onClick={() => {
            setViewState(mode);
            setNoticeMsg(null);
            setErrorMsg(
              mode === "error"
                ? "Simulated dashboard loading error (preview only)."
                : null
            );
          }}
        >
          {label}
        </Button>
      ))}
    </div>
  );

  return (
    <ParentDashboardView
      isPreviewMode
      previewControls={previewControls}
      parentEmail={PREVIEW_PARENT.email}
      parentTimezone={parentTimezone}
      isAdmin={false}
      hasConsent={viewState !== "empty"}
      consentVersion={PREVIEW_PARENT.consentVersion}
      childrenData={viewState === "empty" ? [] : childrenData}
      selectedChildId={selectedChildId}
      onSelectChild={setSelectedChildId}
      isLoading={viewState === "loading"}
      dashboardUnavailable={viewState === "error"}
      isWorking={false}
      noticeMsg={noticeMsg}
      errorMsg={errorMsg}
      onRetry={() => {
        setViewState("populated");
        setErrorMsg(null);
        setNoticeMsg("Recovered from simulated error (preview only).");
      }}
      onSaveChild={(editingId, data) => {
        if (editingId) {
          setChildrenData((prev) =>
            prev.map((c) =>
              c.childId === editingId
                ? {
                    ...c,
                    firstName: data.firstName,
                    avatar: data.avatar,
                    schoolGrade: data.gradeLevel,
                    mathLevel: data.mathLevel,
                    englishLevel: data.englishLevel,
                    dailyTimeLimitMinutes: data.dailyTimeLimitMinutes,
                    subjectScores: c.subjectScores.map((s) => ({
                      ...s,
                      workingLevel: s.subjectCode === "mathematics" ? data.mathLevel : data.englishLevel,
                    })),
                  }
                : c
            )
          );
          setNoticeMsg(`Updated ${data.firstName} in local preview state.`);
        } else {
          const newId = `preview-child-${Date.now()}`;
          setChildrenData((prev) => [
            ...prev,
            {
              childId: newId,
              firstName: data.firstName,
              avatar: data.avatar,
              schoolGrade: data.gradeLevel,
              dailyTimeLimitMinutes: data.dailyTimeLimitMinutes,
              englishLevel: data.englishLevel,
              mathLevel: data.mathLevel,
              lessonsCompletedTotal: 0,
              activeMinutesToday: 0,
              activeMinutesThisWeek: 0,
              starsTotal: 0,
              pointsTotal: 0,
              badges: [],
              subjectScores: [
                {
                  subjectCode: "mathematics",
                  subjectLabel: "Mathematics",
                  workingLevel: data.mathLevel,
                  objectivesTracked: 0,
                  recentAttemptsTotal: 0,
                  recentCorrectTotal: 0,
                  accuracyPercent: null,
                  hasEnoughData: false,
                },
                {
                  subjectCode: "english",
                  subjectLabel: "English",
                  workingLevel: data.englishLevel,
                  objectivesTracked: 0,
                  recentAttemptsTotal: 0,
                  recentCorrectTotal: 0,
                  accuracyPercent: null,
                  hasEnoughData: false,
                },
              ],
              objectives: [],
              strengths: [],
              areasToPractise: [],
              stillLearning: [],
              revisionSuggestions: [],
              recentActivity: [],
              pendingProposals: [],
              lastUpdatedAt: null,
            },
          ]);
          setSelectedChildId(newId);
          setViewState("populated");
          setNoticeMsg(`Added ${data.firstName} in local preview state (no database write).`);
        }
      }}
      onEnterChildMode={() => {
        router.push("/preview/child-home");
      }}
      onOpenLessonForChild={() => {
        router.push("/preview/lesson");
      }}
      onProposalAction={(proposalId, action) => {
        setChildrenData((prev) =>
          prev.map((c) => ({
            ...c,
            pendingProposals: c.pendingProposals.filter((p) => p.id !== proposalId),
          }))
        );
        setNoticeMsg(
          action === "accept"
            ? "Proposal accepted in local preview state only."
            : "Proposal dismissed in local preview state only (14-day cooldown simulated)."
        );
      }}
      onManualWorkingLevel={(childId, subjectCode, workingLevel) => {
        setChildrenData((prev) =>
          prev.map((c) =>
            c.childId === childId
              ? {
                  ...c,
                  mathLevel: subjectCode === "mathematics" ? workingLevel : c.mathLevel,
                  englishLevel: subjectCode === "english" ? workingLevel : c.englishLevel,
                  subjectScores: c.subjectScores.map((s) =>
                    s.subjectCode === subjectCode ? { ...s, workingLevel } : s
                  ),
                }
              : c
          )
        );
        setNoticeMsg(`Updated ${subjectCode} working level in local preview state.`);
      }}
      onSaveSettings={({ timezone, childId, dailyTimeLimitMinutes }) => {
        setParentTimezone(timezone);
        if (childId && typeof dailyTimeLimitMinutes === "number") {
          setChildrenData((prev) =>
            prev.map((c) =>
              c.childId === childId ? { ...c, dailyTimeLimitMinutes } : c
            )
          );
        }
        setNoticeMsg("Settings saved in local preview state only.");
      }}
      onDeleteChild={async (childId, _confirmName, password) => {
        if (password !== "preview-demo") return { ok: false, error: "That preview password did not match." };
        setChildrenData((prev) => prev.filter((c) => c.childId !== childId));
        setNoticeMsg("Child profile removed from local preview state only.");
        return { ok: true };
      }}
      onLogout={() => {
        setNoticeMsg("Logout action triggered (disabled in preview mode).");
      }}
    />
  );
}
