"use client";

import React from "react";
import Link from "next/link";
import { StarCounter } from "@/components/design";
import {
  LockIcon,
  StarIcon,
  StoryTreehouseIcon,
} from "@/components/icons";

export type ChildNavTab = "home" | "subjects" | "achievements";

export interface ChildNavBarProps {
  activeTab: ChildNavTab;
  homeHref: string;
  subjectsHref: string;
  achievementsHref: string;
  starsCount: number;
  badgesCount?: number;
  onOpenParentGate: () => void;
}

function HomeTreeIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </svg>
  );
}

export function ChildNavBar({
  activeTab,
  homeHref,
  subjectsHref,
  achievementsHref,
  starsCount,
  badgesCount,
  onOpenParentGate,
}: ChildNavBarProps) {
  const linkClass = (tab: ChildNavTab) =>
    `inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2 rounded-sm border-2 font-heading text-button leading-none whitespace-nowrap focus-ring motion-safe:transition-colors motion-safe:duration-press ${
      activeTab === tab
        ? "bg-purple text-paper border-deep-purple"
        : "bg-cream text-deep-purple border-lavender-border hover:bg-lavender"
    }`;

  return (
    <nav
      aria-label="Child learning navigation"
      className="w-full bg-paper border-2 border-lavender-border rounded-md shadow-soft p-3 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={homeHref}
          aria-current={activeTab === "home" ? "page" : undefined}
          className={linkClass("home")}
        >
          <HomeTreeIcon size={20} />
          <span>Home</span>
        </Link>

        <Link
          href={subjectsHref}
          aria-current={activeTab === "subjects" ? "page" : undefined}
          className={linkClass("subjects")}
        >
          <StoryTreehouseIcon size={20} />
          <span>Subjects</span>
        </Link>

        <Link
          href={achievementsHref}
          aria-current={activeTab === "achievements" ? "page" : undefined}
          className={linkClass("achievements")}
        >
          <StarIcon
            size={20}
            className={activeTab === "achievements" ? "fill-gold text-paper" : "fill-gold text-ink"}
          />
          <span>
            My Achievements{typeof badgesCount === "number" ? ` (${badgesCount})` : ""}
          </span>
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <StarCounter count={starsCount} />

        <button
          type="button"
          onClick={onOpenParentGate}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-2 rounded-sm border-2 border-lavender-border bg-paper text-deep-purple hover:bg-lavender font-heading text-button leading-none whitespace-nowrap cursor-pointer focus-ring motion-safe:transition-colors motion-safe:duration-press"
        >
          <LockIcon size={20} />
          <span>Parents</span>
        </button>
      </div>
    </nav>
  );
}

export default ChildNavBar;
