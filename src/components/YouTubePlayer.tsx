"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Mascot from "@/components/Mascot";
import { Button, Card, SpeakerButton } from "@/components/design";
import { CheckIcon, PlayIcon, RefreshIcon } from "@/components/icons";

interface YTPlayerInstance {
  destroy: () => void;
  stopVideo?: () => void;
}

interface YTNamespace {
  Player: new (
    elementId: string | HTMLElement,
    options: {
      videoId: string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onStateChange?: (event: { data: number }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    ENDED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YouTubePlayerProps {
  primaryVideoId: string | null;
  fallbackVideoId?: string | null;
  title: string;
  onVideoEnd?: () => void;
  /** Preview-only state for offline /preview/lesson inspection without hitting YouTube API. */
  previewState?: "approved" | "backup" | "unavailable";
}

let ytApiPromise: Promise<boolean> | null = null;

function loadYouTubeIframeApi(): Promise<boolean> {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }
  if (window.YT?.Player) {
    return Promise.resolve(true);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<boolean>((resolve) => {
    const existingCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      existingCallback?.();
      resolve(true);
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    }

    // Timeout safety so offline/blocked environments never hang
    window.setTimeout(() => {
      resolve(Boolean(window.YT?.Player));
    }, 6000);
  });

  return ytApiPromise;
}

export default function YouTubePlayer({
  primaryVideoId,
  fallbackVideoId,
  title,
  onVideoEnd,
  previewState,
}: YouTubePlayerProps) {
  const playerContainerId = useId().replace(/:/g, "_");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const onVideoEndRef = useRef(onVideoEnd);
  onVideoEndRef.current = onVideoEnd;

  const [activeVideoId, setActiveVideoId] = useState<string | null>(primaryVideoId);
  const [isUsingFallback, setIsUsingFallback] = useState(previewState === "backup");
  const [isUnavailable, setIsUnavailable] = useState(
    previewState === "unavailable" || (!previewState && !primaryVideoId && !fallbackVideoId)
  );
  const [hasWatched, setHasWatched] = useState(false);

  useEffect(() => {
    if (previewState) {
      setIsUnavailable(previewState === "unavailable");
      setIsUsingFallback(previewState === "backup");
      setHasWatched(false);
      return;
    }

    if (primaryVideoId) {
      setActiveVideoId(primaryVideoId);
      setIsUsingFallback(false);
      setIsUnavailable(false);
    } else if (fallbackVideoId) {
      setActiveVideoId(fallbackVideoId);
      setIsUsingFallback(true);
      setIsUnavailable(false);
    } else {
      setActiveVideoId(null);
      setIsUsingFallback(false);
      setIsUnavailable(true);
    }
    setHasWatched(false);
  }, [primaryVideoId, fallbackVideoId, previewState]);

  useEffect(() => {
    if (previewState || !activeVideoId || isUnavailable || hasWatched) {
      return;
    }

    let isCancelled = false;

    async function initPlayer(videoId: string) {
      const apiReady = await loadYouTubeIframeApi();
      if (isCancelled) return;

      if (!apiReady || !containerRef.current || !window.YT?.Player) {
        if (!isUsingFallback && fallbackVideoId) {
          setIsUsingFallback(true);
          setActiveVideoId(fallbackVideoId);
        } else {
          setIsUnavailable(true);
        }
        return;
      }

      playerRef.current?.destroy();

      playerRef.current = new window.YT.Player(containerRef.current, {
        videoId,
        host: "https://www.youtube-nocookie.com",
        playerVars: {
          autoplay: 0,
          rel: 0,
          modestbranding: 1,
          controls: 1,
          playsinline: 1,
          fs: 1,
          disablekb: 0,
        },
        events: {
          onStateChange: (event) => {
            const endedCode = window.YT?.PlayerState?.ENDED ?? 0;
            if (event.data === endedCode) {
              try {
                playerRef.current?.stopVideo?.();
              } catch {
                // Ignore if player is already tearing down
              }
              setHasWatched(true);
              onVideoEndRef.current?.();
            }
          },
          onError: () => {
            if (!isUsingFallback && fallbackVideoId) {
              setIsUsingFallback(true);
              setActiveVideoId(fallbackVideoId);
            } else {
              setIsUnavailable(true);
            }
          },
        },
      });
    }

    void initPlayer(activeVideoId);

    return () => {
      isCancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [activeVideoId, fallbackVideoId, isUnavailable, isUsingFallback, hasWatched, previewState]);

  const handleSwitchToFallback = () => {
    if (previewState) {
      setIsUsingFallback(true);
      setIsUnavailable(false);
      return;
    }
    if (fallbackVideoId && !isUsingFallback) {
      setIsUsingFallback(true);
      setActiveVideoId(fallbackVideoId);
      setIsUnavailable(false);
    } else {
      setIsUnavailable(true);
    }
  };

  const handleMarkFinished = () => {
    setHasWatched(true);
    onVideoEnd?.();
  };

  if (isUnavailable) {
    return (
      <Card variant="sun-tint" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-heading text-h2 text-ink">Video unavailable right now</h2>
            <p className="font-body text-body text-ink max-w-[60ch]">
              The video could not load, and that is completely okay! You can go straight to the
              Lesson Key Idea and keep learning.
            </p>
          </div>
          <SpeakerButton
            label="Read video notice aloud"
            textToRead="The video is unavailable right now, and that is okay! Tap I Finished Watching below to continue."
          />
        </div>

        <div className="flex items-center gap-4 p-4 bg-cream border-2 border-ink rounded-md">
          <div className="w-20 shrink-0">
            <Mascot variant="owl" className="w-full h-auto" sizes="80px" />
          </div>
          <p className="font-body text-body text-ink max-w-[46ch]">
            Owl has the full story ready for you on the very next step!
          </p>
        </div>

        <Button
          type="button"
          variant={hasWatched ? "primary" : "secondary"}
          onClick={handleMarkFinished}
          icon={<CheckIcon size={20} />}
          className="w-full"
        >
          {hasWatched ? "Ready to Continue" : "Continue Without Video"}
        </Button>
      </Card>
    );
  }

  return (
    <div className="w-full flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-2 border-ink bg-paper font-heading text-caption text-ink">
          <CheckIcon size={18} />
          {isUsingFallback ? "Approved Backup Video" : "Approved Learning Video"}
        </span>
      </div>

      {hasWatched ? (
        <Card variant="sun-tint" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-heading text-h2 text-ink">Video Finished!</h2>
              <p className="font-body text-body text-ink">
                Great watching! Tap I Finished Watching below to continue, or watch again.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setHasWatched(false)}
              icon={<RefreshIcon size={20} />}
            >
              Watch Again
            </Button>
          </div>
        </Card>
      ) : previewState ? (
        <div
          aria-label={title}
          className="aspect-video w-full rounded-lg border-3 border-ink shadow-md bg-sun-tint flex flex-col items-center justify-center p-6 text-center gap-3"
        >
          <div className="w-16 h-16 rounded-full bg-cream border-3 border-ink flex items-center justify-center">
            <PlayIcon size={32} className="text-ink" />
          </div>
          <p className="font-heading text-h2 text-ink">{title}</p>
          <p className="font-body text-body text-ink max-w-[46ch]">
            {isUsingFallback
              ? "Offline preview of our approved backup video player."
              : "Offline preview of the embedded YouTube IFrame Player (youtube-nocookie.com)."}
          </p>
        </div>
      ) : (
        /* 16:9 YouTube IFrame Player API container (no autoplay, fullscreen enabled, stops on end) */
        <div className="relative w-full pb-[56.25%] bg-ink rounded-lg overflow-hidden border-3 border-ink shadow-md">
          <div
            id={playerContainerId}
            ref={containerRef}
            aria-label={title}
            className="absolute inset-0 w-full h-full"
          />
        </div>
      )}

      {isUsingFallback && (
        <div
          role="status"
          className="px-4 py-3 bg-sun-tint border-2 border-ink rounded-sm font-body text-caption text-ink"
        >
          Playing our approved backup video for this lesson.
        </div>
      )}

      {/* Controlled Fallback Switcher and Completion Trigger (no external links) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {(fallbackVideoId || previewState === "approved") && !isUsingFallback ? (
          <Button
            type="button"
            variant="secondary"
            onClick={handleSwitchToFallback}
            icon={<RefreshIcon size={20} />}
          >
            Try Backup Video
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setIsUnavailable(true)}
          >
            Still Won&apos;t Play?
          </Button>
        )}

        <Button
          type="button"
          variant={hasWatched ? "primary" : "secondary"}
          onClick={handleMarkFinished}
          icon={<CheckIcon size={20} />}
        >
          {hasWatched ? "Video Watched" : "Done Watching"}
        </Button>
      </div>
    </div>
  );
}
