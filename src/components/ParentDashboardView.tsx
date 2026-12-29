"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useModalFocus } from "@/components/accessibility/useModalFocus";
import {
  ButtonLink,
  AVATAR_PALETTE_OPTIONS,
  Button,
  Card,
  EmptyState,
  FeedbackBanner,
  StarCounter,
  StatusBadge,
} from "@/components/design";
import {
  ArrowRightIcon,
  CheckIcon,
  CloseIcon,
  LockIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  StarIcon,
} from "@/components/icons";
import ChildFormModal from "@/components/ChildFormModal";
import type { DashboardChildData } from "@/modules/analytics";
import {
  SUPPORTED_IANA_TIMEZONES,
  MAX_PASSWORD_LENGTH,
  type ChildProfile,
  type CreateChildInput,
} from "@/modules/identity";
import { BADGE_CATALOG } from "@/modules/rewards";
import type { GradeLevel, SubjectCode } from "@/types/database.types";
import styles from "@/app/dashboard/dashboard.module.css";

function formatGrade(level: GradeLevel): string {
  return level.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function getShortDayLabel(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
}

function toChildProfile(child: DashboardChildData): ChildProfile {
  return {
    id: child.childId,
    parentId: "parent",
    firstName: child.firstName,
    avatar: child.avatar,
    gradeLevel: child.schoolGrade,
    englishLevel: child.englishLevel,
    mathLevel: child.mathLevel,
    dailyTimeLimitMinutes: child.dailyTimeLimitMinutes,
    createdAt: "",
    updatedAt: child.lastUpdatedAt ?? "",
  };
}

export interface ParentDashboardViewProps {
  parentEmail: string;
  parentTimezone: string;
  isAdmin: boolean;
  hasConsent: boolean;
  consentVersion?: string | null;
  childrenData: DashboardChildData[];
  selectedChildId: string;
  onSelectChild: (childId: string) => void;
  isLoading: boolean;
  dashboardUnavailable?: boolean;
  isWorking: boolean;
  noticeMsg: string | null;
  errorMsg: string | null;
  isPreviewMode?: boolean;
  previewControls?: React.ReactNode;
  onRetry?: () => void;
  onSaveChild: (
    editingChildId: string | null,
    data: Omit<CreateChildInput, "parentId"> & {
      englishLevel: GradeLevel;
      mathLevel: GradeLevel;
    }
  ) => Promise<void> | void;
  onEnterChildMode: (childId: string) => Promise<void> | void;
  onOpenLessonForChild: (childId: string, lessonId: string) => Promise<void> | void;
  onProposalAction: (proposalId: string, action: "accept" | "dismiss") => Promise<void> | void;
  onManualWorkingLevel: (
    childId: string,
    subjectCode: SubjectCode,
    workingLevel: GradeLevel
  ) => Promise<void> | void;
  onSaveSettings: (payload: {
    timezone: string;
    childId?: string;
    dailyTimeLimitMinutes?: number;
  }) => Promise<void> | void;
  onDeleteChild: (childId: string, confirmName: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onAdminRebuildProjections?: () => Promise<void> | void;
  onLogout: () => Promise<void> | void;
}

const NAV_ITEMS = [
  { id: "overview", label: "Overview" },
  { id: "children", label: "My Children" },
  { id: "progress", label: "Learning Progress" },
  { id: "achievements", label: "Achievements" },
  { id: "settings", label: "Settings" },
] as const;

export default function ParentDashboardView({
  parentEmail,
  parentTimezone,
  isAdmin,
  hasConsent,
  consentVersion,
  childrenData,
  selectedChildId,
  onSelectChild,
  isLoading,
  dashboardUnavailable = false,
  isWorking,
  noticeMsg,
  errorMsg,
  isPreviewMode = false,
  previewControls,
  onRetry,
  onSaveChild,
  onEnterChildMode,
  onOpenLessonForChild,
  onProposalAction,
  onManualWorkingLevel,
  onSaveSettings,
  onDeleteChild,
  onAdminRebuildProjections,
  onLogout,
}: ParentDashboardViewProps) {
  const [activeNav, setActiveNav] = useState<string>("overview");
  const [tzDraft, setTzDraft] = useState(parentTimezone);
  const [limitDraft, setLimitDraft] = useState("20");
  const [isChildModalOpen, setIsChildModalOpen] = useState(false);
  const [editingChild, setEditingChild] = useState<ChildProfile | null>(null);
  const [deleteTargetChild, setDeleteTargetChild] = useState<DashboardChildData | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const deleteInFlightRef = useRef(false);
  const closeDeleteDialog = () => {
    setDeleteTargetChild(null);
    setDeleteConfirmText("");
    setDeletePassword("");
    setDeleteError("");
  };
  const { dialogRef: deleteDialogRef, onDialogKeyDown: onDeleteDialogKeyDown } = useModalFocus({
    open: Boolean(deleteTargetChild), onClose: closeDeleteDialog,
    busy: isDeleting, initialFocusSelector: "[data-dialog-cancel]",
  });

  const selectedChild = useMemo(
    () => childrenData.find((c) => c.childId === selectedChildId) ?? childrenData[0] ?? null,
    [childrenData, selectedChildId]
  );

  useEffect(() => {
    setTzDraft(parentTimezone);
  }, [parentTimezone]);

  useEffect(() => {
    if (selectedChild) {
      setLimitDraft(String(selectedChild.dailyTimeLimitMinutes));
    }
  }, [selectedChild]);

  const weeklyBars = useMemo(() => {
    if (!selectedChild || selectedChild.recentActivity.length === 0) return [];
    const sorted = [...selectedChild.recentActivity].sort((a, b) =>
      a.local_date.localeCompare(b.local_date)
    );
    const maxMin = Math.max(
      selectedChild.dailyTimeLimitMinutes,
      ...sorted.map((d) => Number(d.active_minutes ?? 0)),
      1
    );
    return sorted.slice(-7).map((day) => ({
      date: day.local_date,
      label: getShortDayLabel(day.local_date),
      minutes: Number(day.active_minutes ?? 0),
      lessons: Number(day.lessons_completed ?? 0),
      heightPct: Math.max(
        Number(day.active_minutes ?? 0) > 0 ? 12 : 0,
        Math.round((Number(day.active_minutes ?? 0) / maxMin) * 100)
      ),
    }));
  }, [selectedChild]);

  const earnedBadgeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of selectedChild?.badges ?? []) {
      map.set(b.badge_code, b.earned_at);
    }
    return map;
  }, [selectedChild]);

  const greetingName = parentEmail ? parentEmail.split("@")[0].replace(/[._-]+/g, " ") : "Parent";

  const openAddChildModal = () => {
    setEditingChild(null);
    setIsChildModalOpen(true);
  };

  const handleSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      timezone: tzDraft,
      childId: selectedChild?.childId,
      dailyTimeLimitMinutes: selectedChild
        ? parseInt(limitDraft, 10) || selectedChild.dailyTimeLimitMinutes
        : undefined,
    });
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTargetChild || deleteInFlightRef.current || isDeleting || isWorking) return;
    if (deleteConfirmText.trim() !== deleteTargetChild.firstName.trim() || !deletePassword.length) return;

    deleteInFlightRef.current = true;
    setIsDeleting(true);
    setDeleteError("");
    try {
      const result = await onDeleteChild(deleteTargetChild.childId, deleteConfirmText, deletePassword);
      if (result.ok) closeDeleteDialog();
      else setDeleteError(result.error ?? "Unable to delete the profile. Please try again.");
    } catch {
      setDeleteError("Unable to delete the profile. Please try again.");
    } finally {
      setDeletePassword("");
      deleteInFlightRef.current = false;
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className={styles.shell}>
        <aside className={styles.sidebar}>
          <div className={styles.brandRow}>
            <span className={styles.brand}>
              <StarIcon size={26} className="fill-gold text-ink" />
              <span>Kidzilla</span>
            </span>
          </div>
          <p className="font-body text-caption text-ink-soft">Parent Dashboard</p>
        </aside>
        <main className={styles.main}>
          <Card variant="paper" isParentMode className="py-12 flex flex-col items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-gold-tint border-2 border-gold flex items-center justify-center motion-safe:animate-pulse">
              <StarIcon size={28} className="fill-gold text-ink" />
            </div>
            <p className="font-heading text-h2 text-deep-purple" role="status">
              Loading your family dashboard…
            </p>
          </Card>
        </main>
      </div>
    );
  }

  if (dashboardUnavailable) {
    return (
      <div className={styles.shell}>
        <aside className={styles.sidebar}>
          <div className={styles.brandRow}><StarIcon size={26} className="fill-gold text-ink" /><span>Kidzilla</span></div>
          <p className="font-body text-caption text-ink-soft">Parent Dashboard</p>
        </aside>
        <main className={styles.main}>
          {previewControls}
          <Card variant="paper" isParentMode className="space-y-4">
            <FeedbackBanner variant="try_again" title="Dashboard temporarily unavailable"
              message={errorMsg ?? "We could not load your family progress. Please try again."} />
            <div className="flex flex-wrap gap-3">
              {onRetry && <Button type="button" variant="primary" onClick={onRetry} icon={<RefreshIcon size={18} />}>Try Again</Button>}
              <ButtonLink href={isPreviewMode ? "/preview/family" : "/family"} variant="secondary">Family Hub</ButtonLink>
            </div>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      {/* Responsive Sidebar (Desktop) / Top Navigation (Mobile & Tablet) */}
      <aside className={styles.sidebar}>
        <div className={styles.brandRow}>
          <Link
            href={isPreviewMode ? "/preview" : "/dashboard"}
            className={`${styles.brand} focus-ring rounded-sm`}
          >
            <StarIcon size={26} className="fill-gold text-ink" />
            <span>Kidzilla</span>
          </Link>
          <StatusBadge tone="lavender">Parent</StatusBadge>
        </div>

        <nav aria-label="Parent dashboard navigation" className={styles.nav}>
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              aria-current={activeNav === item.id ? "page" : undefined}
              onClick={() => setActiveNav(item.id)}
              className={`${styles.navLink} focus-ring ${
                activeNav === item.id ? styles.navLinkActive : ""
              }`}
            >
              {item.label}
            </a>
          ))}
          <button
            type="button"
            disabled={isWorking}
            onClick={() => void onLogout()}
            className={`${styles.logoutBtn} focus-ring`}
          >
            Logout
          </button>
        </nav>

        <div className={styles.sidebarFooter}>
          <p className="font-body text-caption text-ink-soft">
            Signed in as <strong className="text-ink break-all">{parentEmail || "Parent"}</strong>
          </p>
          <p className="font-body text-caption text-ink-soft">Time zone: {parentTimezone}</p>
        </div>
      </aside>

      <main className={styles.main}>
        {previewControls}

        {errorMsg && (
          <div className="space-y-2">
            <FeedbackBanner variant="try_again" title="Something went wrong" message={errorMsg} />
            {onRetry && (
              <Button
                type="button"
                variant="secondary"
                icon={<RefreshIcon size={18} />}
                onClick={onRetry}
              >
                Try Again
              </Button>
            )}
          </div>
        )}

        {noticeMsg && <FeedbackBanner variant="correct" title="Updated" message={noticeMsg} />}

        {/* Section 1: Overview */}
        <section id="overview" className={styles.section}>
          <header className={styles.heroHeader}>
            <div className="space-y-1 min-w-0">
              <p className="font-heading text-caption text-deep-purple uppercase tracking-wider">
                Parent Overview
              </p>
              <h1 className="font-heading text-h1 text-deep-purple capitalize">
                Welcome back, {greetingName}
              </h1>
              <p className="font-body text-caption text-ink-soft break-words">
                {parentEmail} · Time zone: {parentTimezone}
                {selectedChild?.lastUpdatedAt
                  ? ` · Updated ${new Date(selectedChild.lastUpdatedAt).toLocaleDateString()}`
                  : ""}
              </p>
            </div>

            <div className={styles.heroActions}>
              {isAdmin && onAdminRebuildProjections && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isWorking}
                  onClick={() => void onAdminRebuildProjections()}
                  icon={<RefreshIcon size={18} />}
                >
                  Rebuild Summaries
                </Button>
              )}
              {selectedChild && (
                <Button
                  type="button"
                  variant="gold"
                  disabled={isWorking}
                  onClick={() => void onEnterChildMode(selectedChild.childId)}
                  icon={<PlayIcon size={18} />}
                >
                  Continue Learning
                </Button>
              )}
              {hasConsent ? (
                <Button
                  type="button"
                  variant="primary"
                  disabled={isWorking}
                  onClick={openAddChildModal}
                  icon={<PlusIcon size={18} />}
                >
                  Add Child
                </Button>
              ) : (
                <ButtonLink href="/onboarding/consent" variant="primary" icon={<LockIcon size={18} />}>
                  Complete Consent
                </ButtonLink>
              )}
            </div>
          </header>

          {!hasConsent && (
            <FeedbackBanner
              variant="try_again"
              title="Parental consent required"
              message="Please review and accept parental consent before adding a child profile."
            />
          )}

          {childrenData.length === 0 ? (
            <EmptyState
              title="Welcome! Add your first child profile"
              description="Once you add a learner profile, Kidzilla tracks completed lessons, weekly learning time, subject scores, and achievements right here."
              icon={<PlusIcon size={28} />}
              actionLabel={hasConsent ? "Add Child" : "Review Parental Consent"}
              onAction={hasConsent ? openAddChildModal : undefined}
              actionHref={hasConsent ? undefined : "/onboarding/consent"}
            />
          ) : (
            <>
              {/* Active Child Switcher */}
              <nav aria-label="Select learner" className={styles.childSwitcher}>
                {childrenData.map((child) => {
                  const isSelected = selectedChild?.childId === child.childId;
                  const avatarOpt =
                    AVATAR_PALETTE_OPTIONS.find((a) => a.id === child.avatar) ??
                    AVATAR_PALETTE_OPTIONS[0];
                  return (
                    <button
                      key={child.childId}
                      type="button"
                      onClick={() => onSelectChild(child.childId)}
                      aria-pressed={isSelected}
                      className={`flex items-center gap-2.5 px-4 py-2 min-h-[48px] rounded-sm border-2 font-heading text-body focus-ring cursor-pointer ${
                        isSelected ? styles.selected : styles.unselected
                      }`}
                    >
                      <span className="w-8 h-8 flex items-center justify-center shrink-0">
                        {avatarOpt.svg(isSelected)}
                      </span>
                      <span>{child.firstName}</span>
                    </button>
                  );
                })}
              </nav>

              {selectedChild && (
                <>
                  {/* 4 Key Metrics */}
                  <div className={styles.metrics}>
                    <div className={`${styles.metricCard} ${styles.metricLavender}`}>
                      <span className="font-heading text-caption uppercase text-deep-purple">
                        Lessons Completed
                      </span>
                      <span className="font-heading text-display text-deep-purple">
                        {selectedChild.lessonsCompletedTotal}
                      </span>
                      <span className="font-body text-caption text-ink-soft">
                        All-time for {selectedChild.firstName}
                      </span>
                    </div>

                    <div className={`${styles.metricCard} ${styles.metricGold}`}>
                      <span className="font-heading text-caption uppercase text-ink">
                        Active Time Today
                      </span>
                      <span className="font-heading text-display text-ink">
                        {selectedChild.activeMinutesToday} min
                      </span>
                      <span className="font-body text-caption text-ink-soft">
                        Daily limit: {selectedChild.dailyTimeLimitMinutes} min
                      </span>
                    </div>

                    <div className={`${styles.metricCard} ${styles.metricForest}`}>
                      <span className="font-heading text-caption uppercase text-ink">
                        Active This Week
                      </span>
                      <span className="font-heading text-display text-ink">
                        {selectedChild.activeMinutesThisWeek} min
                      </span>
                      <span className="font-body text-caption text-ink-soft">
                        Last 7 days ({parentTimezone})
                      </span>
                    </div>

                    <div className={`${styles.metricCard} ${styles.metricTeal}`}>
                      <span className="font-heading text-caption uppercase text-ink">
                        Stars &amp; Badges
                      </span>
                      <span className="font-heading text-display text-ink">
                        {selectedChild.starsTotal}
                      </span>
                      <span className="font-body text-caption text-ink-soft">
                        {selectedChild.badges.length} badge(s) earned
                      </span>
                    </div>
                  </div>

                  {/* Weekly Learning Overview + Pending Proposals */}
                  <div className={styles.twoCol}>
                    <section className={styles.panelCard}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-heading text-h2 text-deep-purple">
                          Weekly Learning Overview
                        </h2>
                        <StatusBadge tone="lavender">Last 7 days</StatusBadge>
                      </div>
                      {weeklyBars.length === 0 ? (
                        <p className="font-body text-body text-ink-soft">
                          No learning sessions recorded yet for {selectedChild.firstName}. Weekly
                          activity bars appear after their first lesson.
                        </p>
                      ) : (
                        <div className={styles.weekChart} role="img" aria-label={`Weekly active minutes for ${selectedChild.firstName}`}>
                          {weeklyBars.map((bar) => (
                            <div key={bar.date} className={styles.weekBarCol}>
                              <span className={styles.weekBarVal}>{bar.minutes}m</span>
                              <div className={styles.weekBarTrack}>
                                <div
                                  className={styles.weekBarFill}
                                  style={{ height: `${bar.heightPct}%` }}
                                  title={`${bar.date}: ${bar.minutes} min, ${bar.lessons} lesson(s)`}
                                />
                              </div>
                              <span className={styles.weekBarLabel}>{bar.label}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className={styles.panelCard}>
                      <h2 className="font-heading text-h2 text-deep-purple">
                        Working-Level Proposals
                      </h2>
                      {selectedChild.pendingProposals.length === 0 ? (
                        <p className="font-body text-body text-ink-soft">
                          No level changes suggested right now. {selectedChild.firstName}&apos;s
                          working levels match recent performance.
                        </p>
                      ) : (
                        selectedChild.pendingProposals.map((prop) => (
                          <div
                            key={prop.id}
                            className="p-4 bg-gold-tint border-2 border-gold rounded-sm space-y-3"
                          >
                            <div className="space-y-1">
                              <StatusBadge tone="warning">
                                {prop.subject_code === "mathematics" ? "Mathematics" : "English"} ·{" "}
                                {prop.direction.toUpperCase()}
                              </StatusBadge>
                              <h3 className="font-heading text-h2 text-deep-purple">
                                {formatGrade(prop.current_level)} →{" "}
                                {formatGrade(prop.proposed_level)}
                              </h3>
                              <p className="font-body text-body text-ink">{prop.reason}</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="primary"
                                disabled={isWorking}
                                onClick={() => void onProposalAction(prop.id, "accept")}
                                icon={<CheckIcon size={18} />}
                              >
                                Accept Change
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={isWorking}
                                onClick={() => void onProposalAction(prop.id, "dismiss")}
                                icon={<CloseIcon size={18} />}
                              >
                                Dismiss (14 days)
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </section>
                  </div>
                </>
              )}
            </>
          )}
        </section>

        {/* Section 2: My Children */}
        <section id="children" className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className="font-heading text-h1 text-deep-purple">My Children</h2>
            {hasConsent && (
              <Button
                type="button"
                variant="secondary"
                disabled={isWorking}
                onClick={openAddChildModal}
                icon={<PlusIcon size={18} />}
              >
                Add Child
              </Button>
            )}
          </div>

          {childrenData.length === 0 ? (
            <p className="font-body text-body text-ink-soft">
              No child profiles added yet.
            </p>
          ) : (
            <div className={styles.childrenGrid}>
              {childrenData.map((child) => {
                const avatarOpt =
                  AVATAR_PALETTE_OPTIONS.find((a) => a.id === child.avatar) ??
                  AVATAR_PALETTE_OPTIONS[0];
                const isSelected = selectedChild?.childId === child.childId;
                return (
                  <article
                    key={child.childId}
                    className={`${styles.childCard} ${isSelected ? styles.childCardActive : ""}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-14 h-14 rounded-md bg-gold-tint border-2 border-gold flex items-center justify-center shrink-0">
                          {avatarOpt.svg(isSelected)}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-heading text-h2 text-deep-purple truncate">
                            {child.firstName}
                          </h3>
                          <p className="font-body text-caption text-ink-soft">
                            {formatGrade(child.schoolGrade)} · {child.dailyTimeLimitMinutes} min/day
                          </p>
                        </div>
                      </div>
                      <StarCounter count={child.starsTotal} />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {child.subjectScores.map((subj) => (
                        <StatusBadge
                          key={subj.subjectCode}
                          tone={subj.subjectCode === "mathematics" ? "coral" : "teal"}
                        >
                          {subj.subjectLabel}: {formatGrade(subj.workingLevel)}
                          {subj.hasEnoughData && subj.accuracyPercent !== null
                            ? ` (${subj.accuracyPercent}%)`
                            : ""}
                        </StatusBadge>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={isWorking}
                        onClick={() => void onEnterChildMode(child.childId)}
                        icon={<PlayIcon size={18} />}
                      >
                        Enter Child Mode
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={isWorking}
                        onClick={() => {
                          onSelectChild(child.childId);
                          setActiveNav("progress");
                          const el = document.getElementById("progress");
                          el?.scrollIntoView({ behavior: "smooth" });
                        }}
                      >
                        View Progress
                      </Button>
                      <Button
                        type="button"
                        variant="quiet"
                        disabled={isWorking}
                        onClick={() => {
                          setEditingChild(toChildProfile(child));
                          setIsChildModalOpen(true);
                        }}
                      >
                        Edit Profile
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 3: Learning Progress */}
        {selectedChild && (
          <section id="progress" className={styles.section}>
            <h2 className="font-heading text-h1 text-deep-purple">
              {selectedChild.firstName}&apos;s Learning Progress
            </h2>

            {/* Subjects & Working Levels */}
            <div className={styles.panelCard}>
              <h3 className="font-heading text-h2 text-deep-purple">
                Subjects &amp; Working Levels
              </h3>
              <div className={styles.twoCol}>
                {selectedChild.subjectScores.map((subj) => (
                  <div
                    key={subj.subjectCode}
                    className={`p-4 rounded-md border-2 space-y-3 ${
                      subj.subjectCode === "mathematics"
                        ? "bg-coral-tint border-coral"
                        : "bg-teal-tint border-teal"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-heading text-h2 text-deep-purple">{subj.subjectLabel}</h4>
                      <StatusBadge tone="neutral">{formatGrade(subj.workingLevel)}</StatusBadge>
                    </div>

                    {subj.hasEnoughData ? (
                      <p className="font-body text-body text-ink">
                        Recent score: <strong>{subj.accuracyPercent}%</strong> (
                        {subj.recentCorrectTotal} of last {subj.recentAttemptsTotal} answers across{" "}
                        {subj.objectivesTracked} objective(s))
                      </p>
                    ) : (
                      <p className="font-body text-caption text-ink-soft">
                        Not enough activity yet to show a score (at least 3 answered questions
                        needed).
                      </p>
                    )}

                    <div className="pt-2 border-t-2 border-ink/10">
                      <label
                        htmlFor={`wl-${selectedChild.childId}-${subj.subjectCode}`}
                        className="block font-heading text-caption text-ink mb-1"
                      >
                        Adjust {subj.subjectLabel} Working Level
                      </label>
                      <select
                        id={`wl-${selectedChild.childId}-${subj.subjectCode}`}
                        value={subj.workingLevel}
                        disabled={isWorking}
                        onChange={(e) =>
                          void onManualWorkingLevel(
                            selectedChild.childId,
                            subj.subjectCode,
                            e.target.value as GradeLevel
                          )
                        }
                        className={`${styles.field} focus-ring`}
                      >
                        <option value="grade_1">Grade 1</option>
                        <option value="grade_2">Grade 2</option>
                        <option value="grade_3">Grade 3</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Revision Suggestions */}
            <div className={styles.panelCard}>
              <h3 className="font-heading text-h2 text-deep-purple">Revision Suggestions</h3>
              {selectedChild.revisionSuggestions.length === 0 ? (
                <p className="font-body text-body text-ink-soft">
                  No revision needed right now based on recent practice.
                </p>
              ) : (
                <div className="space-y-3">
                  {selectedChild.revisionSuggestions.map((s) => (
                    <div
                      key={s.suggestedObjectiveId}
                      className="p-4 bg-gold-tint border-2 border-gold rounded-md flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <h4 className="font-heading text-body text-deep-purple">{s.explanation}</h4>
                        <p className="font-body text-caption text-ink">
                          Focus: {s.suggestedObjectiveDescription}
                        </p>
                        <p className="font-body text-caption text-ink-soft">
                          Evidence: {s.evidence}
                        </p>
                      </div>
                      {s.suggestedLessonId && (
                        <Button
                          type="button"
                          variant="primary"
                          onClick={() =>
                            void onOpenLessonForChild(selectedChild.childId, s.suggestedLessonId)
                          }
                          icon={<ArrowRightIcon size={18} />}
                        >
                          Practise: {s.suggestedLessonTitle}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Strengths & Practise */}
            <div className={styles.panelCard}>
              <h3 className="font-heading text-h2 text-deep-purple">
                Learning Objectives &amp; Mastery
              </h3>
              {selectedChild.objectives.length === 0 ||
              selectedChild.objectives.every((o) => o.attemptsCount < 3) ? (
                <p className="font-body text-body text-ink-soft">
                  Once {selectedChild.firstName} completes at least 3 questions on an objective,
                  strengths and areas to practise will appear here.
                </p>
              ) : (
                <div className={styles.twoCol}>
                  <div className="space-y-2">
                    <h4 className="font-heading text-body text-deep-purple">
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
                          className="p-3 bg-forest-tint border-2 border-forest rounded-sm space-y-1"
                        >
                          <StatusBadge tone="success">Ready for more</StatusBadge>
                          <p className="font-body text-caption text-ink font-bold">
                            {obj.description}
                          </p>
                          <p className="font-body text-caption text-ink-soft">{obj.evidenceText}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <h4 className="font-heading text-body text-deep-purple">
                      Practise &amp; Still Learning (
                      {selectedChild.areasToPractise.length + selectedChild.stillLearning.length})
                    </h4>
                    {[...selectedChild.areasToPractise, ...selectedChild.stillLearning].map(
                      (obj) => (
                        <div
                          key={obj.objectiveId}
                          className="p-3 bg-cream border-2 border-lavender-border rounded-sm space-y-1"
                        >
                          <StatusBadge
                            tone={obj.masteryStatus === "needs_revision" ? "warning" : "lavender"}
                          >
                            {obj.masteryStatus === "needs_revision"
                              ? "Ready to practise"
                              : "Still learning"}
                          </StatusBadge>
                          <p className="font-body text-caption text-ink font-bold">
                            {obj.description}
                          </p>
                          <p className="font-body text-caption text-ink-soft">{obj.evidenceText}</p>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Recent Daily Activity */}
            <div className={styles.panelCard}>
              <h3 className="font-heading text-h2 text-deep-purple">Recent Learning Activity</h3>
              {selectedChild.recentActivity.length === 0 ? (
                <p className="font-body text-body text-ink-soft">
                  No completed activity recorded yet for {selectedChild.firstName}.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedChild.recentActivity.map((day) => (
                    <div
                      key={day.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 bg-cream border-2 border-lavender-border rounded-sm"
                    >
                      <strong className="font-heading text-body text-deep-purple">
                        {day.local_date}
                      </strong>
                      <span className="font-body text-caption text-ink-soft">
                        {day.lessons_completed} lesson(s) · {day.active_minutes} min active ·{" "}
                        {day.correct_count} of {day.questions_answered} answers correct
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Section 4: Achievements */}
        {selectedChild && (
          <section id="achievements" className={styles.section}>
            <div className={styles.sectionHeader}>
              <h2 className="font-heading text-h1 text-deep-purple">
                {selectedChild.firstName}&apos;s Achievements
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                <StarCounter count={selectedChild.starsTotal} size="large" />
                <StatusBadge tone="lavender">{selectedChild.pointsTotal} points</StatusBadge>
              </div>
            </div>

            <div className={styles.panelCard}>
              {selectedChild.badges.length === 0 && (
                <p className="font-body text-body text-ink-soft">
                  No badges earned yet. Completing lessons and practice sessions unlocks stickers
                  automatically.
                </p>
              )}
              <div className={styles.badgeGrid}>
                {BADGE_CATALOG.map((badge) => {
                  const earnedAt = earnedBadgeMap.get(badge.code);
                  const earned = Boolean(earnedAt);
                  return (
                    <div
                      key={badge.code}
                      className={`p-4 rounded-md border-2 space-y-2 ${
                        earned
                          ? "bg-forest-tint border-forest"
                          : "bg-cream border-lavender-border"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`w-12 h-12 rounded-full border-2 border-ink flex items-center justify-center shrink-0 ${
                            earned ? "bg-gold" : "bg-paper"
                          }`}
                        >
                          {earned ? (
                            <StarIcon size={24} className="fill-gold text-ink" />
                          ) : (
                            <LockIcon size={20} className="text-ink-soft" />
                          )}
                        </div>
                        <StatusBadge tone={earned ? "success" : "neutral"}>
                          {earned ? "Earned" : "Locked"}
                        </StatusBadge>
                      </div>
                      <h3 className="font-heading text-body text-deep-purple">{badge.title}</h3>
                      <p className="font-body text-caption text-ink-soft">{badge.description}</p>
                      <p className="font-heading text-caption text-ink">
                        +{badge.bonusPoints} bonus pts
                        {earnedAt ? ` · ${new Date(earnedAt).toLocaleDateString()}` : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Section 5: Parental Controls & Settings */}
        <section id="settings" className={styles.section}>
          <h2 className="font-heading text-h1 text-deep-purple">Settings &amp; Parental Controls</h2>

          <div className={styles.twoCol}>
            {/* Consent Status */}
            <div className={styles.panelCard}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-heading text-h2 text-deep-purple">Parental Consent</h3>
                <StatusBadge tone={hasConsent ? "success" : "warning"}>
                  {hasConsent ? "Active" : "Required"}
                </StatusBadge>
              </div>
              <p className="font-body text-body text-ink-soft">
                {hasConsent
                  ? `Parental consent is recorded (version ${consentVersion ?? "current"}). Child profiles require active consent before creation.`
                  : "Consent has not been recorded yet. Complete consent to add child profiles."}
              </p>
              <ButtonLink href="/onboarding/consent" variant="secondary" icon={<LockIcon size={18} />}>
                {hasConsent ? "Review Consent Terms" : "Complete Consent"}
              </ButtonLink>
            </div>

            {/* Account & Child Limit Settings */}
            <div className={styles.panelCard}>
              <h3 className="font-heading text-h2 text-deep-purple">
                Time Zone &amp; Daily Limit
              </h3>
              <form onSubmit={handleSettingsSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="parent-timezone"
                    className="block font-heading text-caption uppercase text-ink mb-1"
                  >
                    Parent Time Zone
                  </label>
                  <select
                    id="parent-timezone"
                    value={tzDraft}
                    onChange={(e) => setTzDraft(e.target.value)}
                    className={`${styles.field} focus-ring`}
                  >
                    {SUPPORTED_IANA_TIMEZONES.map((tz) => (
                      <option key={tz.zone} value={tz.zone}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedChild && (
                  <div>
                    <label
                      htmlFor="child-daily-limit"
                      className="block font-heading text-caption uppercase text-ink mb-1"
                    >
                      {selectedChild.firstName}&apos;s Daily Limit (Minutes)
                    </label>
                    <input
                      id="child-daily-limit"
                      type="number"
                      min={1}
                      max={120}
                      value={limitDraft}
                      onChange={(e) => setLimitDraft(e.target.value)}
                      className={`${styles.field} focus-ring`}
                    />
                  </div>
                )}

                <Button type="submit" variant="primary" disabled={isWorking}>
                  Save Settings
                </Button>
              </form>
            </div>
          </div>

          {selectedChild && (
            <div className={styles.panelCard}>
              <h3 className="font-heading text-h2 text-deep-purple">Data &amp; Privacy Control</h3>
              <p className="font-body text-caption text-ink-soft max-w-[65ch]">
                Permanently remove {selectedChild.firstName}&apos;s profile along with their
                learning history, summaries, rewards, and proposals. Other children in your family
                are not affected.
              </p>
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isWorking}
                  onClick={() => {
                    setDeleteTargetChild(selectedChild);
                    setDeleteConfirmText("");
                    setDeletePassword("");
                    setDeleteError("");
                  }}
                >
                  Delete {selectedChild.firstName}&apos;s Profile &amp; Data
                </Button>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Add / Edit Child Modal */}
      <ChildFormModal
        isOpen={isChildModalOpen}
        initialChild={editingChild}
        onClose={() => {
          setIsChildModalOpen(false);
          setEditingChild(null);
        }}
        onSave={async (data) => {
          await onSaveChild(editingChild?.id ?? null, data);
        }}
      />

      {/* Delete Confirmation Modal */}
      {deleteTargetChild && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60"
          ref={deleteDialogRef}
          onKeyDown={onDeleteDialogKeyDown}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-child-title"
          aria-busy={isDeleting}
        >
          <Card variant="paper" isParentMode className="w-full max-w-md max-h-[92vh] overflow-y-auto space-y-4">
            <h2 id="delete-child-title" className="font-heading text-h2 text-deep-purple">
              Delete {deleteTargetChild.firstName}&apos;s Data?
            </h2>
            <p className="font-body text-body text-ink">
              This permanently deletes <strong>{deleteTargetChild.firstName}</strong> and all of
              their learning history. Type <strong>{deleteTargetChild.firstName}</strong> below to
              confirm, then enter your parent account password.
            </p>
            {isPreviewMode && (
              <p className="p-3 rounded-sm bg-gold-tint border-2 border-gold font-body text-caption text-ink">
                Preview mode: this removes the synthetic profile from local preview state only — no
                database data is affected. Use preview-demo, never a real password.
              </p>
            )}
            <form onSubmit={handleConfirmDelete} className="space-y-3">
              <input
                type="text"
                aria-label="Type child first name to confirm deletion"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={deleteTargetChild.firstName}
                disabled={isDeleting}
                className={`${styles.field} focus-ring`}
              />
              <label htmlFor="delete-parent-password" className="block font-body text-body font-bold text-ink">
                {isPreviewMode ? "Preview password" : "Parent account password"}
              </label>
              <input
                id="delete-parent-password"
                type="password"
                autoComplete="off"
                maxLength={MAX_PASSWORD_LENGTH}
                value={deletePassword}
                onChange={(e) => { setDeletePassword(e.target.value); setDeleteError(""); }}
                disabled={isDeleting}
                className={`${styles.field} focus-ring`}
              />
              {deleteError && <FeedbackBanner variant="try_again" message={deleteError} />}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  aria-busy={isDeleting}
                  disabled={
                    isWorking ||
                    isDeleting ||
                    !deletePassword.length ||
                    deleteConfirmText.trim() !== deleteTargetChild.firstName.trim()
                  }
                >
                  {isDeleting ? "Deleting..." : "Confirm Permanent Delete"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isDeleting}
                  data-dialog-cancel
                  onClick={closeDeleteDialog}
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
