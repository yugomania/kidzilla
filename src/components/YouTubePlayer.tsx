"use client";

import React, { useState } from "react";
import { AlertCircle, RefreshCw, CheckCircle2 } from "lucide-react";

interface YouTubePlayerProps {
  primaryVideoId: string;
  fallbackVideoId?: string | null;
  title: string;
  onVideoEnd?: () => void;
}

export default function YouTubePlayer({
  primaryVideoId,
  fallbackVideoId,
  title,
  onVideoEnd,
}: YouTubePlayerProps) {
  const [currentVideoId, setCurrentVideoId] = useState(primaryVideoId);
  const [isUsingFallback, setIsUsingFallback] = useState(false);
  const [hasWatched, setHasWatched] = useState(false);

  const handleSwitchToFallback = () => {
    if (fallbackVideoId && !isUsingFallback) {
      setCurrentVideoId(fallbackVideoId);
      setIsUsingFallback(true);
    }
  };

  const handleMarkFinished = () => {
    setHasWatched(true);
    if (onVideoEnd) {
      onVideoEnd();
    }
  };

  return (
    <div className="w-full flex flex-col gap-3">
      {/* 16:9 Aspect Ratio IFrame Container */}
      <div className="relative w-full pb-[56.25%] bg-slate-900 rounded-3xl overflow-hidden shadow-xl border-4 border-slate-100">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${currentVideoId}?enablejsapi=1&rel=0&modestbranding=1&controls=1`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="absolute top-0 left-0 w-full h-full border-0"
        />
      </div>

      {/* Fallback Switcher and Completion Trigger */}
      <div className="flex items-center justify-between px-1">
        {fallbackVideoId && !isUsingFallback ? (
          <button
            type="button"
            onClick={handleSwitchToFallback}
            className="text-xs text-slate-500 hover:text-blue-600 flex items-center gap-1.5 py-1 px-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Video not playing? Switch to backup</span>
          </button>
        ) : isUsingFallback ? (
          <span className="text-xs font-bold text-amber-600 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" />
            Playing backup approved video
          </span>
        ) : (
          <span />
        )}

        <button
          type="button"
          onClick={handleMarkFinished}
          className={`text-xs font-black py-2 px-3.5 rounded-xl flex items-center gap-1.5 transition-all shadow-sm cursor-pointer min-h-[40px] ${
            hasWatched
              ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
              : "bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{hasWatched ? "Watched!" : "Done Watching"}</span>
        </button>
      </div>
    </div>
  );
}
