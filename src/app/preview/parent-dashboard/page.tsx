"use client";

import React, { useState } from "react";
import Link from "next/link";
import styles from "@/app/dashboard/dashboard.module.css";
import { AVATAR_PALETTE_OPTIONS, Button, Card, FeedbackBanner } from "@/components/design";
import { ArrowLeftIcon, CheckIcon, CloseIcon } from "@/components/icons";
import { PREVIEW_CHILDREN, PREVIEW_DASHBOARD_METRICS, PREVIEW_PARENT } from "../fixtures";

export default function PreviewParentDashboardPage() {
  const [selectedId, setSelectedId] = useState(PREVIEW_CHILDREN[0].id);
  const [proposalAction, setProposalAction] = useState<string | null>(null);

  const selectedChild =
    PREVIEW_CHILDREN.find((c) => c.id === selectedId) ?? PREVIEW_CHILDREN[0];
  const metrics =
    PREVIEW_DASHBOARD_METRICS[selectedChild.id as keyof typeof PREVIEW_DASHBOARD_METRICS];

  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>Kidzilla</div>
        <nav className={styles.nav} aria-label="Parent dashboard navigation">
          <Link href="/preview/parent-dashboard" aria-current="page">
            Overview
          </Link>
          <Link href="/preview/family">Family & Consent</Link>
          <Link href="/preview/child-home">Child View</Link>
          <Link href="/preview/admin">Admin Preview</Link>
          <Link href="/preview">All Previews</Link>
        </nav>
      </aside>

      <main className={styles.main}>
        <header className={styles.header}>
          <div>
            <h1 className="font-heading text-h1 text-ink">Parent Progress Dashboard</h1>
            <p className="font-body text-body text-ink-soft">
              {PREVIEW_PARENT.email} · Timezone: {PREVIEW_PARENT.timezone}
            </p>
          </div>
          <Link href="/preview">
            <Button variant="secondary" icon={<ArrowLeftIcon size={18} />}>
              Preview Index
            </Button>
          </Link>
        </header>

        <div className="flex flex-wrap gap-3" role="tablist" aria-label="Select learner">
          {PREVIEW_CHILDREN.map((child) => {
            const avatarOpt =
              AVATAR_PALETTE_OPTIONS.find((a) => a.id === child.avatar) ?? AVATAR_PALETTE_OPTIONS[0];
            const active = child.id === selectedId;
            return (
              <button
                key={child.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedId(child.id);
                  setProposalAction(null);
                }}
                className={`min-h-[56px] px-4 py-2 rounded-md border-2 flex items-center gap-3 font-heading text-button focus-ring cursor-pointer ${
                  active ? styles.selected : styles.unselected
                }`}
              >
                {avatarOpt.svg(active)}
                <span>{child.firstName}</span>
              </button>
            );
          })}
        </div>

        <section className={styles.metrics} aria-label="Learning metrics">
          <div className={styles.metric}>
            <span className="font-heading text-caption text-ink-soft">Lessons Completed</span>
            <span className="font-heading text-display text-ink">{metrics.lessonsCompleted}</span>
          </div>
          <div className={styles.metric}>
            <span className="font-heading text-caption text-ink-soft">Active Time Today</span>
            <span className="font-heading text-display text-ink">
              {metrics.activeMinutesToday}m / {selectedChild.dailyTimeLimitMinutes}m
            </span>
          </div>
          <div className={styles.metric}>
            <span className="font-heading text-caption text-ink-soft">Recent Accuracy</span>
            <span className="font-heading text-display text-ink">{metrics.recentAccuracy}%</span>
          </div>
        </section>

        {metrics.proposal && !proposalAction && (
          <Card variant="sun-tint" isParentMode className="space-y-3">
            <h2 className="font-heading text-h2 text-ink">Suggested Working-Level Update</h2>
            <p className="font-body text-body text-ink">
              <strong>{selectedChild.firstName}</strong> — {metrics.proposal.subject}:{" "}
              {metrics.proposal.fromLevel} → {metrics.proposal.toLevel}
            </p>
            <p className="font-body text-caption text-ink-soft">{metrics.proposal.reason}</p>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="primary"
                icon={<CheckIcon size={18} />}
                onClick={() => setProposalAction("Accepted in preview state only.")}
              >
                Accept Level Update
              </Button>
              <Button
                variant="secondary"
                icon={<CloseIcon size={18} />}
                onClick={() => setProposalAction("Dismissed in preview state only.")}
              >
                Not Now
              </Button>
            </div>
          </Card>
        )}

        {proposalAction && <FeedbackBanner variant="correct" message={proposalAction} />}

        <section className={styles.card}>
          <h2 className="font-heading text-h2 text-ink">Objective Mastery</h2>
          <div className="space-y-3">
            {metrics.objectives.map((obj) => (
              <div
                key={obj.title}
                className="p-3 rounded-sm border-2 border-ink bg-cream flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-heading text-caption text-ink-soft">{obj.subject}</span>
                  <p className="font-heading text-body text-ink">{obj.title}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-body text-body text-ink">{obj.accuracy}%</span>
                  <span
                    className={`px-3 py-1 rounded-full border-2 border-ink font-heading text-caption ${
                      obj.status === "secure"
                        ? "bg-leaf"
                        : obj.status === "needs_revision"
                          ? "bg-tangerine"
                          : "bg-sun-tint"
                    }`}
                  >
                    {obj.status.replace("_", " ")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
