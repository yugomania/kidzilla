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
      <div className="relative flex flex-col items-center gap-6 w-full max-w-sm">
        {/* Winding connector line behind nodes */}
        <div
          className="absolute top-6 bottom-6 w-[4px] bg-lavender-border left-1/2 -translate-x-1/2 -z-0"
          aria-hidden="true"
        />

        {nodes.map((node, index) => {
          // Slight alternating offset to create a playful winding path
          const offsetClass =
            index % 2 === 0
              ? "self-center translate-x-[-16px]"
              : "self-center translate-x-[16px]";

          const isDone = node.state === "done";
          const isCurrent = node.state === "current";
          const isLocked = node.state === "locked";
          const statusLabel = isDone
            ? "Completed"
            : isCurrent
              ? "Next up"
              : "Locked";

          return (
            <div key={node.id} className={`relative z-10 flex flex-col items-center ${offsetClass}`}>
              <button
                type="button"
                disabled={isLocked}
                aria-disabled={isLocked}
                onClick={() => {
                  if (!isLocked) {
                    onNodeClick?.(node);
                  }
                }}
                aria-label={`${node.label} — ${statusLabel}`}
                className={`rounded-full border-2 flex items-center justify-center font-heading font-semibold focus-ring motion-safe:transition-transform motion-safe:duration-press ${
                  isDone
                    ? "w-12 h-12 bg-gold border-deep-purple text-ink shadow-soft hover:scale-105 cursor-pointer"
                    : isCurrent
                      ? "w-16 h-16 bg-purple border-deep-purple text-paper shadow-soft hover:scale-105 cursor-pointer ring-4 ring-gold"
                      : "w-12 h-12 bg-paper border-lavender-border text-ink-soft cursor-not-allowed"
                }`}
              >
                {isDone && <CheckIcon size={24} className="text-ink" />}
                {isCurrent && <StarIcon size={30} className="text-gold fill-gold" />}
                {isLocked && <LockIcon size={20} className="text-ink-soft" />}
              </button>

              <span className="mt-1.5 text-caption font-heading font-semibold text-ink bg-paper px-3 py-1 rounded-full border-2 border-lavender-border text-center max-w-[160px] truncate">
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
