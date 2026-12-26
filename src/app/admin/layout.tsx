import React from "react";
import Link from "next/link";

const ADMIN_LINKS = [
  { href: "/admin/content", label: "Content Queue" },
  { href: "/admin/questions", label: "Question Review" },
  { href: "/admin/tutor", label: "Tutor Monitor" },
  { href: "/dashboard", label: "Parent Dashboard" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen w-full bg-cream text-ink flex flex-col lg:flex-row">
      <aside className="w-full lg:w-64 shrink-0 bg-lavender border-b-2 lg:border-b-0 lg:border-r-2 border-lavender-border p-5 flex flex-col gap-4 lg:sticky lg:top-0 lg:min-h-screen">
        <div>
          <Link href="/" className="font-heading text-h1 text-deep-purple focus-ring rounded-sm">
            Kidzilla
          </Link>
          <p className="font-body text-caption text-ink-soft">Admin Console</p>
        </div>
        <nav aria-label="Admin navigation" className="flex flex-wrap lg:flex-col gap-2">
          {ADMIN_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="min-h-[48px] px-4 py-2 rounded-sm font-heading text-body text-deep-purple bg-paper border-2 border-lavender-border hover:bg-purple hover:text-paper hover:border-deep-purple flex items-center transition-colors focus-ring"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex-1 min-w-0 w-full max-w-[1440px] mx-auto">{children}</div>
    </div>
  );
}
