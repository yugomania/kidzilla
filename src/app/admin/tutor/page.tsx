"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, EmptyState, FeedbackBanner } from "@/components/design";
import { ArrowLeftIcon, RefreshIcon } from "@/components/icons";
import type {
  AIProviderId,
  AITaskType,
  TutorFlagRow,
  TutorMessageRow,
  TutorSessionRow,
  UsageCostRow,
} from "@/types/database.types";

interface ActiveProviderSummary {
  provider: AIProviderId;
  model: string;
  allowChildTraffic: boolean;
  devOnly: boolean;
}

interface FlaggedMessageView extends TutorMessageRow {
  provider: string;
  model: string;
  prompt_version: string;
  lesson_title: string;
}

interface SessionView extends TutorSessionRow {
  lesson_title: string;
}

interface AdminTutorResponse {
  activeProviders: Record<AITaskType, ActiveProviderSummary>;
  todayDateUtc: string;
  todayUsageCosts: UsageCostRow[];
  flaggedMessages: FlaggedMessageView[];
  recentFlags: TutorFlagRow[];
  recentSessions: SessionView[];
}

export default function AdminTutorPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminTutorResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMonitor = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    setData(null);
    try {
      const res = await fetch("/api/admin/tutor", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/auth/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/family");
        return;
      }
      const json = (await res.json()) as AdminTutorResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to load tutor monitor.");
        return;
      }
      setData(json);
    } catch {
      setErrorMsg("Unable to load tutor gateway metrics.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadMonitor();
  }, [loadMonitor]);

  const handleRunPurge = async () => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/tutor/purge", { method: "POST" });
      const json = (await res.json()) as {
        purgedCount?: number;
        purgedFlagsCount?: number;
        cutoffIso?: string;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(json.error ?? "Retention purge failed.");
      } else {
        setNoticeMsg(
          `Purged ${json.purgedCount ?? 0} message content row(s) older than 90 days and ${json.purgedFlagsCount ?? 0} flag row(s) older than 12 months (cost totals preserved).`
        );
        await loadMonitor();
      }
    } catch {
      setErrorMsg("Network error while running 90-day purge.");
    } finally {
      setIsWorking(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Loading Admin Tutor Monitor...
      </div>
    );
  }

  if (!data) {
    return <div className="p-6"><EmptyState title="Tutor monitor unavailable" description={errorMsg ?? "Please reload the tutor monitor."} actionLabel="Try Again" onAction={() => void loadMonitor()} /></div>;
  }

  return (
    <div className="flex flex-col flex-1 p-6 bg-cream min-h-screen space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-ink/20">
        <div>
          <h1 className="font-heading text-h1 text-ink">Admin Tutor Gateway Monitor</h1>
          <p className="font-body text-caption text-ink-soft">
            Safety flags, session audit logs, daily costs, and active AI providers (admin only).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={isWorking}
            onClick={handleRunPurge}
            icon={<RefreshIcon size={18} />}
          >
            Run 90-Day Purge
          </Button>
          <Link href="/admin/questions">
            <Button type="button" variant="secondary">
              Questions Queue
            </Button>
          </Link>
          <Link href="/admin/content">
            <Button type="button" variant="secondary">
              Content Queue
            </Button>
          </Link>
          <Link href="/family">
            <Button type="button" variant="secondary" icon={<ArrowLeftIcon size={18} />}>
              Family Hub
            </Button>
          </Link>
        </div>
      </header>

      {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}
      {noticeMsg && <FeedbackBanner variant="correct" message={noticeMsg} />}

      {data && (
        <>
          {/* Flagged Messages First */}
          <Card variant="sun-tint" isParentMode className="space-y-4">
            <h2 className="font-heading text-h2 text-ink">
              Flagged Messages ({data.flaggedMessages.length})
            </h2>
            {data.flaggedMessages.length === 0 ? (
              <p className="font-body text-body text-ink-soft">
                No flagged tutor messages recorded yet.
              </p>
            ) : (
              <div className="space-y-3">
                {data.flaggedMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="p-4 bg-paper border-2 border-ink rounded-sm space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-block px-2.5 py-0.5 bg-tangerine border-2 border-ink rounded-full font-heading text-caption text-ink">
                        {msg.flag_reason ?? "flagged"} • {msg.role}
                      </span>
                      <span className="font-body text-caption text-ink-soft">
                        {new Date(msg.created_at).toLocaleString()} • {msg.provider} ({msg.prompt_version})
                      </span>
                    </div>
                    <p className="font-body text-caption text-ink-soft">
                      Lesson: {msg.lesson_title}
                    </p>
                    <p className="font-body text-body text-ink">
                      {msg.content ?? "[Content purged after 90-day retention window]"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Active Providers & Today Usage Costs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card variant="paper" isParentMode className="space-y-3">
              <h2 className="font-heading text-h2 text-ink">Active Provider Per Task</h2>
              <div className="space-y-2">
                {(["tutor", "scoring", "generation"] as AITaskType[]).map((task) => {
                  const cfg = data.activeProviders[task];
                  return (
                    <div
                      key={task}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 bg-cream border-2 border-ink rounded-sm"
                    >
                      <div>
                        <strong className="font-heading text-body text-ink uppercase">
                          {task}
                        </strong>
                        <p className="font-body text-caption text-ink-soft">
                          {cfg.provider} • {cfg.model}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 border-2 border-ink rounded-full font-heading text-caption text-ink ${
                          cfg.allowChildTraffic ? "bg-leaf" : "bg-sun-tint"
                        }`}
                      >
                        {cfg.allowChildTraffic ? "Child Traffic Allowed" : "Dev / Non-Child Only"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card variant="paper" isParentMode className="space-y-3">
              <h2 className="font-heading text-h2 text-ink">
                Today&apos;s Requests &amp; Cost ({data.todayDateUtc} UTC)
              </h2>
              {data.todayUsageCosts.length === 0 ? (
                <p className="font-body text-body text-ink-soft">
                  No AI requests logged today yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.todayUsageCosts.map((row) => (
                    <div
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 bg-cream border-2 border-ink rounded-sm"
                    >
                      <div>
                        <strong className="font-heading text-body text-ink">
                          {row.provider} ({row.task})
                        </strong>
                        <p className="font-body text-caption text-ink-soft">
                          {row.requests} request(s) • {row.tokens} tokens
                        </p>
                      </div>
                      <span className="font-heading text-body text-ink">
                        \${Number(row.cost).toFixed(4)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Recent Tutor Sessions */}
          <Card variant="paper" isParentMode className="space-y-3">
            <h2 className="font-heading text-h2 text-ink">
              Recent Sessions ({data.recentSessions.length})
            </h2>
            {data.recentSessions.length === 0 ? (
              <p className="font-body text-body text-ink-soft">No tutor sessions recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {data.recentSessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 bg-cream border-2 border-ink rounded-sm"
                  >
                    <div>
                      <strong className="font-heading text-body text-ink">
                        {sess.lesson_title}
                      </strong>
                      <p className="font-body text-caption text-ink-soft">
                        {sess.provider} / {sess.model} • {sess.prompt_version} •{" "}
                        {sess.pseudonymous_session_id}
                      </p>
                    </div>
                    <span className="font-body text-caption text-ink-soft">
                      {new Date(sess.started_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
