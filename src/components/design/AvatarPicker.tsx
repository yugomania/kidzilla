"use client";

import React from "react";

export interface AvatarOption {
  id: string;
  name: string;
  svg: (selected: boolean) => React.ReactNode;
}

export const AVATAR_PALETTE_OPTIONS: AvatarOption[] = [
  {
    id: "avatar_lion",
    name: "Leo",
    svg: () => (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="#2B2A4C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="24" cy="24" r="18" fill="#FFC233" />
        <circle cx="24" cy="24" r="13" fill="#FFE3DC" />
        <circle cx="19" cy="22" r="2" fill="#2B2A4C" />
        <circle cx="29" cy="22" r="2" fill="#2B2A4C" />
        <path d="M21 27c1.5 1.5 4.5 1.5 6 0" />
      </svg>
    ),
  },
  {
    id: "avatar_owl",
    name: "Ollie",
    svg: () => (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="#2B2A4C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="8" y="10" width="32" height="28" rx="14" fill="#1FB5A3" />
        <circle cx="18" cy="22" r="5" fill="#FFF8EC" />
        <circle cx="30" cy="22" r="5" fill="#FFF8EC" />
        <circle cx="18" cy="22" r="2" fill="#2B2A4C" />
        <circle cx="30" cy="22" r="2" fill="#2B2A4C" />
        <polygon points="24 25 21 29 27 29" fill="#FFC233" />
      </svg>
    ),
  },
  {
    id: "avatar_bear",
    name: "Barnaby",
    svg: () => (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="#2B2A4C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="13" cy="14" r="6" fill="#5B5A7A" />
        <circle cx="35" cy="14" r="6" fill="#5B5A7A" />
        <circle cx="24" cy="26" r="16" fill="#5B5A7A" />
        <ellipse cx="24" cy="30" rx="8" ry="6" fill="#FFE3DC" />
        <circle cx="19" cy="22" r="2" fill="#2B2A4C" />
        <circle cx="29" cy="22" r="2" fill="#2B2A4C" />
        <ellipse cx="24" cy="28" rx="2.5" ry="1.5" fill="#2B2A4C" />
      </svg>
    ),
  },
  {
    id: "avatar_rabbit",
    name: "Ruby",
    svg: () => (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="#2B2A4C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="13" y="4" width="7" height="18" rx="3.5" fill="#FFE3DC" />
        <rect x="28" y="4" width="7" height="18" rx="3.5" fill="#FFE3DC" />
        <circle cx="24" cy="28" r="14" fill="#FF6B4A" />
        <circle cx="19" cy="26" r="2" fill="#2B2A4C" />
        <circle cx="29" cy="26" r="2" fill="#2B2A4C" />
        <polygon points="24 30 22 32 26 32" fill="#2B2A4C" />
      </svg>
    ),
  },
  {
    id: "avatar_fox",
    name: "Felix",
    svg: () => (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="#2B2A4C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="10 8 18 20 6 22" fill="#FF9F43" />
        <polygon points="38 8 42 22 30 20" fill="#FF9F43" />
        <circle cx="24" cy="26" r="15" fill="#FF9F43" />
        <path d="M12 32 C16 26 22 28 24 35 C26 28 32 26 36 32 Z" fill="#FFF8EC" />
        <circle cx="18" cy="24" r="2" fill="#2B2A4C" />
        <circle cx="30" cy="24" r="2" fill="#2B2A4C" />
        <circle cx="24" cy="33" r="2" fill="#2B2A4C" />
      </svg>
    ),
  },
  {
    id: "avatar_turtle",
    name: "Toby",
    svg: () => (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="#2B2A4C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="24" cy="26" rx="16" ry="13" fill="#5CC46B" />
        <line x1="16" y1="26" x2="32" y2="26" />
        <line x1="24" y1="13" x2="24" y2="39" />
        <circle cx="24" cy="11" r="5" fill="#D5F3EF" />
        <circle cx="24" cy="10" r="1.5" fill="#2B2A4C" />
      </svg>
    ),
  },
  {
    id: "avatar_monkey",
    name: "Milo",
    svg: () => (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="#2B2A4C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="8" cy="24" r="5" fill="#FFF0C2" />
        <circle cx="40" cy="24" r="5" fill="#FFF0C2" />
        <circle cx="24" cy="24" r="14" fill="#FFC233" />
        <ellipse cx="24" cy="26" rx="9" ry="7" fill="#FFF8EC" />
        <circle cx="20" cy="22" r="2" fill="#2B2A4C" />
        <circle cx="28" cy="22" r="2" fill="#2B2A4C" />
        <path d="M21 29c1.5 1 4.5 1 6 0" />
      </svg>
    ),
  },
  {
    id: "avatar_elephant",
    name: "Eli",
    svg: () => (
      <svg viewBox="0 0 48 48" className="w-10 h-10" fill="none" stroke="#2B2A4C" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="24" r="7" fill="#DCEBFF" />
        <circle cx="39" cy="24" r="7" fill="#DCEBFF" />
        <circle cx="24" cy="24" r="13" fill="#4DA3FF" />
        <circle cx="19" cy="21" r="2" fill="#2B2A4C" />
        <circle cx="29" cy="21" r="2" fill="#2B2A4C" />
        <path d="M24 25v8a3 3 0 0 0 3 3" />
      </svg>
    ),
  },
];

export interface AvatarPickerProps {
  selectedId: string;
  onSelect: (avatarId: string) => void;
  className?: string;
}

export function AvatarPicker({ selectedId, onSelect, className = "" }: AvatarPickerProps) {
  return (
    <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 w-full ${className}`} role="radiogroup" aria-label="Choose your avatar">
      {AVATAR_PALETTE_OPTIONS.map((av, index) => {
        const isSelected = selectedId === av.id;
        return (
          <button
            key={av.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            tabIndex={isSelected || (index === 0 && !AVATAR_PALETTE_OPTIONS.some(item => item.id === selectedId)) ? 0 : -1}
            onKeyDown={(event) => {
              const total = AVATAR_PALETTE_OPTIONS.length;
              let next: number | null = null;
              if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % total;
              if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index + total - 1) % total;
              if (event.key === "Home") next = 0;
              if (event.key === "End") next = total - 1;
              if (next === null) return;
              event.preventDefault();
              onSelect(AVATAR_PALETTE_OPTIONS[next].id);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
            }}
            onClick={() => onSelect(av.id)}
            className={`min-h-[64px] min-w-[48px] p-2.5 rounded-md border-3 border-ink flex flex-col items-center justify-center gap-1 transition-all focus-ring select-none cursor-pointer ${
              isSelected
                ? "bg-sun ring-4 ring-sun-tint shadow-md scale-105"
                : "bg-cream shadow-sm hover:bg-sun-tint"
            }`}
          >
            <div className="shrink-0">{av.svg(isSelected)}</div>
            <span className="text-caption font-heading font-semibold text-ink leading-tight">
              {av.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default AvatarPicker;
