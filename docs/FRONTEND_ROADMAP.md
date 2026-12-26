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

## 9. Milestone 11C Final Status & Closure (Complete)

### Completed Features
- **Human-centred landing page & brand positioning:** Kido-inspired landing page (`src/app/page.tsx`, `src/app/landing.module.css`) featuring 4 local optimised WebP photographs in `public/assets/children/` (`hero-learning.webp`, `math-learning.webp`, `english-reading.webp`, `parent-child.webp`), with Dino as secondary brand companion and Owl as AI learning companion.
- **Age/grade label removal:** Removed `ages 5–8` and `Grades 1–3` labels from the public landing page while preserving backend curriculum eligibility rules in `supabase/` and `src/modules/`.
- **Unified authentication UI:** Updated `/auth/login`, `/auth/signup`, `/auth/forgot-password`, and `/auth/reset-password` to the shared split story/form layout using unified Kidzilla tokens.
- **Parent registration correction (`/auth/signup`):** Added `Confirm Password` field, independent Show/Hide toggles (`aria-pressed`, `aria-controls`), accessible inline validation (`src/app/auth/signup/validation.ts`), duplicate-submission guard, full-width purple **`Create Account`** button, and unit tests (`src/app/auth/signup/signup.test.ts`).
- **Tablet image framing fix:** Applied `object-position: center 18%` for `560px–899px` in `src/app/auth/auth.module.css` to keep the children's heads framed at `768px` without altering mobile or desktop layouts.
- **Production `/preview` protection (defense in depth):** Added `export const dynamic = "force-dynamic";` in `src/app/preview/layout.tsx` and a production-only `404` return for `/preview/:path*` in `src/middleware.ts`.
- **15-character passphrase-friendly password policy (implemented):**
  - Centralised constants & helpers in `src/modules/identity/password-policy.ts` (re-exported via `@/modules/identity`): `MIN_PASSWORD_LENGTH = 15`, `MAX_PASSWORD_LENGTH = 128`, spaces/passphrases allowed and counted, zero mandatory symbol/number/case rules, never logs passwords.
  - Enforced consistently on `/auth/signup` (`validation.ts` + `page.tsx`), server-side and client-side `/auth/reset-password` (`actions.ts` + `page.tsx`), and local Supabase config (`supabase/config.toml`: `minimum_password_length = 15`).
  - `/auth/login` intentionally has no `minLength` restriction so existing users with shorter passwords are never locked out.

### Final Verification Results
- **ESLint (`npm run lint`):** **Passed** (`✔ No ESLint warnings or errors`).
- **TypeScript (`npm run typecheck`):** **Passed** (`tsc --noEmit`, 0 errors).
- **Complete non-DB unit test suite (`npx vitest run --exclude tests/rls.test.ts --no-file-parallelism`):** **Passed (`11/11` files, `78/78` tests, `19.83s`)** including `tutor.test.ts` (`9/9`, `6640ms`), `signup.test.ts` (`10/10`), and `reset-password.test.ts` (`5/5`). *(Sequential mode avoids 2-core CPU contention between programmatic ESLint in `tutor.test.ts` and parallel Vitest workers.)*
- **Deferred database integration tests:** `tests/rls.test.ts` (`16` tests) deferred while Docker/local Supabase are intentionally stopped. Existing RLS test password (`"TestPassword123!"`) is 16 characters and already satisfies the 15-character minimum.
- **Production build (`npm run build`):** **Passed** (`39` static pages generated; all `9` `/preview/*` routes marked `ƒ` dynamic).
- **Production server check (`next start` on `127.0.0.1:3005`):**
  - `GET /`, `/auth/login`, `/auth/signup`, `/auth/forgot-password`, `/auth/reset-password` → **HTTP 200**
  - `GET /preview`, `/preview/child-home`, `/preview/admin`, and `GET /preview` (`RSC: 1`) → **HTTP 404**

### Mandatory Hosted Supabase Pre-Launch Security Tasks (Also Tracked in `docs/BACKLOG.md`)
- Configure hosted Supabase Auth `Minimum password length = 15`.
- Enable **compromised / leaked password detection** (HaveIBeenPwned / GoTrue breached-password protection).
- Keep `/auth/login` free of client-side minimum-length blocking for backwards compatibility.

### Remaining Hardcoded Colours (Scheduled for Later Frontend Milestones)
- `src/app/child/subject/[subjectCode]/subject.module.css`
- `src/app/child/lesson/[lessonId]/lesson.module.css`
- `src/app/onboarding/onboarding.module.css`

## 10. Milestone 11D — Parent Dashboard Development (Approved & Closed)

### Implemented Features
- **Shared production/preview dashboard component (`src/components/ParentDashboardView.tsx`):** Reused by both `/dashboard` and `/preview/parent-dashboard` using unified Kidzilla tokens (`#68429A` purple, `#FFF8E7` cream, soft lavender, forest, gold, coral, teal), `Button`, `Card`, `FeedbackBanner`, `EmptyState`, `StatusBadge`, `StarCounter`, `AVATAR_PALETTE_OPTIONS`, `BADGE_CATALOG`, and `ChildFormModal`.
- **Responsive navigation (`src/app/dashboard/dashboard.module.css`):** Sticky left sidebar (`>=1024px`) and clean wrapping top nav (`360px`/`768px`) with all 6 sections: **Overview**, **My Children**, **Learning Progress**, **Achievements**, **Settings**, and **Logout**.
- **Dashboard overview & weekly activity:** Personalised parent greeting, Add Child & Continue Learning CTAs, 4 summary metric cards (Lessons Completed, Active Time Today, Active This Week, Stars & Badges), 7-day weekly bar chart built from `recentActivity`, and Working-Level Proposals card.
- **Child profile management & achievements:** Child cards showing avatar, school grade, subject working levels/accuracy, `StarCounter`, Enter Child Mode (via existing `/api/family/enter-child-mode`), View Progress, Edit Profile (`ChildFormModal`), and permanent deletion confirmation modal (with explicit consequences, cancellation, and duplicate-submit guard). Achievements section renders real earned/locked badges from `BADGE_CATALOG` and points ledger totals.
- **Extended analytics loader (`src/modules/analytics/dashboard.ts`):** Added `starsTotal`, `pointsTotal`, and `badges` reads from `points_ledger` and `badges` while preserving the strict raw-table isolation invariant (verified by `analytics.test.ts`). No new DB migrations added.
- **States & safety:** Honest empty states for new accounts with 0 children or < 3 attempts, loading skeleton card, error recovery banner with retry, and consent-gate enforcement before child creation. Synthetic fixture data exists **only** in `/preview/fixtures.ts` (blocked by `HTTP 404` in production).

### Final Acceptance Audit & Verification Results
- **Approved Milestone 11C push:** Fast-forwarded `1c37e8c..1a06995` to `origin/feat/frontend-experience`.
- **ESLint (`npm run lint`):** **Passed** (`0` warnings / `0` errors).
- **TypeScript (`npm run typecheck`):** **Passed** (`tsc --noEmit`, `0` errors).
- **Sequential non-DB unit test suite (`npx vitest run --exclude tests/rls.test.ts --no-file-parallelism`, dev server stopped):** **Passed (`11/11` files, `78/78` tests)** including `tutor.test.ts` (`9/9`, `5.2s`) and `analytics.test.ts` (`4/4` confirming raw-table isolation).
- **Production build (`npm run build`):** **Passed** (`39` static pages; all `9` `/preview/*` routes marked `ƒ` dynamic).
- **Production `/preview` check (`next start` on `127.0.0.1:3005`):** `/` & `/auth/*` returned **HTTP 200**; `/preview`, `/preview/parent-dashboard`, and `/preview/parent-dashboard` (`RSC: 1`) returned **HTTP 404**.
- **Functional & visual acceptance audit (headless Chromium CDP across `360px`, `768px`, `1440px`):** **Passed `12/12` interactive checks** (navigation across all 6 sections, child switching, Add/Edit Child, Continue Learning, Enter Child Mode, View Progress, Working-level proposals, Achievements, Parental consent settings, Daily learning limits, Logout, and Permanent child deletion confirmation/cancel + duplicate-submit guard).
- **Data security review:** Verified parent ownership and child-level data isolation compatibility for `points_ledger` and `badges` queries, zero client-side service-role credentials, zero production reliance on preview fixtures, and preserved raw-table isolation. Logged a **Rewards Security Launch Gate (RLS Audit)** item in `docs/BACKLOG.md` to investigate whether authenticated parents can directly award points or badges through existing `INSERT` RLS policies on `points_ledger` and `badges`.

### Features Awaiting Live Database Integration
- Real parent auth session, `consents` rows, `children` / `child_subject_levels` CRUD, `child_daily_summary` / `child_objective_summary` projections, `badges` / `points_ledger` reads, `working_level_proposals` accept/dismiss, `/api/family/enter-child-mode`, `/api/family/settings`, `/api/family/children/[id]` deletion, and deferred `tests/rls.test.ts` (`16` DB integration tests — pending Docker/local Supabase).
