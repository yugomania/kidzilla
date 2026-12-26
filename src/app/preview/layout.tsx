import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default function PreviewLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Strictly block all preview routes outside development builds.
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <div data-public-site className="min-h-screen w-full flex flex-col bg-cream text-ink">
      <div
        role="region"
        aria-label="Development preview notice"
        className="w-full bg-sun-tint border-b-3 border-ink px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-40"
      >
        <div className="flex flex-wrap items-center gap-2 text-caption font-heading text-ink">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sun border-2 border-ink uppercase tracking-wider">
            Dev Preview
          </span>
          <span className="font-body font-normal text-ink">
            Synthetic fixture data only — no database, auth bypass, or live AI calls.
          </span>
        </div>
        <nav aria-label="Preview quick navigation" className="flex flex-wrap items-center gap-2">
          <Link
            href="/preview"
            className="inline-flex items-center min-h-[48px] px-3 rounded-sm border-2 border-ink bg-paper font-heading text-caption text-ink hover:bg-sun focus-ring"
          >
            All Previews
          </Link>
          <Link
            href="/"
            className="inline-flex items-center min-h-[48px] px-3 rounded-sm border-2 border-ink bg-cream font-heading text-caption text-ink hover:bg-sun-tint focus-ring"
          >
            Landing
          </Link>
          <Link
            href="/design"
            className="inline-flex items-center min-h-[48px] px-3 rounded-sm border-2 border-ink bg-cream font-heading text-caption text-ink hover:bg-sun-tint focus-ring"
          >
            Design System
          </Link>
        </nav>
      </div>
      <div className="flex-1 w-full flex flex-col">{children}</div>
    </div>
  );
}
