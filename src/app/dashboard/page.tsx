"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import styles from "./dashboard.module.css";
import { useRouter } from "next/navigation";
import {
  AVATAR_PALETTE_OPTIONS,
  Button,
  Card,
  FeedbackBanner,
} from "@/components/design";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, CloseIcon, RefreshIcon } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import {
  fetchParentDashboardData,
  type DashboardChildData,
} from "@/modules/analytics";
import { SUPPORTED_IANA_TIMEZONES } from "@/modules/identity";
import type { GradeLevel, SubjectCode } from "@/types/database.types";

function formatGrade(level: GradeLevel): string {
  return level.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function ParentDashboardPage() {
  const router = useRouter();
  const [parentEmail, setParentEmail] = useState<string>("");
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [parentTimezone, setParentTimezone] = useState<string>("Africa/Lagos");
  const [childrenData, setChildrenData] = useState<DashboardChildData[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string>("");

  // Settings drafts
  const [tzDraft, setTzDraft] = useState<string>("Africa/Lagos");
  const [limitDraft, setLimitDraft] = useState<string>("20");

  // Delete confirmation modal state
  const [deleteTargetChild, setDeleteTargetChild] = useState<DashboardChildData | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState<string>("");

  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    const supabase = createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.replace("/auth/login");
      return;
    }

    setParentEmail(user.email ?? "");

    const { data: parentRow } = await supabase
      .from("parents")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    setIsAdmin(parentRow?.role === "admin");

    const dashboard = await fetchParentDashboardData({
      supabase,
      parentId: user.id,
    });

    setParentTimezone(dashboard.parentTimezone);
    setTzDraft(dashboard.parentTimezone);
    setChildrenData(dashboard.children);

    if (dashboard.children.length > 0) {
      const stillPresent = dashboard.children.find((c) => c.childId === selectedChildId);
      const nextSelected = stillPresent ?? dashboard.children[0];
      setSelectedChildId(nextSelected.childId);
      setLimitDraft(String(nextSelected.dailyTimeLimitMinutes));
    } else {
      setSelectedChildId("");
    }

    setIsLoading(false);
  }, [router, selectedChildId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const selectedChild = useMemo(
    () => childrenData.find((c) => c.childId === selectedChildId) ?? childrenData[0] ?? null,
    [childrenData, selectedChildId]
  );

  useEffect(() => {
    if (selectedChild) {
      setLimitDraft(String(selectedChild.dailyTimeLimitMinutes));
    }
  }, [selectedChild]);

  const handleProposalAction = async (proposalId: string, action: "accept" | "dismiss") => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/family/proposals/${encodeURIComponent(proposalId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to update proposal.");
      } else {
        setNoticeMsg(
          action === "accept"
            ? `Working level updated to ${formatGrade(json.workingLevel)} (assessment).`
            : "Proposal dismissed. We will not suggest this same change again for 14 days."
        );
        await loadDashboard();
      }
    } catch {
      setErrorMsg("Unable to process proposal.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleManualWorkingLevel = async (
    childId: string,
    subjectCode: SubjectCode,
    workingLevel: GradeLevel
  ) => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/family/working-level", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ childId, subjectCode, workingLevel }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to update working level.");
      } else {
        setNoticeMsg(
          `Updated ${subjectCode === "mathematics" ? "Mathematics" : "English"} working level to ${formatGrade(
            workingLevel
          )}.`
        );
        await loadDashboard();
      }
    } catch {
      setErrorMsg("Unable to save working level.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const payload: {
        timezone: string;
        childLimits?: Array<{ childId: string; dailyTimeLimitMinutes: number }>;
      } = { timezone: tzDraft };

      if (selectedChild) {
        payload.childLimits = [
          {
            childId: selectedChild.childId,
            dailyTimeLimitMinutes: parseInt(limitDraft, 10) || selectedChild.dailyTimeLimitMinutes,
          },
        ];
      }

      const res = await fetch("/api/family/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to update settings.");
      } else {
        setNoticeMsg("Settings saved and daily summaries updated for your time zone.");
        await loadDashboard();
      }
    } catch {
      setErrorMsg("Unable to save settings.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleAdminRebuildProjections = async () => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/projections/rebuild", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to rebuild summaries.");
      } else {
        setNoticeMsg(
          `Rebuilt summaries for ${json.childrenProcessed} child(ren) (${json.dailyRowsUpserted} daily, ${json.objectiveRowsUpserted} objective).`
        );
        await loadDashboard();
      }
    } catch {
      setErrorMsg("Unable to trigger projection rebuild.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleDeleteChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTargetChild) return;
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/family/children/${encodeURIComponent(deleteTargetChild.childId)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmName: deleteConfirmText }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not delete child profile.");
      } else {
        setNoticeMsg(`Deleted ${deleteTargetChild.firstName}'s profile and all learning data.`);
        setDeleteTargetChild(null);
        setDeleteConfirmText("");
        setSelectedChildId("");
        await loadDashboard();
      }
    } catch {
      setErrorMsg("Failed to delete child profile.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleOpenLessonForChild = async (lessonId: string) => {
    if (!selectedChild) return;
    const res = await fetch("/api/family/enter-child-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ childId: selectedChild.childId }),
    });
    if (!res.ok) {
      setErrorMsg("Could not switch into Child Mode for practice.");
      return;
    }
    router.push(`/child/lesson/${lessonId}`);
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Loading Parent Dashboard...
      </div>
    );
  }

  return (
    <div className={styles.shell} data-public-site>
      <aside className={styles.sidebar}>
        <Link href="/family" className={styles.brand}>Kidzilla</Link>
        <nav aria-label="Parent navigation" className={styles.nav}>
          <Link href="/dashboard" aria-current="page">Overview</Link>
          <Link href="/family">Child profiles</Link>
          {childrenData.length > 0 && <a href="#subjects">Learning progress</a>}
          {childrenData.length > 0 && <a href="#settings">Settings &amp; privacy</a>}
        </nav>
        <p className="font-body text-caption">A little progress every day.</p>
      </aside>
      <main className={styles.main}>
      <header className={styles.header}>
        <div>
          <h1 className="font-heading text-h1 text-ink">Parent Dashboard</h1>
          <p className="font-body text-caption text-ink-soft">
            {parentEmail} • Time zone: {parentTimezone}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Button
              type="button"
              variant="secondary"
              disabled={isWorking}
              onClick={handleAdminRebuildProjections}
              icon={<RefreshIcon size={18} />}
            >
              Rebuild Summaries
            </Button>
          )}
          <Link href="/family">
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={18} />}>
              Family Hub
            </Button>
          </Link>
        </div>
      </header>

      {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}
      {noticeMsg && <FeedbackBanner variant="correct" message={noticeMsg} />}

      {childrenData.length === 0 ? (
        <Card variant="paper" isParentMode className={styles.card}>
          <h2 className="font-heading text-h2 text-ink">No child profiles yet</h2>
          <p className="font-body text-body text-ink-soft">
            Add a child profile in the Family Hub first to view learning summaries here.
          </p>
          <Link href="/family">
            <Button type="button" variant="primary">
              Go to Family Hub
            </Button>
          </Link>
        </Card>
      ) : (
        <>
          {/* Child Switcher */}
          <nav aria-label="Child switcher" className="flex flex-wrap gap-3">
            {childrenData.map((child) => {
              const isSelected = selectedChild?.childId === child.childId;
              const avatarOption =
                AVATAR_PALETTE_OPTIONS.find((a) => a.id === child.avatar) ||
                AVATAR_PALETTE_OPTIONS[0];
              return (
                <button
                  key={child.childId}
                  type="button"
                  onClick={() => setSelectedChildId(child.childId)}
                  aria-pressed={isSelected}
                  className={`flex items-center gap-2.5 px-4 py-2 min-h-[48px] rounded-sm border-2 border-ink font-heading text-body text-ink focus-ring cursor-pointer ${
                    isSelected ? styles.selected : styles.unselected
                  }`}
                >
                  <span className="w-8 h-8 flex items-center justify-center shrink-0">
                    {avatarOption.svg(false)}
                  </span>
                  <span>{child.firstName}</span>
                </button>
              );
            })}
          </nav>

          {selectedChild && (
            <div className="space-y-6">
              {/* Last Updated & Overview Metrics */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-h2 text-ink">
                  {selectedChild.firstName}&apos;s Overview
                </h2>
                <span className="font-body text-caption text-ink-soft">
                  Last updated:{" "}
                  {selectedChild.lastUpdatedAt
                    ? new Date(selectedChild.lastUpdatedAt).toLocaleString()
                    : "No activity recorded yet"}
                </span>
              </div>

              <div className={styles.metrics}>
                <Card variant="paper" isParentMode className={styles.metric}>
                  <span className="font-heading text-caption uppercase text-ink-soft block">
                    Lessons Completed
                  </span>
                  <span className="font-heading text-h1 text-ink">
                    {selectedChild.lessonsCompletedTotal}
                  </span>
                </Card>

                <Card variant="paper" isParentMode className={styles.metric}>
                  <span className="font-heading text-caption uppercase text-ink-soft block">
                    Active Time Today
                  </span>
                  <span className="font-heading text-h1 text-ink">
                    {selectedChild.activeMinutesToday} min
                  </span>
                  <span className="font-body text-caption text-ink-soft block">
                    Daily limit: {selectedChild.dailyTimeLimitMinutes} min
                  </span>
                </Card>

                <Card variant="paper" isParentMode className={styles.metric}>
                  <span className="font-heading text-caption uppercase text-ink-soft block">
                    Active Time This Week
                  </span>
                  <span className="font-heading text-h1 text-ink">
                    {selectedChild.activeMinutesThisWeek} min
                  </span>
                  <span className="font-body text-caption text-ink-soft block">
                    Last 7 days ({parentTimezone})
                  </span>
                </Card>
              </div>

              {/* Pending Working-Level Proposals */}
              {selectedChild.pendingProposals.length > 0 && (
                <Card variant="sun-tint" isParentMode className={styles.card}>
                  <h3 className="font-heading text-h2 text-ink">
                    Working-Level Proposals ({selectedChild.pendingProposals.length})
                  </h3>
                  {selectedChild.pendingProposals.map((prop) => (
                    <div
                      key={prop.id}
                      className="p-4 bg-paper border-2 border-ink rounded-sm space-y-3"
                    >
                      <div className="space-y-1">
                        <span className="inline-block px-2.5 py-0.5 bg-sun-tint border-2 border-ink rounded-full font-heading text-caption text-ink">
                          {prop.subject_code === "mathematics" ? "Mathematics" : "English"} • Move{" "}
                          {prop.direction.toUpperCase()}
                        </span>
                        <h4 className="font-heading text-body text-ink">
                          {formatGrade(prop.current_level)} -&gt; {formatGrade(prop.proposed_level)}
                        </h4>
                        <p className="font-body text-body text-ink max-w-[60ch]">{prop.reason}</p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          disabled={isWorking}
                          onClick={() => handleProposalAction(prop.id, "accept")}
                          icon={<CheckIcon size={18} />}
                        >
                          Accept Change
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={isWorking}
                          onClick={() => handleProposalAction(prop.id, "dismiss")}
                          icon={<CloseIcon size={18} />}
                        >
                          Dismiss (14 days)
                        </Button>
                      </div>
                    </div>
                  ))}
                </Card>
              )}

              {/* Scores by Subject + Manual Working Level */}
              <Card variant="paper" isParentMode className={styles.card}>
                <h3 id="subjects" className="font-heading text-h2 text-ink">Subjects &amp; Working Levels</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {selectedChild.subjectScores.map((subj) => (
                    <div
                      key={subj.subjectCode}
                      className="p-4 bg-cream border-2 border-ink rounded-sm space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-heading text-h2 text-ink">{subj.subjectLabel}</h4>
                        <span className="px-2.5 py-0.5 bg-paper border-2 border-ink rounded-full font-heading text-caption text-ink">
                          {formatGrade(subj.workingLevel)}
                        </span>
                      </div>

                      {subj.hasEnoughData ? (
                        <p className="font-body text-body text-ink">
                          Recent score: <strong>{subj.accuracyPercent}%</strong> (
                          {subj.recentCorrectTotal} of last {subj.recentAttemptsTotal} answers
                          correct across {subj.objectivesTracked} objective(s))
                        </p>
                      ) : (
                        <p className="font-body text-caption text-ink-soft">
                          Not enough activity yet to show a subject score (at least 3 attempts
                          needed).
                        </p>
                      )}

                      <div className="pt-2 border-t-2 border-ink/10">
                        <label
                          htmlFor={`wl-${selectedChild.childId}-${subj.subjectCode}`}
                          className="block font-heading text-caption text-ink mb-1"
                        >
                          Adjust {subj.subjectLabel} Working Level (parent override)
                        </label>
                        <select
                          id={`wl-${selectedChild.childId}-${subj.subjectCode}`}
                          value={subj.workingLevel}
                          disabled={isWorking}
                          onChange={(e) =>
                            handleManualWorkingLevel(
                              selectedChild.childId,
                              subj.subjectCode,
                              e.target.value as GradeLevel
                            )
                          }
                          className="w-full px-3 py-2 bg-paper border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
                        >
                          <option value="grade_1">Grade 1</option>
                          <option value="grade_2">Grade 2</option>
                          <option value="grade_3">Grade 3</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Revision Suggestions (Prerequisite-Driven) */}
              <Card variant="paper" isParentMode className={styles.card}>
                <h3 className="font-heading text-h2 text-ink">Revision Suggestions</h3>
                {selectedChild.revisionSuggestions.length === 0 ? (
                  <p className="font-body text-body text-ink-soft">
                    No revision needed right now based on recent practice.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {selectedChild.revisionSuggestions.map((s) => (
                      <div
                        key={s.suggestedObjectiveId}
                        className="p-4 bg-tangerine/30 border-2 border-ink rounded-sm flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <h4 className="font-heading text-body text-ink">{s.explanation}</h4>
                          <p className="font-body text-caption text-ink">
                            Focus objective: {s.suggestedObjectiveDescription}
                          </p>
                          <p className="font-body text-caption text-ink-soft">
                            Evidence: {s.evidence}
                          </p>
                        </div>

                        {s.suggestedLessonId && (
                          <Button
                            type="button"
                            variant="primary"
                            onClick={() => handleOpenLessonForChild(s.suggestedLessonId)}
                            icon={<ArrowRightIcon size={18} />}
                          >
                            Practise: {s.suggestedLessonTitle}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* Strengths & Areas to Practise (Honest Empty States + Neutral Language) */}
              <Card variant="paper" isParentMode className={styles.card}>
                <h3 className="font-heading text-h2 text-ink">
                  Learning Objectives &amp; Progress
                </h3>

                {selectedChild.objectives.length === 0 ||
                selectedChild.objectives.every((o) => o.attemptsCount < 3) ? (
                  <p className="font-body text-body text-ink-soft">
                    Not enough activity yet to show strengths (once {selectedChild.firstName}{" "}
                    completes at least 3 questions on an objective, mastery appears here).
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <h4 className="font-heading text-body text-ink">
                        Strengths ({selectedChild.strengths.length})
                      </h4>
                      {selectedChild.strengths.length === 0 ? (
                        <p className="font-body text-caption text-ink-soft">
                          Still building confidence across current objectives.
                        </p>
                      ) : (
                        selectedChild.strengths.map((obj) => (
                          <div
                            key={obj.objectiveId}
                            className="p-3 bg-leaf/30 border-2 border-ink rounded-sm space-y-1"
                          >
                            <span className="inline-block px-2 py-0.5 bg-leaf border-2 border-ink rounded-full font-heading text-caption text-ink">
                              Ready for more
                            </span>
                            <p className="font-body text-caption text-ink font-bold">
                              {obj.description}
                            </p>
                            <p className="font-body text-caption text-ink-soft">
                              Evidence: {obj.evidenceText}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="space-y-2">
                      <h4 className="font-heading text-body text-ink">
                        Practise &amp; Still Learning (
                        {selectedChild.areasToPractise.length + selectedChild.stillLearning.length})
                      </h4>
                      {[...selectedChild.areasToPractise, ...selectedChild.stillLearning].map(
                        (obj) => (
                          <div
                            key={obj.objectiveId}
                            className="p-3 bg-cream border-2 border-ink rounded-sm space-y-1"
                          >
                            <span
                              className={`inline-block px-2 py-0.5 border-2 border-ink rounded-full font-heading text-caption text-ink ${
                                obj.masteryStatus === "needs_revision"
                                  ? "bg-tangerine"
                                  : "bg-sun-tint"
                              }`}
                            >
                              {obj.masteryStatus === "needs_revision"
                                ? "Ready to practise"
                                : "Still learning"}
                            </span>
                            <p className="font-body text-caption text-ink font-bold">
                              {obj.description}
                            </p>
                            <p className="font-body text-caption text-ink-soft">
                              Evidence: {obj.evidenceText}
                            </p>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}
              </Card>

              {/* Recent Daily Activity */}
              <Card variant="paper" isParentMode className={styles.card}>
                <h3 className="font-heading text-h2 text-ink">Recent Daily Activity</h3>
                {selectedChild.recentActivity.length === 0 ? (
                  <p className="font-body text-body text-ink-soft">
                    No completed activity recorded yet for {selectedChild.firstName}.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedChild.recentActivity.map((day) => (
                      <div
                        key={day.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 bg-cream border-2 border-ink rounded-sm"
                      >
                        <strong className="font-heading text-body text-ink">
                          {day.local_date}
                        </strong>
                        <span className="font-body text-caption text-ink-soft">
                          {day.lessons_completed} lesson(s) • {day.active_minutes} min active •{" "}
                          {day.correct_count} of {day.questions_answered} answers correct
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* Family & Child Settings */}
              <Card variant="paper" isParentMode className={styles.card}>
                <h3 id="settings" className="font-heading text-h2 text-ink">Settings</h3>
                <form onSubmit={handleSaveSettings} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="parent-timezone"
                        className="block font-heading text-caption uppercase text-ink mb-1"
                      >
                        Parent Time Zone (Streaks &amp; Daily Boundaries)
                      </label>
                      <select
                        id="parent-timezone"
                        value={tzDraft}
                        onChange={(e) => setTzDraft(e.target.value)}
                        className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
                      >
                        {SUPPORTED_IANA_TIMEZONES.map((tz) => (
                          <option key={tz.zone} value={tz.zone}>
                            {tz.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="child-daily-limit"
                        className="block font-heading text-caption uppercase text-ink mb-1"
                      >
                        {selectedChild.firstName}&apos;s Daily Time Limit (Minutes)
                      </label>
                      <input
                        id="child-daily-limit"
                        type="number"
                        min={1}
                        max={120}
                        value={limitDraft}
                        onChange={(e) => setLimitDraft(e.target.value)}
                        className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-body text-ink min-h-[48px] focus-ring"
                      />
                    </div>
                  </div>

                  <Button type="submit" variant="primary" disabled={isWorking}>
                    Save Settings
                  </Button>
                </form>
              </Card>

              {/* Child Data Control (Compliance Delete) */}
              <Card variant="paper" isParentMode className={styles.card}>
                <h3 className="font-heading text-h2 text-ink">Data &amp; Privacy Control</h3>
                <p className="font-body text-caption text-ink-soft max-w-[60ch]">
                  Permanently remove {selectedChild.firstName}&apos;s profile along with all learning
                  events, question attempts, mastery records, rewards, summaries, and proposals.
                  Other children in your family are not affected.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isWorking}
                  onClick={() => {
                    setDeleteTargetChild(selectedChild);
                    setDeleteConfirmText("");
                  }}
                >
                  Delete {selectedChild.firstName}&apos;s Profile &amp; Data
                </Button>
              </Card>
            </div>
          )}
        </>
      )}

      </main>
      {/* Delete Confirmation Modal */}
      {deleteTargetChild && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-child-title"
        >
          <Card variant="paper" isParentMode className="w-full max-w-md space-y-4">
            <h2 id="delete-child-title" className="font-heading text-h2 text-ink">
              Delete {deleteTargetChild.firstName}&apos;s Data?
            </h2>
            <p className="font-body text-body text-ink">
              This permanently deletes <strong>{deleteTargetChild.firstName}</strong> and all of
              their learning history. Type <strong>{deleteTargetChild.firstName}</strong> below to
              confirm.
            </p>
            <form onSubmit={handleDeleteChild} className="space-y-3">
              <input
                type="text"
                aria-label="Type child first name to confirm deletion"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={deleteTargetChild.firstName}
                className="w-full px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-body text-ink min-h-[48px] focus-ring"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    isWorking ||
                    deleteConfirmText.trim() !== deleteTargetChild.firstName.trim()
                  }
                >
                  Confirm Permanent Delete
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setDeleteTargetChild(null)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
