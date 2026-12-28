"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card } from "@/components/design";
import { ArrowLeftIcon, CheckIcon } from "@/components/icons";
import { PREVIEW_ADMIN_QUEUE } from "../fixtures";

type AdminTab = "content" | "questions" | "tutor";

export default function PreviewAdminPage() {
  const [tab, setTab] = useState<AdminTab>("content");
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    if (requested === "content" || requested === "questions" || requested === "tutor") setTab(requested);
  }, []);

  return (
    <main className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-ink/20">
        <div>
          <h1 className="font-heading text-h1 text-ink">Admin Review Consoles (Preview)</h1>
          <p className="font-body text-body text-ink-soft">
            Synthetic read-only preview of Content Queue, Question Bank Review, and Tutor Monitor.
          </p>
        </div>
        <Link href="/preview">
          <Button variant="secondary" icon={<ArrowLeftIcon size={18} />}>
            Preview Index
          </Button>
        </Link>
      </header>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Admin consoles">
        <Button aria-pressed={tab === "content"} variant={tab === "content" ? "primary" : "secondary"} onClick={() => setTab("content")}>
          Content Queue
        </Button>
        <Button aria-pressed={tab === "questions"} variant={tab === "questions" ? "primary" : "secondary"} onClick={() => setTab("questions")}>
          Question Review
        </Button>
        <Button aria-pressed={tab === "tutor"} variant={tab === "tutor" ? "primary" : "secondary"} onClick={() => setTab("tutor")}>
          Tutor Monitor
        </Button>
      </div>

      {tab === "content" && (
        <div className="space-y-4">
          <Card variant="paper" isParentMode className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-h2 text-ink">YouTube API Daily Quota</h2>
              <p className="font-body text-caption text-ink-soft">
                Date: {PREVIEW_ADMIN_QUEUE.quota.date} (Pacific Time reset)
              </p>
            </div>
            <p className="font-heading text-h2 text-ink">
              {PREVIEW_ADMIN_QUEUE.quota.unitsUsed} / {PREVIEW_ADMIN_QUEUE.quota.limit} units
            </p>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {PREVIEW_ADMIN_QUEUE.videoCandidates.map((vc) => (
              <Card key={vc.id} variant="paper" isParentMode className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-heading text-caption px-2.5 py-0.5 rounded-full border-2 border-ink bg-sun-tint">
                    {vc.status}
                  </span>
                  <span className="font-body text-caption text-ink-soft">
                    Score: {vc.score} · {vc.duration}
                  </span>
                </div>
                <h3 className="font-heading text-h2 text-ink">{vc.title}</h3>
                <p className="font-body text-caption text-ink-soft">
                  Lesson: {vc.lessonTitle} · Channel: {vc.channel}
                </p>
                <div className="flex flex-wrap gap-2 text-caption font-heading">
                  <span className="px-2 py-0.5 rounded-full border-2 border-ink bg-leaf">
                    Made for Kids: {vc.madeForKids ? "Yes" : "No"}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border-2 border-ink ${
                      vc.captions ? "bg-teal-tint" : "bg-tangerine"
                    }`}
                  >
                    Captions: {vc.captions ? "Yes" : "Missing"}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === "questions" && (
        <div className="space-y-3">
          {PREVIEW_ADMIN_QUEUE.questions.map((q) => (
            <Card key={q.id} variant="paper" isParentMode className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-heading text-caption text-ink-soft">
                  {q.lessonTitle} · {q.type.replace("_", " ")} · source: {q.source}
                </p>
                <h3 className="font-heading text-h2 text-ink">{q.prompt}</h3>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border-2 border-ink font-heading text-caption ${
                  q.status === "approved" ? "bg-leaf" : "bg-sun-tint"
                }`}
              >
                {q.status === "approved" && <CheckIcon size={16} />}
                {q.status}
              </span>
            </Card>
          ))}
        </div>
      )}

      {tab === "tutor" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card variant="paper" isParentMode>
              <p className="font-heading text-caption text-ink-soft">Active Provider</p>
              <p className="font-heading text-h1 text-ink">
                {PREVIEW_ADMIN_QUEUE.tutorMonitor.activeProvider}
              </p>
            </Card>
            <Card variant="paper" isParentMode>
              <p className="font-heading text-caption text-ink-soft">Sessions Today</p>
              <p className="font-heading text-h1 text-ink">
                {PREVIEW_ADMIN_QUEUE.tutorMonitor.sessionsToday}
              </p>
            </Card>
            <Card variant="paper" isParentMode>
              <p className="font-heading text-caption text-ink-soft">Estimated Spend (USD)</p>
              <p className="font-heading text-h1 text-ink">
                ${PREVIEW_ADMIN_QUEUE.tutorMonitor.estimatedCostUsd}
              </p>
            </Card>
          </div>
          <Card variant="paper" isParentMode className="space-y-2">
            <h2 className="font-heading text-h2 text-ink">Safety Flags (Synthetic)</h2>
            {PREVIEW_ADMIN_QUEUE.tutorMonitor.flags.map((flag) => (
              <div key={flag.id} className="p-3 rounded-sm border-2 border-ink bg-cream flex flex-wrap justify-between gap-2">
                <span className="font-heading text-body text-ink">{flag.lessonTitle}</span>
                <span className="font-body text-caption text-ink-soft">
                  {flag.reason} · {flag.source}
                </span>
              </div>
            ))}
          </Card>
        </div>
      )}
    </main>
  );
}
