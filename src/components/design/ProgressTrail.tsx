"use client";

import React from "react";
import { CheckIcon, LockIcon, StarIcon } from "@/components/icons";

export type TrailNodeState = "done" | "current" | "locked";

export interface TrailNode {
  id: string;
  label: string;
  state: TrailNodeState;
}

export interface ProgressTrailProps {
  nodes: TrailNode[];
  onNodeClick?: (node: TrailNode) => void;
  className?: string;
}

export function ProgressTrail({ nodes, onNodeClick, className = "" }: ProgressTrailProps) {
  return (
    <div className={`flex flex-col items-center py-4 w-full ${className}`}>
      <div className="relative flex flex-col items-center gap-6 w-full max-w-xs">
        {/* Winding connector line behind nodes */}
        <div
          className="absolute top-6 bottom-6 w-[4px] bg-ink left-1/2 -translate-x-1/2 -z-0"
          aria-hidden="true"
        />

        {nodes.map((node, index) => {
          // Slight alternating offset to create the playful "winding path"
          const offsetClass =
            index % 2 === 0
              ? "self-center translate-x-[-16px]"
              : "self-center translate-x-[16px]";

          const isDone = node.state === "done";
          const isCurrent = node.state === "current";
          const isLocked = node.state === "locked";

          return (
            <div key={node.id} className={`relative z-10 flex flex-col items-center ${offsetClass}`}>
              <button
                type="button"
                disabled={isLocked}
                onClick={() => onNodeClick?.(node)}
                aria-label={`${node.label} - ${node.state}`}
                className={`rounded-full border-3 border-ink flex items-center justify-center font-heading font-semibold transition-all focus-ring ${
                  isDone
                    ? "w-12 h-12 bg-sun text-ink shadow-sm hover:scale-105 active:translate-y-[3px] active:shadow-none cursor-pointer"
                    : isCurrent
                      ? "w-16 h-16 bg-sun text-ink shadow-md motion-safe:animate-pulse hover:scale-105 active:translate-y-[5px] active:shadow-none cursor-pointer ring-4 ring-sun-tint"
                      : "w-12 h-12 bg-cream text-ink-soft opacity-80 cursor-not-allowed"
                }`}
              >
                {isDone && <CheckIcon size={24} className="text-ink" />}
                {isCurrent && <StarIcon size={32} className="text-ink fill-sun" />}
                {isLocked && <LockIcon size={20} className="text-ink-soft" />}
              </button>

              <span className="mt-1 text-caption font-heading font-bold text-ink bg-cream/90 px-2 py-0.5 rounded-full border border-ink text-center max-w-[120px] truncate">
                {node.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default ProgressTrail;
