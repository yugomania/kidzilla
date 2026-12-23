# Kidzilla Frontend Audit & Roadmap (`docs/FRONTEND_ROADMAP.md`)

**Milestone:** 11A — Frontend Audit and Visual Development  
**Branch:** `feat/frontend-experience`  
**Date:** 2026-12-23  
**Scope:** Audit of existing Next.js 15 / React 19 / TypeScript frontend, isolated `/preview` environment, visual consistency issues, and prioritised roadmap.

---

## 1. Current Frontend Inventory

| Route | Area | Status | Requires DB/Auth? | Preview Route | Notes |
|---|---|---|---|---|---|
| `/` | Public | Completed | No | `/` | Hero treehouse, dinosaur mascot, subjects, how it works, FAQs, footer. |
| `/auth/login` | Auth | Completed (UI) | Submit only | `/auth/login` | Split story/form layout, show/hide password toggle, resend verification. |
| `/auth/signup` | Auth | Completed (UI) | Submit only | `/auth/signup` | Parent registration form. |
| `/auth/forgot-password` | Auth | Partial | Submit only | `/auth/forgot-password` | Uses raw `<button>` and smaller inline link without `min-h-[48px]`; missing `<Mascot>` side panel consistency. |
| `/auth/reset-password` | Auth | Partial | Yes (recovery session) | — | Session-bound password reset. |
| `/onboarding/consent` | Parent | Completed | Yes | `/preview/family` | Uses `onboarding.module.css`; consent gate before child creation. |
| `/family` | Parent | Completed | Yes | `/preview/family` | Learner cards, working levels, `ChildFormModal`, enter Child Mode. |
| `/dashboard` | Parent | Completed | Yes | `/preview/parent-dashboard` | Sidebar nav, learner switcher, metrics, mastery breakdown, working-level proposals, delete modal. |
| `/child/home` | Child | Completed | Yes | `/preview/child-home` | Avatar header, `StarCounter`, dinosaur hero, Maths & English `SubjectTile`, rewards link, `ParentGateModal`. |
| `/child/subject/[subjectCode]` | Child | Completed | Yes | `/preview/subject` | Room banner with mascot, progress bar, `ProgressTrail`, lesson cards. |
| `/child/lesson/[lessonId]` | Child | Completed | Yes | `/preview/lesson` | 6-step state machine, `YouTubePlayer`, static explanation, `OwlTutor`, `QuestionCard`, `DailyLimitScreen`. |
| `/child/stickers` | Child | Partial | Yes | `/preview/rewards` | Uses cream/ink tokens directly, constrained to `720px` by `.app-shell`. |
| `/admin/content` | Admin | Partial | Yes (admin) | `/preview/admin` | Functional review UI, constrained to `720px` by `.app-shell`, no shared admin nav shell. |
| `/admin/questions` | Admin | Partial | Yes (admin) | `/preview/admin` | Functional review UI, constrained to `720px` by `.app-shell`, no shared admin nav shell. |
| `/admin/tutor` | Admin | Partial | Yes (admin) | `/preview/admin` | Functional monitor UI, constrained to `720px` by `.app-shell`, no shared admin nav shell. |
| `/design` | Dev | Completed | No | `/design` | Full design foundation showcase, contrast rules, density presets, icon grid. |
| `/preview/*` | Dev | Completed (New) | No | `/preview` | 8 isolated synthetic preview routes blocked in production (`NODE_ENV === "production"` -> `notFound()`). |

---

## 2. Existing Design System

Defined in `docs/DESIGN.md`, `tailwind.config.ts`, `src/app/globals.css`, and `src/components/design/*`:

- **Palette tokens:** `cream` (`#FFF8EC`), `paper` (`#FFFFFF`), `ink` (`#2B2A4C`), `ink-soft` (`#5B5A7A`), `sun` (`#FFC233`), `sun-tint` (`#FFF0C2`), `coral` (`#FF6B4A`), `coral-tint` (`#FFE3DC`), `teal` (`#1FB5A3`), `teal-tint` (`#D5F3EF`), `sky` (`#4DA3FF`), `sky-tint` (`#DCEBFF`), `leaf` (`#5CC46B`), `tangerine` (`#FF9F43`).
- **Fonts:** Self-hosted via `next/font/google`: `Fredoka` (600, headings/buttons) and `Andika` (400/700, body/lesson text/numbers).
- **Shape & Depth:** Radii `12px`/`20px`/`28px`, borders `2px` (parent) / `3px` (child), hard offset shadows (`0 3px 0`, `0 5px 0`, `0 8px 0` `#2B2A4C`), press-down state collapsing shadow.
- **Accessibility:** Pinch-zoom enabled (`userScalable=false` removed), `prefers-reduced-motion` override, 3px ink + 3px sun focus ring, `min-h-[48px]` touch target scale, WCAG AA verified contrast (`ink` on all coloured fills).
- **Reusable components (`src/components/design/`):** `Button`, `Card`, `SubjectTile`, `ProgressTrail`, `StarCounter`, `FeedbackBanner`, `SpeakerButton`, `AvatarPicker`, `QuestionOption`.
- **Icons (`src/components/icons/`):** 14 custom SVG icons on a 24px grid with 2.5px stroke.
- **Local artwork (`public/assets/`):** `dino-welcome.webp` (255x344), `owl-teaching.webp` (255x285), `treehouse.webp` (640x322).

---

## 3. Identified Visual & Consistency Problems

1. **Competing design languages (High Priority):**  
   Several CSS modules (`home.module.css`, `dashboard.module.css`, `auth.module.css`, `onboarding.module.css`, `lesson.module.css`, `subject.module.css`, `OwlTutor.module.css`) introduce hardcoded purple tones (`#68429a`, `#43246c`, `#e9ddfa`, `#f1e7ff`, `#dfcfee`), soft blurry shadows (`0 6px 18px #43246c12`), and `!important` overrides that fight `docs/DESIGN.md` and the Tailwind theme tokens.
2. **Brand naming split (High Priority):**  
   `src/app/layout.tsx`, `README.md`, `docs/PRD.md`, and `docs/DESIGN.md` use **KidHubby**, whereas `src/app/page.tsx`, `/auth/login`, `/dashboard`, and `public/assets/README.md` use **Kidzilla**.
3. **Global `.app-shell` width trap (Medium Priority):**  
   `src/app/layout.tsx` wraps every route in `max-w-[720px]`. Only `[data-public-site]` overrides it. As a result, `/admin/content`, `/admin/questions`, `/admin/tutor`, `/child/stickers`, and `/design` are cramped into a 720px column on desktop.
4. **Typography minimum violation (Medium Priority):**  
   `src/components/OwlTutor.module.css` uses `small { font-size: 14px; }`, below `docs/DESIGN.md`'s 16px floor.
5. **Inconsistent auth & admin polish (Medium Priority):**  
   `/auth/forgot-password` uses a raw `<button>` and small back link instead of `<Button>` and the split story/form layout used by `/auth/login` and `/auth/signup`. Admin pages lack a shared sidebar/tab navigation shell.
6. **White text on purple buttons vs design rule (Decision Needed):**  
   The redesigned CSS modules use white text on `#68429a` buttons, whereas `docs/DESIGN.md` specifies `ink` text on flat brand fills (`sun`, `coral`, `teal`).

---

## 4. Missing or Incomplete Screens

- **Child Profile Switcher (standalone):** Currently lives inside `/family` rather than a dedicated kid-friendly picker screen.
- **Loading & Error Boundary Pages:** No root `src/app/loading.tsx`, `src/app/error.tsx`, or `src/app/not-found.tsx` styled in the Kidzilla/KidHubby visual system.
- **Shared Admin Shell:** `/admin/content`, `/admin/questions`, and `/admin/tutor` duplicate header markup instead of sharing `src/app/admin/layout.tsx`.
- **Parent Account Settings / Deletion:** Listed in `docs/BACKLOG.md` pre-launch checklist; no dedicated UI screen yet.
- **Lesson Completion Celebration:** Current completion screen is functional; `docs/DESIGN.md` calls for a single ~1.2s stars burst animation respecting `prefers-reduced-motion`.
- **Read-Aloud Audio Indicator:** `SpeakerButton` is wired to Web Speech or placeholder; visual speaking/paused state polish is pending.

---

## 5. Reusable Component Opportunities

- **`AppShell` / layout-level route groups:** Separate `(public)`, `(child)`, `(parent)`, and `(admin)` route groups so desktop dashboards and admin consoles get full width naturally while child mode retains its 720px–1100px reading column.
- **`StatusBadge`:** Replace repeated inline rounded-full pill markup across family, dashboard, rewards, and admin screens.
- **`EmptyStateCard`:** Standardised mascot + calm copy + single CTA for empty lessons, empty review queues, and no-children states.
- **`LessonStepBar`:** Shared 6-step progress indicator reusable by `/child/lesson/[lessonId]` and `/preview/lesson`.
- **`AdminNav`:** Shared navigation bar/sidebar linking Content Queue, Question Review, and Tutor Monitor.

---

## 6. Prioritised UI Improvements

| Priority | Item | Impact | Effort |
|---|---|---|---|
| **P0** | Resolve brand name (**Kidzilla** vs **KidHubby**) across metadata, UI copy, manifest, and docs | High | Low |
| **P0** | Decide single source of truth for palette (warm cream/sun/coral/teal sticker system in `docs/DESIGN.md` vs purple/soft-shadow CSS modules) and remove `!important` overrides | High | Medium |
| **P1** | Split Next.js route groups / lift `.app-shell` `max-w-[720px]` constraint from admin, dashboard, and design routes | High | Low |
| **P1** | Fix `OwlTutor.module.css` `small` font size from `14px` to `16px` minimum and align `<Button>` styling | Medium | Low |
| **P1** | Add custom `src/app/not-found.tsx`, `src/app/error.tsx`, and `src/app/loading.tsx` | Medium | Low |
| **P2** | Align `/auth/forgot-password` and `/auth/reset-password` with `/auth/login` layout and touch targets (`min-h-[48px]`) | Medium | Low |
| **P2** | Build shared `src/app/admin/layout.tsx` with `AdminNav` and upgrade `/admin/*` table/card layouts | Medium | Medium |
| **P3** | Add reduced-motion-safe 1.2s lesson-complete star celebration and `SpeakerButton` active state | Low | Low |

---

## 7. Proposed Implementation Milestones

- **Milestone 11B — Design Token Reconciliation & Brand Alignment**
  - *Scope:* Align brand naming, decide palette direction (update `docs/DESIGN.md` or refactor CSS modules), remove `!important` overrides, fix `14px` font sizes.
  - *Acceptance:* Zero hardcoded non-token hex colours in CSS modules; all text >= 16px; WCAG AA contrast verified; `/preview` screens visually unified.
- **Milestone 11C — Layout Shells, Error/Loading States & Auth Polish**
  - *Scope:* Route-group width shells for `(public)`, `(child)`, `(parent)`, `(admin)`; custom `not-found.tsx`, `error.tsx`, `loading.tsx`; polish `/auth/forgot-password` and `/auth/reset-password`.
  - *Acceptance:* Admin & parent dashboards use full desktop width cleanly; zero horizontal overflow at `360px`, `768px`, and `1280px`.
- **Milestone 11D — Child & Parent UX Polish**
  - *Scope:* `StatusBadge`, `EmptyStateCard`, lesson completion celebration (respecting `prefers-reduced-motion`), `SpeakerButton` speaking state, keyboard focus walkthrough.
  - *Acceptance:* `npm run lint`, `npm run typecheck`, `npm run test`, and `npm run build` pass; manual visual check across mobile/tablet/desktop widths approved.

---

## 8. Milestone 11B Updates (Completed)

- Standardized official brand name to **Kidzilla** in `layout.tsx`, `public/manifest.json`, `README.md`, `docs/DESIGN.md`, and `/design`.
- Unified CSS & Tailwind tokens around the approved purple/lavender/cream/forest/gold/coral/teal palette (`tailwind.config.ts`, `src/app/globals.css`), with WCAG AA contrast verified mathematically in `tests/design-tokens.test.ts`.
- Removed the global `720px` `.app-shell` width clamp so Parent and Admin dashboards use desktop space effectively.
- Updated `Button`, `Card`, `SubjectTile`, `FeedbackBanner`, `home.module.css`, `dashboard.module.css`, and `OwlTutor.module.css` (fixed `14px` text floor -> `16px`).
- Added `EmptyState`, `StatusBadge`, root `loading.tsx`, `error.tsx`, `not-found.tsx`, shared `src/app/admin/layout.tsx`, and upgraded `/auth/forgot-password`.
- Resolved the 2 pre-existing module-boundary lint errors in `src/app/api/child/tutor/route.ts`.

## 9. Notes on Visual Inspection

Automated headless browser screenshots could not be captured directly in this session because Chrome remote debugging (`DevToolsActivePort`) is disabled on this machine and Playwright is not installed locally (CI installs `playwright@1.58.2` on demand with `--no-save`). All `/preview` routes are verified live on `http://127.0.0.1:3000/preview` and ready for interactive inspection in your browser at mobile (`360px`), tablet (`768px`), and desktop (`1280px+`) widths.
