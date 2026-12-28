"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, EmptyState, FeedbackBanner } from "@/components/design";
import {
  ArrowLeftIcon,
  CheckIcon,
  CloseIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
} from "@/components/icons";
import type {
  TrustedChannelRow,
  VideoCandidateRow,
  VideoCandidateStatus,
} from "@/types/database.types";

interface QueueLesson {
  id: string;
  topic_id: string;
  title: string;
  order_index: number;
  is_sample: boolean;
}

interface QueueResource {
  id: string;
  lesson_id: string;
  primary_youtube_id: string;
  fallback_youtube_id: string | null;
  duration_seconds: number;
  status: string;
  rank: number;
  candidate_id: string | null;
  isPlaceholder?: boolean;
}

interface QueueResponse {
  quota: { date: string; unitsUsed: number; limit: number; remaining: number };
  lessons: QueueLesson[];
  candidates: VideoCandidateRow[];
  resources: QueueResource[];
  trustedChannels: TrustedChannelRow[];
}

const STATUS_SORT_ORDER: Record<VideoCandidateStatus, number> = {
  stale: 0,
  in_review: 1,
  approved: 2,
  discovered: 3,
  rejected: 4,
};

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `${mins}m ${rem.toString().padStart(2, "0")}s`;
}

export default function AdminContentQueuePage() {
  const router = useRouter();
  const initialFilterApplied = useRef(false);
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [selectedLessonFilter, setSelectedLessonFilter] = useState<string>("all");
  const [manualLessonId, setManualLessonId] = useState<string>("");
  const [manualYoutubeInput, setManualYoutubeInput] = useState<string>("");
  const [channelInput, setChannelInput] = useState<string>("");
  const [channelTitle, setChannelTitle] = useState<string>("");
  const [channelNotes, setChannelNotes] = useState<string>("");
  const [previewCandidateId, setPreviewCandidateId] = useState<string | null>(null);
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    setQueue(null);
    try {
      const res = await fetch("/api/admin/content/queue", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/auth/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/family");
        return;
      }
      const data = (await res.json()) as QueueResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error ?? "Failed to load content queue.");
        return;
      }
      setQueue(data);
      if (!initialFilterApplied.current) {
        initialFilterApplied.current = true;
        const requested = new URLSearchParams(window.location.search).get("lesson");
        const lesson = data.lessons.find(item => item.id === requested);
        if (lesson) {
          setSelectedLessonFilter(lesson.id);
          setManualLessonId(lesson.id);
        } else {
          setManualLessonId(previous => previous || data.lessons[0]?.id || "");
        }
      }
    } catch {
      setErrorMsg("Unable to load admin review queue.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const lessonTitleMap = useMemo(() => {
    return new Map((queue?.lessons ?? []).map((l) => [l.id, l.title]));
  }, [queue]);

  const trustedChannelIdSet = useMemo(() => {
    return new Set(
      (queue?.trustedChannels ?? [])
        .filter((c) => c.is_active)
        .map((c) => c.channel_id)
    );
  }, [queue]);

  const sortedCandidates = useMemo(() => {
    const base = (queue?.candidates ?? []).filter((c) =>
      selectedLessonFilter === "all" ? true : c.lesson_id === selectedLessonFilter
    );

    return [...base].sort((a, b) => {
      const statusDiff = STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
      if (statusDiff !== 0) return statusDiff;
      if (a.status === "approved" && b.status === "approved") {
        return (a.rank ?? 99) - (b.rank ?? 99);
      }
      return b.last_refreshed_at.localeCompare(a.last_refreshed_at);
    });
  }, [queue, selectedLessonFilter]);

  const staleCount = useMemo(
    () => (queue?.candidates ?? []).filter((c) => c.status === "stale").length,
    [queue]
  );

  const placeholderResources = useMemo(
    () =>
      (queue?.resources ?? []).filter(
        (r) =>
          r.isPlaceholder &&
          (selectedLessonFilter === "all" || r.lesson_id === selectedLessonFilter)
      ),
    [queue, selectedLessonFilter]
  );

  const handleRunDiscovery = async (targetLessonId?: string) => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/content/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          targetLessonId ? { lessonIds: [targetLessonId] } : {}
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Discovery job failed.");
      } else {
        setNoticeMsg(
          `Discovery checked ${data.lessonsChecked} lesson(s), saved ${data.candidatesSaved} candidate(s), used ${data.unitsSpent} quota unit(s).`
        );
        await loadQueue();
      }
    } catch {
      setErrorMsg("Failed to run discovery job.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleRunRevalidation = async () => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/content/revalidate", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Re-validation failed.");
      } else {
        setNoticeMsg(
          `Re-validated ${data.checkedCount} approved video(s); marked ${data.markedStaleCount} stale (${data.unitsSpent} unit(s) used).`
        );
        await loadQueue();
      }
    } catch {
      setErrorMsg("Failed to run re-validation job.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleRebuildProjections = async () => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/projections/rebuild", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Projection rebuild failed.");
      } else {
        setNoticeMsg(
          `Rebuilt dashboard summaries for ${data.childrenProcessed} child(ren) (${data.dailyRowsUpserted} daily, ${data.objectiveRowsUpserted} objective).`
        );
      }
    } catch {
      setErrorMsg("Failed to rebuild dashboard summaries.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleAddManualCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualLessonId || !manualYoutubeInput.trim()) return;
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/content/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonId: manualLessonId,
          youtubeInput: manualYoutubeInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Could not validate YouTube link.");
      } else {
        setManualYoutubeInput("");
        const passed = Boolean(data.filterResult?.passed);
        setNoticeMsg(
          passed
            ? "Manual video validated and added to review queue."
            : `Video added as rejected: ${data.filterResult?.reason ?? "Failed filters"}`
        );
        await loadQueue();
      }
    } catch {
      setErrorMsg("Failed to add manual candidate.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleReviewAction = async (
    payload:
      | { action: "approve"; candidateId: string }
      | { action: "reject"; candidateId: string; reason: string }
      | { action: "reorder"; lessonId: string; orderedCandidateIds: string[] }
  ) => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/content/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Review update failed.");
      } else {
        setNoticeMsg("Review queue updated.");
        await loadQueue();
      }
    } catch {
      setErrorMsg("Failed to update candidate.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleMoveCandidate = async (candidate: VideoCandidateRow, direction: -1 | 1) => {
    const lessonApproved = (queue?.candidates ?? [])
      .filter((c) => c.lesson_id === candidate.lesson_id && c.status === "approved")
      .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));

    const idx = lessonApproved.findIndex((c) => c.id === candidate.id);
    const swapIdx = idx + direction;
    if (idx === -1 || swapIdx < 0 || swapIdx >= lessonApproved.length) return;

    const reordered = [...lessonApproved];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    await handleReviewAction({
      action: "reorder",
      lessonId: candidate.lesson_id,
      orderedCandidateIds: reordered.map((c) => c.id),
    });
  };

  const handleAddTrustedChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channelInput.trim() || !channelTitle.trim()) return;
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/content/channels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelInput: channelInput.trim(),
          channelTitle: channelTitle.trim(),
          notes: channelNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Could not add trusted channel.");
      } else {
        setChannelInput("");
        setChannelTitle("");
        setChannelNotes("");
        setNoticeMsg("Trusted channel saved.");
        await loadQueue();
      }
    } catch {
      setErrorMsg("Failed to save trusted channel.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleRemoveTrustedChannel = async (id: string) => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/admin/content/channels?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        setErrorMsg(data.error ?? "Could not remove channel.");
      } else {
        setNoticeMsg("Trusted channel removed.");
        await loadQueue();
      }
    } catch {
      setErrorMsg("Failed to remove channel.");
    } finally {
      setIsWorking(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Loading Admin Content Queue...
      </div>
    );
  }

  if (!queue) {
    return <div className="p-6"><EmptyState title="Content queue unavailable" description={errorMsg ?? "Please reload the content queue."} actionLabel="Try Again" onAction={() => void loadQueue()} /></div>;
  }

  return (
    <div className="flex flex-col flex-1 p-6 bg-cream min-h-screen space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-ink/20">
        <div>
          <h1 className="font-heading text-h1 text-ink">Admin Content Queue</h1>
          <p className="font-body text-caption text-ink-soft">
            YouTube discovery, candidate review, ranking, and trusted channels
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/admin/questions">
            <Button type="button" variant="secondary">
              Question Queue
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

      {staleCount > 0 && (
        <div className="p-4 bg-tangerine border-2 border-ink rounded-sm font-body text-body text-ink">
          <strong>{staleCount} stale video(s)</strong> need review at the top of the queue.
        </div>
      )}

      {/* Quota & Pipeline Jobs */}
      <Card variant="paper" isParentMode className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-h2 text-ink">YouTube Quota &amp; Jobs</h2>
            <p className="font-body text-caption text-ink-soft">
              Used today ({queue?.quota.date} PT):{" "}
              <strong>
                {queue?.quota.unitsUsed ?? 0} / {queue?.quota.limit ?? 8000}
              </strong>{" "}
              units ({queue?.quota.remaining ?? 8000} remaining)
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="primary"
              disabled={isWorking}
              onClick={() => handleRunDiscovery(selectedLessonFilter === "all" ? undefined : selectedLessonFilter)}
              icon={<PlayIcon size={18} />}
            >
              {selectedLessonFilter === "all" ? "Run Discovery Job" : "Discover for Selected Lesson"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={isWorking}
              onClick={handleRunRevalidation}
              icon={<RefreshIcon size={18} />}
            >
              Re-validate Approved
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={isWorking}
              onClick={handleRebuildProjections}
              icon={<RefreshIcon size={18} />}
            >
              Rebuild Dashboard Summaries
            </Button>
          </div>
        </div>
      </Card>

      {/* Manual Paste YouTube Link / ID */}
      <Card variant="paper" isParentMode className="space-y-4">
        <h2 className="font-heading text-h2 text-ink">Add Manual Video Candidate</h2>
        <form onSubmit={handleAddManualCandidate} className="space-y-3">
          <div>
            <label
              htmlFor="manual-lesson"
              className="block font-heading text-caption uppercase text-ink mb-1"
            >
              Lesson
            </label>
            <select
              id="manual-lesson"
              value={manualLessonId}
              onChange={(e) => setManualLessonId(e.target.value)}
              className="w-full px-3 py-2.5 bg-cream border-2 border-ink rounded-sm font-body text-body text-ink min-h-[48px] focus-ring"
            >
              {(queue?.lessons ?? []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manual-yt-input"
              className="block font-heading text-caption uppercase text-ink mb-1"
            >
              Paste YouTube URL or 11-character Video ID
            </label>
            <input
              id="manual-yt-input"
              type="text"
              value={manualYoutubeInput}
              onChange={(e) => setManualYoutubeInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=... or dQw4w9WgXcQ"
              required
              className="w-full px-4 py-2.5 bg-cream border-2 border-ink rounded-sm font-body text-body text-ink min-h-[48px] focus-ring"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="primary"
              disabled={isWorking}
              icon={<PlusIcon size={18} />}
            >
              Validate &amp; Add Candidate
            </Button>
            {manualLessonId && (
              <Button
                type="button"
                variant="secondary"
                disabled={isWorking}
                onClick={() => handleRunDiscovery(manualLessonId)}
              >
                Discover for Selected Lesson
              </Button>
            )}
          </div>
        </form>
      </Card>

      {/* Review Queue Filter & Candidates */}
      <section aria-label="Review queue" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-h2 text-ink">
            Candidate Queue ({sortedCandidates.length})
          </h2>

          <select
            aria-label="Filter candidates by lesson"
            value={selectedLessonFilter}
            onChange={(e) => setSelectedLessonFilter(e.target.value)}
            className="px-3 py-2 bg-paper border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
          >
            <option value="all">All Lessons</option>
            {(queue?.lessons ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </div>

        {placeholderResources.length > 0 && (
          <Card variant="sun-tint" isParentMode className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-h2 text-ink">
                  Seeded Placeholder Videos ({placeholderResources.length})
                </h2>
                <p className="font-body text-caption text-ink-soft">
                  These sample lessons currently use seeded placeholder YouTube IDs. Replace them
                  with vetted videos before pilot launch.
                </p>
              </div>
              <span className="px-2.5 py-0.5 bg-tangerine border-2 border-ink rounded-full font-heading text-caption text-ink">
                PLACEHOLDER, replace me
              </span>
            </div>

            <div className="space-y-2">
              {placeholderResources.map((resRow) => {
                const lessonTitle = lessonTitleMap.get(resRow.lesson_id) ?? "Lesson";
                return (
                  <div
                    key={resRow.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 bg-paper border-2 border-ink rounded-sm"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 bg-tangerine border-2 border-ink rounded-full font-heading text-caption text-ink">
                          PLACEHOLDER, replace me
                        </span>
                        <strong className="font-heading text-body text-ink">{lessonTitle}</strong>
                      </div>
                      <p className="font-body text-caption text-ink-soft">
                        Primary ID: <code>{resRow.primary_youtube_id}</code>
                        {resRow.fallback_youtube_id ? (
                          <>
                            {" "}
                            • Backup ID: <code>{resRow.fallback_youtube_id}</code>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={isWorking}
                        onClick={() => handleRunDiscovery(resRow.lesson_id)}
                      >
                        Discover Replacement
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setManualLessonId(resRow.lesson_id)}
                      >
                        Select for Manual Paste
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {sortedCandidates.length === 0 ? (
          <Card variant="paper" isParentMode>
            <p className="font-body text-body text-ink-soft">
              No video candidates yet. Run the discovery job or paste a YouTube link above.
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {sortedCandidates.map((candidate) => {
              const lessonTitle = lessonTitleMap.get(candidate.lesson_id) ?? "Lesson";
              const isTrusted = trustedChannelIdSet.has(candidate.channel_id);
              const isPreviewing = previewCandidateId === candidate.id;
              const rejectReason = rejectDrafts[candidate.id] ?? "";

              return (
                <Card key={candidate.id} variant="paper" isParentMode className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap gap-2">
                        <span
                          className={`px-2.5 py-0.5 border-2 border-ink rounded-full font-heading text-caption ${
                            candidate.status === "stale"
                              ? "bg-tangerine"
                              : candidate.status === "approved"
                                ? "bg-leaf"
                                : candidate.status === "rejected"
                                  ? "bg-coral-tint"
                                  : "bg-sun-tint"
                          }`}
                        >
                          {candidate.status.toUpperCase()}
                        </span>

                        {candidate.status === "approved" && candidate.rank && (
                          <span className="px-2.5 py-0.5 bg-sun border-2 border-ink rounded-full font-heading text-caption">
                            {candidate.rank === 1 ? "Primary (#1)" : `Backup (#${candidate.rank})`}
                          </span>
                        )}

                        {isTrusted && (
                          <span className="px-2.5 py-0.5 bg-teal-tint border-2 border-ink rounded-full font-heading text-caption">
                            Trusted Channel
                          </span>
                        )}

                        <span className="px-2.5 py-0.5 bg-cream border-2 border-ink rounded-full font-heading text-caption">
                          {candidate.source}
                        </span>
                      </div>

                      <h3 className="font-heading text-h2 text-ink pt-1">{candidate.title}</h3>
                      <p className="font-body text-caption text-ink-soft">
                        Lesson: <strong>{lessonTitle}</strong> • Channel:{" "}
                        <strong>{candidate.channel_title}</strong> • Duration:{" "}
                        <strong>{formatDuration(candidate.duration_seconds)}</strong>
                      </p>
                      <p className="font-body text-caption text-ink-soft">
                        Scores:{" "}
                        {candidate.scoring_status === "unscored"
                          ? "unscored (neutral stub 0.5 / 0.5)"
                          : `Relevance ${candidate.relevance_score ?? "-"}, Age fit ${candidate.age_fit_score ?? "-"}`}
                      </p>
                      {candidate.rejection_reason && (
                        <p className="font-body text-caption text-ink">
                          Note: {candidate.rejection_reason}
                        </p>
                      )}
                    </div>

                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        setPreviewCandidateId(isPreviewing ? null : candidate.id)
                      }
                    >
                      {isPreviewing ? "Hide Preview" : "Preview Video"}
                    </Button>
                  </div>

                  {isPreviewing && (
                    <div className="relative w-full pb-[56.25%] bg-ink rounded-md overflow-hidden border-2 border-ink">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${candidate.youtube_id}?autoplay=0&rel=0&modestbranding=1`}
                        title={candidate.title}
                        className="absolute inset-0 w-full h-full border-0"
                        allowFullScreen
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t-2 border-ink/10">
                    {candidate.status !== "approved" && (
                      <Button
                        type="button"
                        variant="primary"
                        disabled={isWorking}
                        onClick={() =>
                          handleReviewAction({ action: "approve", candidateId: candidate.id })
                        }
                        icon={<CheckIcon size={18} />}
                      >
                        Approve
                      </Button>
                    )}

                    {candidate.status === "approved" && (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={isWorking}
                          onClick={() => handleMoveCandidate(candidate, -1)}
                        >
                          Move Up
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={isWorking}
                          onClick={() => handleMoveCandidate(candidate, 1)}
                        >
                          Move Down
                        </Button>
                      </>
                    )}

                    <input
                      type="text"
                      aria-label={`Rejection reason for ${candidate.title}`}
                      value={rejectReason}
                      onChange={(e) =>
                        setRejectDrafts((prev) => ({ ...prev, [candidate.id]: e.target.value }))
                      }
                      placeholder="Rejection reason"
                      className="flex-1 min-w-[180px] px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isWorking}
                      onClick={() =>
                        handleReviewAction({
                          action: "reject",
                          candidateId: candidate.id,
                          reason: rejectReason || "Rejected by reviewer",
                        })
                      }
                      icon={<CloseIcon size={18} />}
                    >
                      Reject
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Trusted Channels */}
      <Card variant="paper" isParentMode className="space-y-4">
        <h2 className="font-heading text-h2 text-ink">
          Trusted Channels ({queue?.trustedChannels.length ?? 0})
        </h2>

        <form onSubmit={handleAddTrustedChannel} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            aria-label="YouTube channel ID or URL"
            value={channelInput}
            onChange={(e) => setChannelInput(e.target.value)}
            placeholder="UC... or youtube.com/channel/UC..."
            required
            className="px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
          />
          <input
            type="text"
            aria-label="Channel name"
            value={channelTitle}
            onChange={(e) => setChannelTitle(e.target.value)}
            placeholder="Channel Name"
            required
            className="px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
          />
          <input
            type="text"
            aria-label="Channel notes"
            value={channelNotes}
            onChange={(e) => setChannelNotes(e.target.value)}
            placeholder="Optional note"
            className="px-3 py-2 bg-cream border-2 border-ink rounded-sm font-body text-caption text-ink min-h-[48px] focus-ring"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={isWorking}
            icon={<PlusIcon size={18} />}
            className="sm:col-span-3"
          >
            Add Trusted Channel
          </Button>
        </form>

        {(queue?.trustedChannels ?? []).length > 0 && (
          <div className="space-y-2">
            {(queue?.trustedChannels ?? []).map((ch) => (
              <div
                key={ch.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 bg-cream border-2 border-ink rounded-sm"
              >
                <div>
                  <span className="font-heading text-body text-ink block">
                    {ch.channel_title}
                  </span>
                  <span className="font-body text-caption text-ink-soft">
                    {ch.channel_id}
                    {ch.notes ? ` • ${ch.notes}` : ""}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isWorking}
                  onClick={() => handleRemoveTrustedChannel(ch.id)}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
