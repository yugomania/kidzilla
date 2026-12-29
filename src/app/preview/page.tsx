import React from "react";
import Link from "next/link";
import { Card } from "@/components/design";
import { ArrowRightIcon, CheckIcon, LockIcon, PlayIcon, StarIcon } from "@/components/icons";

interface PreviewEntry {
  href: string;
  title: string;
  description: string;
  group: "Child" | "Parent" | "Admin" | "Public & System";
  status: "Preview (Synthetic)" | "Live (No DB Needed)";
}

const PREVIEW_LINKS: PreviewEntry[] = [
  {
    href: "/preview/child-home",
    title: "Child Dashboard (Treehouse Home)",
    description: "Subject rooms, mascot hero, star counter, working-level badges, and parent gate modal.",
    group: "Child",
    status: "Preview (Synthetic)",
  },
  {
    href: "/preview/subject",
    title: "Subject Rooms (Maths & English)",
    description: "Interactive room switcher with Number Workshop, Story Treehouse, ProgressTrail, and lesson cards.",
    group: "Child",
    status: "Preview (Synthetic)",
  },
  {
    href: "/preview/lesson",
    title: "Lesson Player & Owl Tutor",
    description: "6-step learning loop with video placeholder, static explanation, synthetic Owl tutor, and daily limit toggle.",
    group: "Child",
    status: "Preview (Synthetic)",
  },
  {
    href: "/preview/assessment",
    title: "Assessment Question Cards",
    description: "Production QuestionCard component covering multiple choice, true/false, number entry, and tap-to-match.",
    group: "Child",
    status: "Preview (Synthetic)",
  },
  {
    href: "/preview/rewards",
    title: "Rewards & Sticker Book",
    description: "Stars, points, streak display, and earned/locked badges from the real BADGE_CATALOG.",
    group: "Child",
    status: "Preview (Synthetic)",
  },
  {
    href: "/preview/family",
    title: "Consent & Family Hub",
    description: "Parental consent preview, child learner cards, real ChildFormModal, and real ParentGateModal.",
    group: "Parent",
    status: "Preview (Synthetic)",
  },
  {
    href: "/preview/parent-dashboard",
    title: "Parent Dashboard",
    description: "Child switcher, real metrics layout, objective mastery breakdown, and working-level proposal card.",
    group: "Parent",
    status: "Preview (Synthetic)",
  },
  {
    href: "/preview/curriculum",
    title: "Admin Curriculum Readiness",
    description: "Review curriculum completeness, filter lesson checklist gaps, and navigate to existing content and question queues.",
    group: "Admin",
    status: "Preview (Synthetic)",
  },
  {
    href: "/preview/admin",
    title: "Admin Consoles (Content, Questions & Tutor)",
    description: "Synthetic review queues for YouTube candidates, draft questions, and Tutor Gateway monitor.",
    group: "Admin",
    status: "Preview (Synthetic)",
  },
  {
    href: "/",
    title: "Public Landing Page",
    description: "Actual landing page with hero treehouse, dinosaur mascot, subjects, and FAQs.",
    group: "Public & System",
    status: "Live (No DB Needed)",
  },
  {
    href: "/auth/login",
    title: "Parent Login",
    description: "Actual login page (form rendering & accessibility; submit requires Supabase).",
    group: "Public & System",
    status: "Live (No DB Needed)",
  },
  {
    href: "/auth/signup",
    title: "Parent Sign Up",
    description: "Actual registration page (submit requires Supabase).",
    group: "Public & System",
    status: "Live (No DB Needed)",
  },
  {
    href: "/auth/forgot-password",
    title: "Forgot Password",
    description: "Actual password recovery request page.",
    group: "Public & System",
    status: "Live (No DB Needed)",
  },
  {
    href: "/design",
    title: "Design Foundation Showcase",
    description: "Tokens, typography, buttons, cards, avatars, feedback banners, icons, and density toggle.",
    group: "Public & System",
    status: "Live (No DB Needed)",
  },
];

const GROUPS: PreviewEntry["group"][] = ["Child", "Parent", "Admin", "Public & System"];

export default function PreviewIndexPage() {
  return (
    <main className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 py-8 space-y-8">
      <header className="space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sun-tint border-2 border-ink font-heading text-caption text-ink">
          <StarIcon size={18} className="fill-sun text-ink" />
          <span>Kidzilla · Frontend Preview Hub</span>
        </div>
        <h1 className="font-heading text-display text-ink">Kidzilla UI Preview Index</h1>
        <p className="font-body text-body text-ink-soft max-w-[65ch]">
          Inspect every Kidzilla screen locally without starting Docker or Supabase. All preview
          routes use synthetic fixture data, share production components where implemented, and are automatically
          disabled in production builds.
        </p>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card variant="paper" isParentMode className="space-y-1">
          <div className="flex items-center gap-2 font-heading text-h2 text-ink">
            <PlayIcon size={22} />
            <span>{PREVIEW_LINKS.filter(item => item.status === "Preview (Synthetic)").length}</span>
          </div>
          <p className="font-body text-caption text-ink-soft">Synthetic Preview Routes</p>
        </Card>
        <Card variant="paper" isParentMode className="space-y-1">
          <div className="flex items-center gap-2 font-heading text-h2 text-ink">
            <CheckIcon size={22} />
            <span>{PREVIEW_LINKS.filter(item => item.status === "Live (No DB Needed)").length}</span>
          </div>
          <p className="font-body text-caption text-ink-soft">Live No-DB Routes</p>
        </Card>
        <Card variant="paper" isParentMode className="space-y-1">
          <div className="flex items-center gap-2 font-heading text-h2 text-ink">
            <LockIcon size={22} />
            <span>Safe</span>
          </div>
          <p className="font-body text-caption text-ink-soft">Middleware & Auth Unchanged</p>
        </Card>
      </div>

      {GROUPS.map((group) => {
        const items = PREVIEW_LINKS.filter((item) => item.group === group);
        return (
          <section key={group} className="space-y-4">
            <h2 className="font-heading text-h1 text-ink">{group} Screens</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group block rounded-md focus-ring"
                >
                  <Card
                    variant="paper"
                    isParentMode
                    className="h-full flex flex-col justify-between gap-4 hover:bg-sun-tint transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-heading text-h2 text-ink">{item.title}</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full border-2 border-ink font-heading text-caption ${
                            item.status === "Live (No DB Needed)" ? "bg-teal-tint" : "bg-sun-tint"
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <p className="font-body text-body text-ink-soft">{item.description}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t-2 border-ink/10 font-heading text-caption text-ink">
                      <code>{item.href}</code>
                      <span className="inline-flex items-center gap-1">
                        Open <ArrowRightIcon size={18} />
                      </span>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </main>
  );
}
