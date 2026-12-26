"use client";

import React from "react";
import {
  CheckIcon,
  MathWorkshopIcon,
  StarIcon,
  StoryTreehouseIcon,
} from "@/components/icons";

export type SubjectCode = "maths" | "english";
export type SubjectTileSubject = SubjectCode | string;

export interface SubjectTileProps {
  subject: SubjectTileSubject;
  title: string;
  roomName: string;
  tagline?: string;
  levelLabel?: string;
  completedLabel?: string;
  completedNodesCount?: number;
  totalNodesCount?: number;
  onClick?: () => void;
  className?: string;
}

const MAX_VISIBLE_DOTS = 6;

export function SubjectTile({
  subject,
  title,
  roomName,
  tagline,
  levelLabel,
  completedLabel,
  completedNodesCount = 0,
  totalNodesCount = 3,
  onClick,
  className = "",
}: SubjectTileProps) {
  const normalized = subject.trim().toLowerCase();
  const isMath = normalized === "maths" || normalized === "mathematics";
  const isEnglish = normalized === "english";

  const themeClass = isMath
    ? "bg-coral-tint border-coral hover:bg-coral/25"
    : isEnglish
      ? "bg-teal-tint border-teal hover:bg-teal/20"
      : "bg-lavender border-purple hover:bg-lavender-border/60";

  const resolvedTagline =
    tagline ??
    (isMath
      ? "Puzzles, counting & numbers"
      : isEnglish
        ? "Stories, phonics & words"
        : "Explore guided lessons & activities");

  const safeTotal = Math.max(0, totalNodesCount);
  const safeCompleted = Math.min(safeTotal, Math.max(0, completedNodesCount));
  const visibleDots = Math.min(safeTotal, MAX_VISIBLE_DOTS);
  const extraCount = Math.max(0, safeTotal - MAX_VISIBLE_DOTS);

  const progressText =
    completedLabel ??
    (safeTotal === 0
      ? "Coming soon"
      : `${safeCompleted} of ${safeTotal} ${safeTotal === 1 ? "lesson" : "lessons"}`);

  return (
    <div
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick?.();
        }
      }}
      aria-label={`${title} — ${roomName}. ${levelLabel ? `${levelLabel}. ` : ""}${progressText}`}
      className={`min-h-[160px] rounded-lg border-2 shadow-soft p-6 text-ink flex flex-col justify-between gap-4 cursor-pointer select-none text-left focus-ring motion-safe:transition-colors motion-safe:duration-press motion-safe:ease-press active:translate-y-[2px] ${themeClass} ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="w-12 h-12 rounded-md bg-paper border-2 border-deep-purple flex items-center justify-center shrink-0">
          {isMath ? (
            <MathWorkshopIcon size={28} className="text-deep-purple" />
          ) : isEnglish ? (
            <StoryTreehouseIcon size={28} className="text-deep-purple" />
          ) : (
            <StarIcon size={26} className="text-deep-purple fill-gold" />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-caption font-heading font-semibold px-3 py-1 bg-paper border-2 border-lavender-border rounded-full text-deep-purple">
            {roomName}
          </span>
          {levelLabel && (
            <span className="text-caption font-heading font-semibold px-3 py-1 bg-gold-tint border-2 border-gold rounded-full text-ink">
              {levelLabel}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-h2 font-heading leading-tight text-deep-purple">{title}</h3>
          <p className="text-body font-body mt-1 text-ink max-w-[38ch]">{resolvedTagline}</p>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
          {visibleDots > 0 && (
            <div
              className="flex items-center gap-1.5 bg-paper border-2 border-lavender-border px-2.5 py-1.5 rounded-full"
              aria-hidden="true"
            >
              {Array.from({ length: visibleDots }).map((_, i) => {
                const isDone = i < safeCompleted;
                return (
                  <span
                    key={i}
                    className={`w-5 h-5 rounded-full border-2 border-deep-purple flex items-center justify-center ${
                      isDone ? "bg-gold text-ink" : "bg-cream"
                    }`}
                  >
                    {isDone && <CheckIcon size={12} />}
                  </span>
                );
              })}
              {extraCount > 0 && (
                <span className="font-heading text-caption text-deep-purple pl-0.5">
                  +{extraCount}
                </span>
              )}
            </div>
          )}
          <span className="font-heading text-caption text-ink">{progressText}</span>
        </div>
      </div>
    </div>
  );
}

export default SubjectTile;
