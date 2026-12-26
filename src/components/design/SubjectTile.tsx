"use client";

import React from "react";
import { MathWorkshopIcon, StoryTreehouseIcon, CheckIcon } from "@/components/icons";

export type SubjectCode = "maths" | "english";

export interface SubjectTileProps {
  subject: SubjectCode;
  title: string;
  roomName: string;
  completedNodesCount?: number;
  totalNodesCount?: number;
  onClick?: () => void;
  className?: string;
}

export function SubjectTile({
  subject,
  title,
  roomName,
  completedNodesCount = 1,
  totalNodesCount = 3,
  onClick,
  className = "",
}: SubjectTileProps) {
  const isMath = subject === "maths";
  // Soft coral tint (11.86:1 ink contrast) & teal tint (12.32:1 ink contrast)
  const themeClass = isMath
    ? "bg-coral-tint border-coral hover:bg-coral/40"
    : "bg-teal-tint border-teal hover:bg-teal/20";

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
      className={`min-h-[140px] rounded-lg border-2 shadow-soft p-6 text-ink flex flex-col justify-between cursor-pointer select-none text-left focus-ring motion-safe:transition-all motion-safe:duration-press motion-safe:ease-press active:translate-y-[2px] ${themeClass} ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="w-12 h-12 rounded-md bg-paper border-2 border-ink flex items-center justify-center shrink-0">
          {isMath ? (
            <MathWorkshopIcon size={28} className="text-ink" />
          ) : (
            <StoryTreehouseIcon size={28} className="text-ink" />
          )}
        </div>

        <span className="text-caption font-heading font-semibold uppercase tracking-wider px-3 py-1 bg-paper border-2 border-lavender-border rounded-full text-deep-purple">
          {roomName}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-h2 font-heading leading-tight text-deep-purple">{title}</h2>
          <p className="text-caption font-body mt-1 text-ink">
            {isMath ? "Puzzles, counting & numbers" : "Stories, phonics & words"}
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-paper border-2 border-lavender-border px-2.5 py-1.5 rounded-full shrink-0">
          {Array.from({ length: totalNodesCount }).map((_, i) => {
            const isDone = i < completedNodesCount;
            return (
              <span
                key={i}
                className={`w-5 h-5 rounded-full border-2 border-ink flex items-center justify-center ${
                  isDone ? "bg-gold text-ink" : "bg-cream"
                }`}
              >
                {isDone && <CheckIcon size={12} />}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default SubjectTile;
