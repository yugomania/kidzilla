import React from "react";
import { StarIcon } from "@/components/icons";

export default function Loading() {
  return (
    <main
      role="status"
      aria-live="polite"
      className="min-h-screen w-full flex flex-col items-center justify-center p-6 bg-cream text-ink gap-4"
    >
      <div className="w-16 h-16 rounded-full bg-gold-tint border-2 border-gold flex items-center justify-center motion-safe:animate-pulse">
        <StarIcon size={32} className="fill-gold text-ink" />
      </div>
      <p className="font-heading text-h2 text-deep-purple">Loading Kidzilla…</p>
    </main>
  );
}
