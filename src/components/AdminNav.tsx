"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookCheck, ClipboardList, Film, ShieldCheck, Users } from "lucide-react";

const ITEMS = [
  { href: "/admin/curriculum", label: "Curriculum Readiness", Icon: BookCheck },
  { href: "/admin/curriculum/drafts", label: "Draft & Publish", Icon: BookCheck },
  { href: "/admin/content", label: "Content Queue", Icon: Film },
  { href: "/admin/questions", label: "Question Review", Icon: ClipboardList },
  { href: "/admin/tutor-bank", label: "Owl Answer Bank", Icon: BookCheck },
  { href: "/admin/tutor", label: "Tutor Monitor", Icon: ShieldCheck },
  { href: "/dashboard", label: "Parent Dashboard", Icon: Users },
];

const PREVIEW_HREFS: Record<string, string> = {
  "/admin/curriculum": "/preview/curriculum",
  "/admin/content": "/preview/admin?tab=content",
  "/admin/questions": "/preview/admin?tab=questions",
  "/admin/tutor": "/preview/admin?tab=tutor",
  "/dashboard": "/preview/parent-dashboard",
};

export default function AdminNav({ isPreview = false }: { isPreview?: boolean }) {
  const pathname = usePathname();
  return (
    <aside className="w-full lg:w-64 shrink-0 bg-lavender border-b-2 lg:border-b-0 lg:border-r-2 border-lavender-border p-4 lg:p-5 flex flex-col gap-4 lg:sticky lg:top-0 lg:min-h-screen lg:self-start">
      <div>
        <Link href={isPreview ? "/preview/curriculum" : "/admin/curriculum"} className="inline-flex min-h-[48px] items-center font-heading text-h1 text-deep-purple focus-ring rounded-sm">Kidzilla</Link>
        <p className="font-body text-caption text-ink-soft">Admin Console</p>
      </div>
      <nav aria-label="Admin navigation" className="flex flex-wrap lg:flex-col gap-2">
        {ITEMS.filter(item=>!isPreview||PREVIEW_HREFS[item.href]).map(({ href, label, Icon }) => {
          const target = isPreview ? PREVIEW_HREFS[href] : href;
          const active = isPreview ? href === "/admin/curriculum" && pathname === "/preview/curriculum"
            : pathname === href || (href === "/admin/curriculum" && pathname === "/admin");
          return (
            <Link key={href} href={target} aria-current={active ? "page" : undefined}
              className={`min-h-[48px] px-4 py-2 rounded-sm font-heading text-body border-2 flex gap-2 items-center transition-colors focus-ring ${active
                ? "bg-purple text-paper border-deep-purple"
                : "text-deep-purple bg-paper border-lavender-border hover:bg-lavender"}`}>
              <Icon aria-hidden="true" size={22} />{label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
