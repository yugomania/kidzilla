"use client";

import React, { useEffect, useRef, useState } from "react";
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
        onReady?: () => void;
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

export default function YouTubePlayer(props: YouTubePlayerProps) {
  // A different media revision/lesson requires a fresh explicit watch choice.
  // The key also prevents an old asynchronous load from rendering a changed ID.
  const key = JSON.stringify([props.primaryVideoId, props.fallbackVideoId, props.title, props.previewState]);
  return <OptionalVideo key={key} {...props} />;
}

function OptionalVideo({
  primaryVideoId,
  fallbackVideoId,
  title,
  onVideoEnd,
  previewState,
}: YouTubePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const statusRef = useRef<HTMLDivElement | null>(null);
  const shouldFocusStatus = useRef(false);
  const onVideoEndRef = useRef(onVideoEnd);
  onVideoEndRef.current = onVideoEnd;

  const [activeVideoId, setActiveVideoId] = useState<string | null>(primaryVideoId || fallbackVideoId || null);
  const [isUsingFallback, setIsUsingFallback] = useState(previewState === "backup" || (!primaryVideoId && Boolean(fallbackVideoId)));
  const [isUnavailable, setIsUnavailable] = useState(
    previewState === "unavailable" || (!previewState && !primaryVideoId && !fallbackVideoId)
  );
  const [requested, setRequested] = useState(false);
  const [hasWatched, setHasWatched] = useState(false);
  const [ready, setReady] = useState(false);

  // No provider URL is loaded on mount. Only a native first-party Watch
  // button handler sets requested=true; the preview stays network-free.
  useEffect(() => {
    if (!requested || previewState || !activeVideoId || isUnavailable || hasWatched) return;
    let cancelled = false;
    let instance: YTPlayerInstance | null = null;
    let mount: HTMLDivElement | null = null;

    function failed() {
      if (cancelled) return;
      setRequested(false);
      setReady(false);
      shouldFocusStatus.current = true;
      if (!isUsingFallback && fallbackVideoId) {
        // Exception/fallback is not another implicit request. Offer the real
        // approved backup, which needs its own Watch Backup Video action.
        setIsUsingFallback(true);
        setActiveVideoId(fallbackVideoId);
      } else {
        setIsUnavailable(true);
      }
    }

    async function initPlayer(videoId: string) {
      try {
        const apiReady = await loadYouTubeIframeApi();
        if (cancelled) return;
        if (!apiReady || !containerRef.current || !window.YT?.Player) {
          failed();
          return;
        }
        // The provider may replace its own child element with an iframe.
        // Keep the React-owned wrapper stable across error/retry/cleanup.
        mount = document.createElement("div");
        mount.className = "absolute inset-0 w-full h-full";
        containerRef.current.appendChild(mount);
        instance = new window.YT.Player(mount, {
          videoId,
          host: "https://www.youtube-nocookie.com",
          playerVars: {
            autoplay: 0, rel: 0, modestbranding: 1, controls: 1,
            playsinline: 1, fs: 1, disablekb: 0,
          },
          events: {
            onReady: () => { if (!cancelled) setReady(true); },
            onStateChange: (event) => {
              const endedCode = window.YT?.PlayerState?.ENDED ?? 0;
              if (!cancelled && event.data === endedCode) {
                setHasWatched(true);
                setRequested(false);
                shouldFocusStatus.current = true;
                onVideoEndRef.current?.();
              }
            },
            onError: failed,
          },
        });
      } catch {
        failed();
      }
    }

    void initPlayer(activeVideoId);
    return () => {
      cancelled = true;
      try { instance?.destroy(); } catch { /* already disposed */ }
      mount?.remove();
    };
  }, [requested, activeVideoId, fallbackVideoId, isUnavailable, isUsingFallback, hasWatched, previewState]);

  // When a Watch control disappears, preserve a logical keyboard focus target.
  useEffect(() => {
    if (shouldFocusStatus.current) {
      shouldFocusStatus.current = false;
      statusRef.current?.focus();
    }
  }, [requested, hasWatched, isUnavailable, isUsingFallback]);

  function watch(backup = false) {
    shouldFocusStatus.current = true;
    if (backup) {
      if (!fallbackVideoId && previewState !== "approved") return;
      setIsUsingFallback(true);
      setActiveVideoId(fallbackVideoId || null);
    }
    setHasWatched(false);
    setReady(false);
    setRequested(true);
  }

  if (isUnavailable) {
    return (
      <Card variant="sun-tint" className="space-y-4">
        <div ref={statusRef} tabIndex={-1} role="status" className="space-y-1">
          <h2 className="font-heading text-h2 text-ink">Video unavailable right now</h2>
          <p className="font-body text-body text-ink max-w-[60ch]">
            The video could not load. You can go straight to the Lesson Key Idea and keep learning.
          </p>
        </div>
        <SpeakerButton
          label="Read video notice aloud"
          textToRead="The video is unavailable right now. Choose Continue to Key Idea below to keep learning."
        />
        <div className="flex items-center gap-4 p-4 bg-cream border-2 border-ink rounded-md">
          <div className="w-20 shrink-0">
            <Mascot variant="owl" className="w-full h-auto" sizes="80px" />
          </div>
          <p className="font-body text-body text-ink max-w-[46ch]">
            The key idea explains the lesson on the very next step.
          </p>
        </div>
      </Card>
    );
  }

  return (
    <div className="w-full flex flex-col gap-4">
      <div ref={statusRef} tabIndex={-1} role="status" className="space-y-2">
        <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-2 border-ink bg-paper font-heading text-caption text-ink">
          <CheckIcon size={18} />
          {isUsingFallback ? "Approved Backup Video" : "Approved Learning Video"}
        </span>
        {requested && !previewState && (
          <p className="font-body text-body text-ink">{ready ? "Video player ready." : "Opening the video player…"}</p>
        )}
        {isUsingFallback && !requested && !hasWatched && (
          <p className="font-body text-body text-ink">The approved backup is available if you choose to watch it.</p>
        )}
      </div>

      {hasWatched ? (
        <Card variant="sun-tint" className="space-y-3">
          <h2 className="font-heading text-h2 text-ink">Video Finished</h2>
          <p className="font-body text-body text-ink">You can continue to the key idea or watch again.</p>
          <Button type="button" variant="secondary" onClick={() => watch()} icon={<RefreshIcon size={20} />}>
            Watch Again
          </Button>
        </Card>
      ) : !requested ? (
        <Card variant="sun-tint" className="space-y-3">
          <p className="font-body text-body text-ink">Watching is optional. If you choose Watch Video, a YouTube player opens. You can continue without opening it.</p>
          <Button type="button" variant="secondary" onClick={() => watch()} icon={<PlayIcon size={20} />}>
            {isUsingFallback ? "Watch Backup Video" : "Watch Video"}
          </Button>
          {!isUsingFallback && (fallbackVideoId || previewState === "approved") && (
            <Button type="button" variant="secondary" onClick={() => watch(true)} icon={<PlayIcon size={20} />}>
              Watch Backup Video
            </Button>
          )}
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
            {isUsingFallback ? "Offline preview of our approved backup video player." : "Offline preview of the embedded YouTube player."}
          </p>
        </div>
      ) : (
        <div className="relative w-full pb-[56.25%] bg-ink rounded-lg overflow-hidden border-3 border-ink shadow-md">
          <div ref={containerRef} aria-label={title} className="absolute inset-0 w-full h-full" />
        </div>
      )}

      {requested && !hasWatched && (
        <div className="flex flex-wrap items-start gap-3">
          {!isUsingFallback && (fallbackVideoId || previewState === "approved") && (
            <Button type="button" variant="secondary" onClick={() => watch(true)} icon={<RefreshIcon size={20} />}>
              Watch Backup Video
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={() => {
            shouldFocusStatus.current = true;
            setRequested(false);
            setReady(false);
            setIsUnavailable(true);
          }}>
            Still Won&apos;t Play?
          </Button>
        </div>
      )}
    </div>
  );
}
