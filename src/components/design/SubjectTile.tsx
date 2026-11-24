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
  const bgClass = isMath ? "bg-coral" : "bg-teal";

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
      className={`min-h-[140px] rounded-lg border-3 border-ink shadow-md p-6 text-ink flex flex-col justify-between cursor-pointer select-none text-left focus-ring motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out active:translate-y-[5px] active:shadow-none ${bgClass} ${className}`}
    >
      {/* Top Header with Icon and Room Name */}
      <div className="flex items-start justify-between">
        <div className="w-12 h-12 rounded-md bg-cream border-2 border-ink flex items-center justify-center shrink-0">
          {isMath ? (
            <MathWorkshopIcon size={28} className="text-ink" />
          ) : (
            <StoryTreehouseIcon size={28} className="text-ink" />
          )}
        </div>

        <span className="text-caption font-heading font-semibold uppercase tracking-wider px-3 py-1 bg-cream border-2 border-ink rounded-full">
          {roomName}
        </span>
      </div>

      {/* Title & Progress Trail */}
      <div className="mt-4 flex items-end justify-between">
        <div>
          <h2 className="text-h2 font-heading leading-tight">{title}</h2>
          <p className="text-caption font-body mt-1">
            {isMath ? "Puzzles, counting & numbers" : "Stories, phonics & words"}
          </p>
        </div>

        {/* Mini progress trail preview */}
        <div className="flex items-center gap-1.5 bg-cream/90 border-2 border-ink px-2.5 py-1.5 rounded-full shrink-0">
          {Array.from({ length: totalNodesCount }).map((_, i) => {
            const isDone = i < completedNodesCount;
            return (
              <span
                key={i}
                className={`w-4 h-4 rounded-full border border-ink flex items-center justify-center ${
                  isDone ? "bg-sun text-ink" : "bg-cream"
                }`}
              >
                {isDone && <CheckIcon size={10} />}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default SubjectTile;
