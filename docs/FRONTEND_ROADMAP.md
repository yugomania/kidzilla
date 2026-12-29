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

## 11. Milestone 11E — Children's Home Dashboard & Subject/Lesson Selection (Final Acceptance Audit Complete, Uncommitted)

### Implemented Features
- **Pure curriculum progression & extensible subject metadata (`src/modules/curriculum/progression.ts`):** Re-exported through `@/modules/curriculum` with `computeLessonProgression`, `selectContinueLearningTarget`, `getSubjectDisplayMeta` (supports Mathematics, English, and clean fallbacks for future subjects), and `formatGradeLevelLabel`. Covered by `src/modules/curriculum/progression.test.ts` (`11/11` tests including subject isolation, working-level transition isolation, replayability/eligibility, and immutability).
- **Shared child navigation (`src/components/ChildNavBar.tsx`):** Accessible, large-touch-target (`>= 48px`) navigation with **Home**, **Subjects**, **My Achievements**, `StarCounter`, and **Parents** (always opens `ParentGateModal` for secure exit to Parent Mode).
- **Tokenised design components (`SubjectTile.tsx`, `ProgressTrail.tsx`):** Widened `SubjectTile` to support extensible subjects, working-level pills, and dot caps (max 6 dots + `+N`). Updated `ProgressTrail` to unified `var(--kz-*)` tokens with `disabled`/`aria-disabled` locked nodes, and **removed continuous `animate-pulse` from the Next Up node** in favour of a stable purple circle, crisp gold ring (`ring-4 ring-gold`), and gold star icon.
- **Shared `ChildHomeView.tsx` & `ChildSubjectView.tsx`:** Reused identically by production (`/child/home`, `/child/subject/[subjectCode]`) and isolated development previews (`/preview/child-home`, `/preview/subject`):
  - Personalised welcome card (avatar, first name, encouraging message, stars, stickers, streak, points, `SpeakerButton`, Dino mascot).
  - Prominent **Continue Learning** card driven by `selectContinueLearningTarget` (with honest All Caught Up / Empty states, zero fabricated production progress).
  - Data-driven **Subject Selection** cards (Number Workshop / Story Treehouse, extensible for future subjects) and **Learning Journey** preview with 3-state legend.
  - Subject rooms displaying Working Level badge, accessible `role="progressbar"`, `ProgressTrail`, and ordered topic/lesson cards distinguishing **Completed** (`Play Lesson Again`), **Next Up / Available** (`Start Lesson`), and **Locked** (genuinely `disabled`, non-navigable, friendly unlock hint).
  - Explicit Loading, Empty, Error (with Retry), and `DailyLimitScreen` states.
- **Zero hardcoded colours or `!important` overrides:** Upgraded `src/app/child/home/home.module.css` and fully rewrote `src/app/child/subject/[subjectCode]/subject.module.css` to strictly use `var(--kz-*)` design tokens.

### Progression Rules & Authoritative Sources
- **Authoritative curriculum & working levels:** `fetchLessonsForChildSubject` (`src/modules/curriculum/index.ts`) resolves `child_subject_levels.working_level` per child and subject (falling back to `schoolGrade` only when no row exists) and loads ordered `levels → subjects → strands → topics → lessons`.
- **Authoritative completion history:** Production pages read append-only `learning_events` scoped by `child_id` (`lesson_completed` or `step_transition` with `toStep === "completed"`).
- **Presentation-layer scope:** `computeLessonProgression` and `selectContinueLearningTarget` are pure ordering/presentation helpers. They do **not** override `child_subject_levels` resolution, advisory mastery updates (`src/modules/assessment/mastery.ts`), or `objective_prerequisites` revision suggestions (`src/modules/analytics/dashboard.ts`). Completed lessons remain replayable; locked lessons remain non-interactive in dashboard and subject UI controls; Continue Learning only targets the first `"available"` lesson.

### Child Safety Verification
- **Child Mode isolation (`src/middleware.ts`):** Enforces `HttpOnly` `kidhubby_active_child_id` cookie owned by `user.id` across `/child/*`; blocks `/dashboard`, `/family`, `/onboarding`, `/admin`, and `/api/family/*` (except `/api/family/exit-child-mode`) while Child Mode is active (`403` for API, redirect to `/child/home` for pages).
- **Active child ownership:** `/api/child/active-child` validates `children.parent_id === user.id` and `canAccessChildProfile` server-side before returning the active profile; client pages re-check ownership.
- **Parent Gate unlock:** `ParentGateModal` submits to `/api/family/exit-child-mode`, which verifies the arithmetic answer server-side before clearing the cookie.
- **Daily learning limits:** Enforced in `ChildHomeView` (disables Start Next Lesson CTA + calm notice), `ChildSubjectView` (`DailyLimitScreen`), and `performLessonTransition` (`enforceDailyTimeLimit`).
- **Zero synthetic fixtures in production:** `git grep` confirmed `fixtures` is imported **only** under `src/app/preview/*` (which returns `HTTP 404` in production).

### Security & Learning-Integrity Corrections Implemented (Milestone 11E Follow-Up)
- **Authoritative Server-Side Lesson Eligibility (`src/modules/curriculum/eligibility.ts` + `src/lib/supabase/child-access.ts`):**
  - `evaluateLessonEligibility` enforces valid UUID lesson ID (`400`), lesson existence (`404`), current subject working level (`403 wrong_working_level`), sequential progression within that working level (`403 lesson_locked`, completed lessons remain replayable), and daily learning limits (`403 daily_limit_reached`, allowing active in-progress `practising`/`assignment` steps to finish cleanly).
  - Protected server endpoints: `GET /api/child/lessons/[lessonId]`, `POST /api/child/lessons/[lessonId]/transition`, `POST /api/child/lessons/[lessonId]/attempt` (server-side answer evaluation via `evaluateAnswer`), and refactored `POST /api/child/tutor`. Denied responses never include lesson content.
  - `src/app/child/lesson/[lessonId]/page.tsx` now hydrates, transitions, and submits attempts strictly through these server endpoints instead of direct client-side curriculum/assessment writes (reducing First Load JS from `213 kB` to `137 kB`).
  - *Policy nuance:* Sequential completion within the child's current subject `working_level` is enforced server-side (matching the Milestone 11E UI); `objective_prerequisites` and mastery remain advisory for revision suggestions and working-level proposals per PRD §8.4.
- **Current-Version Parental Consent Enforcement (`src/modules/identity/consent.ts`):**
  - Added `evaluateParentalConsent` and `checkParentCurrentConsent` (fails closed on query error; handles `missing`, `outdated`, and `revoked` statuses).
  - Enforced consistently across `POST /api/family/enter-child-mode`, `GET /api/child/active-child`, all child lesson/transition/attempt/tutor APIs, `/onboarding/consent`, `/family`, `/dashboard` (also fixing the `consented_at` → `agreed_at` column bug), `/auth/login`, and `/auth/callback`.
  - When consent becomes missing/outdated/revoked during an active Child Mode session, the server returns `403 CONSENT_REQUIRED` and **preserves `ACTIVE_CHILD_COOKIE`** so the child cannot bypass Parent Gate; child pages render `ConsentRenewalRequiredScreen` requiring `ParentGateModal` before navigating to `/onboarding/consent`.
- **Minor Branding Correction:** Replaced `"KidHubby Treehouse Sticker Book"` with `"Kidzilla Treehouse Sticker Book"` in `src/app/child/stickers/page.tsx` (footer only; no redesign).

### Parent Gate Security Assessment (No Code/Migration Changes Yet)
- The current arithmetic challenge (`src/modules/identity/parent-gate.ts`) provides **accidental-navigation friction only**, not meaningful parental authorisation:
  - Capable 7–8 year olds, older siblings, or calculator users can solve 2-digit addition/subtraction and basic multiplication.
  - Challenges are client-generated with no server-issued signed nonce, so a direct `POST /api/family/exit-child-mode` with any valid question/answer pair passes with zero rate-limiting or lockout.
  - Unlocking Child Mode exposes permanent child deletion, account settings, and admin routes.
- **Recommendation (logged in `docs/BACKLOG.md`, pending approval):** Implement a server-hashed 4–6 digit **Parent PIN** (with attempt throttling/lockout and password fallback) for exiting Child Mode, plus **Supabase password reauthentication** for high-risk actions.

### Final Verification Results (After Security Hardening)
- **Milestone 11D commit & push:** `2e38a83` fast-forward pushed (`1a06995..2e38a83`) to `origin/feat/frontend-experience`.
- **ESLint (`npm run lint`):** **Passed** (`0` warnings / `0` errors).
- **TypeScript (`npm run typecheck`):** **Passed** (`tsc --noEmit`, `0` errors).
- **Sequential non-DB unit tests (`npx vitest run --exclude tests/rls.test.ts --no-file-parallelism`):** **Passed (`15/15` files, `109/109` tests, `24.65s`)** — including mocked regression tests in `src/lib/supabase/child-access.test.ts` (`8/8`), `src/modules/curriculum/eligibility.test.ts` (`7/7`), `src/modules/identity/consent.test.ts` (`5/5`), `src/modules/curriculum/progression.test.ts` (`11/11`), and `src/modules/tutor/tutor.test.ts` (`9/9`, `8900ms`). *Mocked unit/guard tests are strictly separated from live Postgres RLS verification.*
- **Production build (`npm run build`):** **Passed** (`39` static pages; all `9` `/preview/*` routes marked `ƒ` dynamic).
- **Production `/preview` 404 check (`next start` on `127.0.0.1:3005`):** `/` & `/auth/login` → **HTTP 200**; `/preview`, `/preview/child-home`, `/preview/subject`, and `/preview/child-home` (`RSC: 1`) → **HTTP 404**.
- **Headless Chromium functional & accessibility audit (`360px`, `768px`, `1440px`):** `14/14` functional checks, `nextUpAnimation: "none"`, keyboard Tab focus (`solid 3px`), `prefers-reduced-motion` (`1e-05s`), `role="progressbar"` ARIA, zero overflow, zero broken images, zero touch targets `< 48px`, and zero visible fonts `< 16px` verified prior to server-route wiring.

### Remaining Security Notes & Deferred Live DB Verification
- **Postgres-level enforcement:** Direct PostgREST/Supabase client RLS policies do not yet enforce `consents.consent_version` or sequential lesson eligibility (enforced in Next.js server routes; DB-level enforcement requires an approved migration — tracked in `docs/BACKLOG.md`).
- **Deferred live DB integration tests:** `tests/rls.test.ts` (`16` tests) and live verification of Child Mode cookies, `consents`, `child_subject_levels`, `learning_events`, `syncChildRewards`, `checkChildDailyTimeLimit`, and new `/api/child/lessons/*` endpoints remain deferred while Docker/WSL2/local Supabase are stopped.
- **Remaining hardcoded colours:** `src/app/child/lesson/[lessonId]/lesson.module.css` (Milestone 11F) and `src/app/onboarding/onboarding.module.css`.

## 12. Milestone 11E.3 — Controlled Assessment Integrity Integration Candidate (`feat/11e-assessment-integration`, Unpushed)

- **Isolated worktree:** `C:\Users\PC\kidzilla-11e-integration` branched from verified CI checkpoint `d2f43b7` (original `c:\Users\PC\kidzilla` workspace and backup `C:\Users\PC\kidzilla-11e-backup-20261226` remain intact).
- **Selectively adopted from `origin/fix/assessment-integrity` (no blind merge, no local DB migration run):**
  - `supabase/migrations/20261217000001_verified_attempts.sql` (`attempts.submission_id`, unique `(child_id, submission_id)`, `save_verified_attempt` RPC for `service_role`)
  - `supabase/migrations/20261217000002_assessment_access.sql` (`questions` `SELECT` restricted to `is_admin()`, `attempts` `INSERT` revoked from `anon, authenticated`, restrictive policy blocking `practice_attempt` / `assignment_completed` inserts on `learning_events`)
  - Strict decimal validation in `src/modules/assessment/index.ts` + 17 test cases in `src/modules/assessment/assessment.test.ts`
  - Updated `tests/rls.test.ts` assessment-access assertions & `serviceClient` helper calls
  - Async `QuestionCard.tsx` submission with `pending` / `retry` refs (`crypto.randomUUID()` `submissionId`) and zero client-side ground-truth evaluation (preserving `QuestionCard.module.css`)
- **Unified API contract (single authoritative surface, zero duplicate endpoints):**
  - `GET /api/child/lessons/[lessonId]`: runs `requireEligibleChildLesson`, acquires `service_role` only after auth/ownership/consent/UUID succeed, returns `sanitizeLessonBundleForChild` (`correctAnswer: ""`, `explanation: ""`, `crypto.randomInt` shuffle for `tap_to_match`).
  - `POST /api/child/lessons/[lessonId]/attempt`: enforces same-origin, UUIDs, eligible lesson, approved question belonging to that lesson, strict `evaluateAnswer`, atomic `save_verified_attempt` RPC (`409 SUBMISSION_CONFLICT` on conflicting `submissionId` reuse), advisory mastery refresh, and daily limit check.
  - `POST /api/child/lessons/[lessonId]/transition`: enforces `auth.sessionProgress.currentStep === fromStep` (`409 STEP_MISMATCH`), removes trust in client-supplied `assignmentScore`, verifies assignment completeness and computes score strictly from current-run first verified attempts (`evaluateCurrentRunAssignment`), and fixes the `attempts.attempted_at` query column bug in `fetchLessonSessionProgress`.
- **Live PostgreSQL integration test status:** `tests/rls.test.ts` now includes an explicit live Postgres test for both assessment migrations, `save_verified_attempt` atomic persistence (`attempts` + `learning_events`), duplicate `submission_id` idempotency, conflicting `submission_id` rejection, draft question rejection, and denial of direct client `attempts`/assessment-event writes and `questions` reads. **Important:** Mocked unit and route tests do **not** demonstrate PostgreSQL transaction safety, locking, or RLS enforcement; live verification requires running `tests/rls.test.ts` in CI (or local Supabase when enabled).
- **Remaining concurrency & write-path blockers (for Milestone 11E.4 — requires approval, NO new migration created yet):**
  - Timestamp-based lesson run boundaries lack `FOR UPDATE` row locking and a dedicated `lesson_runs` identifier, so concurrent requests could race on transitions or completion.
  - `learning_events` still permits `authenticated` `INSERT` for `step_transition` and `lesson_completed` events; `points_ledger`, `badges`, and `objective_mastery` still permit `authenticated` `INSERT` (reward issuance is not yet database-locked).
  - Proposed Milestone 11E.4 migration: add `lesson_runs` table (`FOR UPDATE` locking + partial unique active run index), nullable `attempts.run_id` / `learning_events.run_id` FKs, `complete_verified_lesson_run` transactional RPC, and revoke direct `authenticated` `INSERT` on unverified `learning_events`, `points_ledger`, `badges`, and `objective_mastery`.

## 13. Milestone 11E.4 — Verified Lesson Runs & Rewards Integrity (`feat/11e-assessment-integration`, Dev & Remote CI)

- **Baseline:** Draft PR #3 opened for commit `642e7da`; GitHub Actions Run #49 passed all **142** automated tests (including **17** live Postgres integration tests).
- **Approved migrations (dev & remote CI only — no production DB changes):**
  - `supabase/migrations/20261226000001_verified_lesson_runs.sql`:
    - `public.lesson_runs` with `current_step` / `status` checks, `assignment_score`/`assignment_total`, partial unique active-run index `lesson_runs_one_active_per_child_lesson` on `(child_id, lesson_id) WHERE status = 'active'`, owner-scoped `SELECT` RLS, and `REVOKE INSERT, UPDATE, DELETE` from `PUBLIC, anon, authenticated`.
    - Backward-compatible nullable `run_id` FKs + indexes on `public.attempts` and `public.learning_events` (existing rows retain `run_id IS NULL`).
    - Four `service_role`-only `SECURITY INVOKER` PL/pgSQL RPCs (`REVOKE ALL` from `PUBLIC, anon, authenticated`, `GRANT EXECUTE` to `service_role`), keeping existing 6-arg `save_verified_attempt` intact: `start_lesson_run`, `save_verified_run_attempt` (stage check + `FOR UPDATE` + `submission_id` idempotency/conflict + `run_id` matching), `transition_lesson_run` (`FOR UPDATE` + strict linear step edges), and `complete_verified_lesson_run` (`FOR UPDATE`, stale-run check, first-chronological-attempt server scoring strictly scoped to `run_id`, atomic `step_transition` + `lesson_completed` writes, idempotent replay).
  - `supabase/migrations/20261226000002_events_rewards_mastery_access.sql`:
    - Drops client write policies and executes `REVOKE INSERT, UPDATE, DELETE FROM PUBLIC, anon, authenticated` on `public.learning_events`, `public.points_ledger`, `public.badges`, and `public.objective_mastery` while keeping owner-scoped `SELECT` RLS intact.
- **Read-only client rewards & legacy incomplete session handling:**
  - Added read-only `fetchChildRewards` in `src/modules/rewards/index.ts` and switched `/child/home`, `/child/subject/[subjectCode]`, and `/child/stickers` off `syncChildRewards`.
  - `/api/family/settings` uses `createServiceRoleClient()` (strictly after parent auth and `.eq("parent_id", user.id)` ownership check) for timezone-triggered reward sync and projection rebuilds.
  - `GET /api/child/lessons/[lessonId]` is strictly read-only (`fetchLessonSessionProgress` queries active `lesson_runs` + scoped `attempts` and never creates a run on page load/refresh).
  - **Legacy incomplete sessions (`run_id IS NULL`):** Historical rows in `learning_events` and `attempts` are preserved untouched (never fabricated or deleted). Completed legacy lessons continue counting in `extractCompletedLessonIds`. Incomplete legacy sessions without an active `lesson_runs` row return `currentStep: "not_started"` / `runId: null` on read so the learner starts a clean, verified run on explicit Start.
- **Remaining launch-security tasks (out of scope for 11E.4):** Parent Gate PIN / password reauthentication, persisted consent revocation (`revoked_at`), broader DB-level `consents.consent_version` RLS enforcement, and production DB migration rollout.
- **Milestone 11E Final Closure (Verified):** Approved checkpoint `c600355` on `feat/11e-assessment-integration` (Draft PR #3). GitHub Actions Run #51 passed all **145** automated tests, including **18** live PostgreSQL integration tests, plus build and browser smoke tests.

## 14. Milestone 11F — Lesson Player & Owl Tutor Experience (`feat/11e-assessment-integration`, Approved & Committed)

- **Shared `LessonPlayerView.tsx` & tokenised CSS modules:**
  - Rewrote `src/app/child/lesson/[lessonId]/lesson.module.css`, `src/components/OwlTutor.module.css`, and `src/components/QuestionCard.module.css` strictly using unified `var(--kz-*)` tokens (zero hardcoded hex, zero `!important`, `prefers-reduced-motion` honoured).
  - Non-interactive 6-stage progress rail (`<ol aria-label>` with `aria-current="step"`, never clickable so required lesson steps cannot be skipped).
  - Child-centred subject imagery (`/assets/children/math-learning.webp`, `/assets/children/english-reading.webp`, `object-cover object-top`), Dino welcoming/celebrating, Owl teaching inside Stage 3.
  - All child touch targets `>= 48px` (buttons `>= 56px`, primary CTAs `>= 60px`, question options `>= 72px`) and minimum font size `>= 16px` (`>= 24px` lesson copy, `>= 32px` math keypad).
- **Owl Tutor (`src/components/OwlTutor.tsx`):**
  - Approved preset buttons only (`"Explain simply"` and `"Show an example"`), `TUTOR_FREE_TEXT_ENABLED=false` preserved, zero external AI/RAG calls.
  - Supports `onAskOverride` strictly for deterministic offline preview replies in `/preview/lesson`; production continues calling `POST /api/child/tutor`.
- **Assessment Security & Error Recovery:**
  - Reuses existing verified `lesson_runs` APIs (`/api/child/lessons/[lessonId]{,/attempt,/transition}`); zero client-side ground truth evaluation; preserves `submissionId` retry ref (`QuestionCard` keeps selected answer intact on `saveError` and invites **"Try Saving Again"**).
  - Explicit recovery states: `loading`, `consent_required`, `daily_limit`, `network_error`, `stale_session`, `unavailable_or_locked`, `isResumedSession`, and `syncPending`.
  - **Partial completion sync recovery (zero new migrations):** After `complete_verified_lesson_run` succeeds, `syncChildRewards` and `buildChildProjections` run in independent `try/catch` blocks; transient failures return HTTP `200` (`nextStep: "completed"`, verified score, `rewardsSynced`, `projectionsSynced`, `syncPending: true`) and offer an idempotent **"Retry Rewards Sync"** action reusing the exact same completed `runId`. Also returns `nextRecommendedLesson` without exposing answers.
  - **Proposed separate migration (NOT created — requires approval):** For durable background reconciliation across closed tabs, add nullable `rewards_synced_at` and `projections_synced_at` columns to `public.lesson_runs` plus a scheduled idempotent reconciliation job.
- **Development previews:** `/preview/lesson` (all 6 stages + subject switch + all error/recovery states + temporary save-error simulation) and `/preview/assessment` (all 4 MVP question types + stage toggle + fail-next-save retry simulation) reuse exact production components with synthetic fixtures only.
- **Final Visual Polish & Acceptance Results:**
  - Cross-browser Kidzilla purple `<progress>` bar styling (`var(--kz-purple)` on `var(--kz-lavender)` track with `::-webkit-progress-bar`, `::-webkit-progress-value`, and `::-moz-progress-bar`) confirmed in `QuestionCard.module.css` and screenshots.
  - Safe daily-limit reward-sync retry (`completedRunIdForSyncRetry`) allows idempotent sync retry strictly for an exact already-completed `lesson_runs` record without starting a new lesson or changing verified scores; durable background reconciliation recorded in `docs/BACKLOG.md` Pre-Launch Checklist (no new migrations).
  - Visually approved across all 6 lesson stages, all 4 MVP assessment question types, Owl Tutor preset-only help, error/recovery states, and `360px`/`768px`/`1440px` viewports.
  - Final local verification: `secret:scan` PASS, `lint` PASS (`0` warnings/errors), `typecheck` PASS (`0` errors), non-DB `vitest` PASS (`15/15` files, `129/129` tests), `next build` PASS (`39` static pages; all `9` `/preview/*` routes `ƒ` dynamic), production preview-404 & browser smoke PASS, and live Playwright check on `127.0.0.1:3001` PASS (zero overflow, broken images, fonts `< 16px`, touch targets `< 48px`, or runtime errors). Remote CI verified via Draft PR #3 on `feat/11e-assessment-integration`.

### Remote closure of Milestone 11F

- Commit `597406e`, Draft PR #3, [CI #52](https://github.com/yugomania/kidzilla/actions/runs/52337275406): **147/147 tests passed**, including **18/18 live PostgreSQL RLS tests**, plus secret scans, lint, typecheck, production build and browser smoke.
- First CI attempt failed before tests because the runner could not start Supabase (Docker image pull rate limits and port 54322 already in use). Re-running the same commit succeeded without weakening the workflow or changing lesson code.

## 15. Milestone 11G — Gamification & Rewards (Isolated Review Candidate)

- Shared `StickerBookView` serves the production child Sticker Book and development-only synthetic preview (same responsive component at `/child/stickers` and `/preview/rewards`). It displays canonical total stars, points, daily rhythm and four collectible badges with distinct earned/to-discover states, simple progress and child-safe copy. Empty, loading and retryable network states deliberately avoid fake totals. No purchasing, leaderboards, punitive streak language or reward pressure.
- Server-only `GET /api/child/rewards` resolves the active learner from the existing HttpOnly Child Mode cookie and enforces authenticated ownership and current parental consent via `requireAuthorizedChildSession`. It reads only existing RLS-scoped reward records and returns a minimal child identity plus reward summary. It cannot award points, create lessons, accept a client-selected child, or change learning limits.
- Reward read/verification query failures now propagate as recoverable errors instead of silently showing zero totals or reporting synchronization success. The first three-day sticker timestamp reflects the actual first consecutive milestone even when earlier dates contain gaps; event order is deterministic. Existing append-only reward keys, bonus amounts, best-star replay and server-only writes remain unchanged.
- Completion copy distinguishes a lesson's verified star rating from the total saved stars so replays are not described as double awards. The next-lesson CTA is suppressed when the daily limit is already known to have been reached.
- Shared Parent Gate UI now requires a successful server response before navigating out of Child Mode. Development-only previews use local synthetic gate feedback with no live session/API mutation. This is a fail-closed UX correction, **not** the separately tracked stronger Parent PIN/password reauthentication.
- Verification on the isolated cloud branch: secret scan, lint, typecheck, production build (40 static pages), **136/136 non-database tests** (16 files), production browser smoke (15 page/viewport checks + 7 preview-404 checks including the rewards RSC route), and new Playwright Sticker Book preview tests at 360px/768px/1440px (populated, first visit, all earned, loading, error/retry, learner switch, gate, no live API calls, no viewport overflow, small fonts/targets, broken artwork or uncaught runtime errors). This includes additional route unit tests and live RLS route assertions in the existing CI suite; **fresh remote CI remains the independent live database gate**.
- No deployment, merge, production DB access, migrations, dependency upgrades or RAG work. Visual review remains open to the owner. The approved 11F remote branch and previous local workspaces remain untouched.

### Remote closure of the 11G review candidate

- Draft PR #4, `cd90b0f7612f876b659efb42ddec8156ad62954e`, [CI #53](https://github.com/yugomania/kidzilla/actions/runs/52340294426): **154/154 tests passed**, including 18/18 live PostgreSQL tests and the new real authenticated rewards-route ownership assertions. Secret scans, lint, typecheck, build and browser smoke all passed. The owner visual approval and merge remain pending.

## 16. Milestone 11H — Admin Curriculum Readiness & Review Navigation (Isolated Review Candidate)

- Shared admin navigation adds the new curriculum readiness area and marks the active route accessibly. `/admin` routes to `/admin/curriculum`; the Family Hub exposes it only for admins.
- Read-only `GET /api/admin/curriculum` uses the existing server admin/Child Mode guard and RLS-scoped client. It reads only curriculum metadata, with deterministic pagination in 500-row pages, no child records or question answer keys, and no-store responses. Failed or incomplete reads show an error, not false zero/ready counts.
- `buildCurriculumReadiness` checks stored level/subject/strand/topic relationships, lesson explanation and objectives, non-sample approved practice/assignment question counts (at least 5 of each), and matching reviewed primary/backup video candidate metadata (approved, made for kids, captions, embeddable; excludes placeholders or mismatched candidates). This is a content checklist, **not** a claim that content is pilot-ready, independently revalidated or published. The report identifies sample lessons, drafts and video review backlog.
- Shared `AdminCurriculumView` and synthetic-only `/preview/curriculum` show summary cards, grade/subject/status/search filters, lesson hierarchy/details, explicit checklist gaps, responsive accessible inputs, loading/empty/retry states, and links into the existing content and question management screens. Live queue links preselect the relevant lesson on initial load, and discovery targets the selected lesson rather than silently running across all lessons.
- Existing admin content/question/tutor queue reads now fail explicitly on query errors; initial failed loads hide mutation controls and offer Retry. Quota reads fail closed rather than assuming zero use if the database is unavailable.
- **Deferred curriculum publishing/CRUD:** the current database exposes lessons to child loaders immediately and has no draft/published lesson lifecycle. Creating, deleting or republishing hierarchy/lesson/objective records safely needs a separate draft/publish and historical-run preservation design. No new unsafe mutation route was added; existing approved video and question-review tools remain available.
- Cloud verification: secret scan, lint, typecheck, 146/146 non-DB unit tests (18 files), 43-page production build, 15 responsive production browser checks and 9 preview-404 checks, and real browser tests across 360px/768px/1440px on the shared curriculum view (filters, details, empty/loading/retry, queue navigation, isolated network, fonts, targets and overflow) plus regression of the 11G rewards view. Added real admin-only/RLS route checks for fresh remote CI.
- No schema/dependency changes, production access, live content mutations, merge, deployment, or RAG. Owner visual review remains pending.

## 17. Pre-Launch Framework Security Checkpoint (Isolated Candidate)

- A production `npm audit --omit=dev` on the integrated 11H baseline identified 3 vulnerable packages (1 critical, 2 high). The pinned Next.js 15.1.7 is in the affected version ranges of [React Flight remote code execution](https://github.com/advisories/GHSA-9qr9-h5gf-34mp) and [middleware authorization bypass](https://github.com/advisories/GHSA-f82v-jwr5-mffw). This is a dependency advisory finding, not a claim that any instance was compromised.
- In an isolated review branch, pinned Next.js and its ESLint configuration to the audit-recommended same-major versions **15.5.31**, updating only associated dependencies (including Sharp). Added a narrowly-scoped override for Next.js's nested PostCSS **8.5.35** because the Next.js update alone still resolved the vulnerable nested 8.4.31. No upgrade to Next 16, schema changes, production deployment, or modification of earlier milestone branches.
- After a clean lockfile install, `npm audit --omit=dev` reported **0 vulnerabilities**. Full development audit still reports five development-only package advisories (including Vitest and Windows cross-spawn); a separate test-toolchain repair is tracked so the validated production repair remains reviewable.
- Local verification: repo secret scan, lint, typecheck, 146/146 non-DB tests and 43-page production build passed. Real Chromium checks verified 15 public/auth page-viewport checks, nine production preview 404 checks, plus unauthenticated admin page/child page redirects and admin/child API 401 responses. Fresh remote CI on Node 22 remains the independent live DB and build gate.

### Isolated development-toolchain follow-up

- The production repair is unchanged. A separate commit moves Vitest from 3.2.7 to the smallest reviewed safe major, pinned 4.1.12; keeps the existing `vite-node` 3.2.4 explicitly installed so the Tutor Gateway offline evaluation command continues working; and applies narrow transitive overrides for cross-spawn 7.1.1 and TypeScript-ESLint's minimatch 11.0.10.
- Clean dependency installation, full `npm audit` and production `npm audit --omit=dev`: **zero reported vulnerabilities**. Secret scan, lint, TypeScript, all 146 non-DB tests and all 30 offline stub Tutor evaluation cases passed. No live AI service, RAG or database writes were used. Fresh Node 22 live-DB CI remains required.

### 11H remote acceptance and framework repair CI note

- [CI #54](https://github.com/yugomania/kidzilla/actions/runs/52342444452), commit `6b476837`, Draft PR #5: **164/164 tests passed**, including 18/18 live database tests, plus build and browser smoke. Curriculum publishing/CRUD remains explicitly separate from this read-only readiness candidate.
- [CI #55](https://github.com/yugomania/kidzilla/actions/runs/52343511785), framework repair `c72d41e`, Draft PR #6: independently passed 164/164 tests including live RLS, lint/typecheck, secret scans and build. The final browser setup failed on an **unlocked npm re-install** requesting unavailable `@typescript-eslint/scope-manager@8.78.0`. This is not a passing CI run. The next candidate pins the browser test runner in the lockfile so CI no longer re-resolves dependencies after the build.

## 18. Milestone 11I — Accessibility, Responsive Polish & Reproducible CI (Review Candidate)

- Replaced **37 nested Link/Button patterns** across child, parent, admin, preview and error screens with a shared semantic `ButtonLink`. Navigation is a single native anchor; action controls are native buttons; locked lessons remain disabled and non-navigable. No server eligibility or scoring rule changed.
- Shared keyboard focus management traps focus in Parent Gate, child-profile and permanent-deletion dialogs, restores the opening control on close, handles Escape, and guards in-flight saves/unlocks/deletes. Delete dialog initially focuses Cancel rather than the destructive action. Avatar selection uses roving tab stops and arrow/Home/End keys; grade and daily-limit options expose pressed state; avatar grid adapts to small screens.
- The existing read-aloud affordance now uses **device-local English speech synthesis only** where available. A child can play/stop speech, with a clearly signaled unavailable state if no local voice exists. It never falls back to a network voice, paid AI, voice recognition, external audio service, or RAG. Local preview tests verify the voice selection using synthetic browser stubs, not real child data.
- Installed the exact existing CI Playwright version 1.58.2 in the lockfile; removed the unlocked second npm install; added high/critical vulnerability audit gate and synthetic dev-preview browser checks after production smoke. Production previews remain inaccessible. No tests weakened; live Supabase/RLS tests remain mandatory.
- Verified on cloud: fresh install, full production/development npm audit **0 vulnerabilities**, secret scan, lint, typecheck, **148/148 non-DB tests (19 files)**, **30/30 offline stub Tutor evaluation cases**, 43-page production build, 15 public/auth responsive browser checks, 9 preview 404 checks and 4 unauthenticated child/admin boundary checks. Tested nine shared preview routes at each of 360px, 768px and 1440px (27 checks) plus rewarded/empty/loading/retry, curriculum filter/review, keyboard focus/restoration, avatar arrow keys, destructive-confirmation cancellation, local-only speech behavior and reduced motion. No nested interactive controls, overflow, clipped controls, visible fonts under 16px, touch targets under 48px (including associated input labels), broken artwork or uncaught runtime errors in audited preview states. No synthetic preview accessed live child, family or admin APIs.
- Retain owner visual acceptance and fresh independent GitHub Actions CI as the next gate. No merges, deployments, hosted database operations or new migrations. See `docs/LAUNCH_READINESS.md` for the remaining integration and launch gates.

### 11I remote acceptance

- Draft PR #7 at `455435346204fbebe974582e56dd13e528a99e63`, [CI #56](https://github.com/yugomania/kidzilla/actions/runs/52346276714): **166/166 tests passed**, including 18 live PostgreSQL tests, zero npm vulnerabilities, production build/preview denial/smoke, and all 360/768/1440 synthetic Sticker Book, curriculum and accessibility browser checks. This also verifies the framework and developer-toolchain repairs with the pinned CI browser setup. Owner review and merge/deployment remain separate.

## 19. Milestone 11J.1 — Authenticated Browser Integration Harness (Isolated Candidate)

- Added a dedicated CI-only full-stack browser smoke using the ephemeral local Supabase already started by the workflow. Explicit opt-in required outside CI; URL must be HTTP loopback, and keys come from local CLI status (never hosted environment values). The harness creates synthetic verified test parents/roles, records consent through the real UI, creates a child, logs into Child Mode, checks the HttpOnly cookie and cross-family rewards boundary, exercises seeded practice/assignment questions with server-verified grades and identical submission/completion retry, checks canonical reward and parent projection data, exits through Parent Gate, and opens the authenticated admin curriculum report and lesson-specific review queue.
- All external browser media and model URLs are blocked. This is a functional test of the existing seeded lesson, not a video-quality approval or live AI test. Test-created auth accounts are cleaned up in the ephemeral database. Service credentials are passed only to the test server process, never to the browser.
- Local syntax check, explicit opt-in guard and secret scan passed. Docker/local Supabase was intentionally not started on the user's laptop or this cloud checkout. The actual authenticated full-stack browser result must come from fresh remote CI; until then the harness is a review candidate, not evidence that 11J is complete.


### 11J.2 — Parent password re-authentication (review candidate)
- 11J.1 CI #58 passed 170/170 tests, including 18 live DB tests and the authenticated end-to-end local Supabase journey.
- Replaced the arithmetic-only gate with current-parent password verification via a fresh, non-persisted Supabase Auth client using the anon configuration and built-in sign-in rate limit. Revoke only the ephemeral verification session; never return authentication tokens or store the password. Both exact-origin rejection and Child Mode cookie retention on failed, missing, rate-limited or unavailable authentication are covered.
- Permanent child deletion through the parent dashboard now requires both the exact learner-name confirmation and password reauthentication, including conditional ownership/name checks on the deletion and a confirmed deleted row before success. Development previews use a public dummy fixture only.
- No migration, production database or deployment changes. Application-level Child Mode still shares the parent JWT: stronger database-level learner isolation, direct-RLS authorization for destructive actions, durable per-account limits and hosted Auth configuration require separate review. CI evidence is pending for this branch.


### 11J.2 remote acceptance
- Draft PR #9, [CI #60](https://github.com/yugomania/kidzilla/actions/runs/52355100408): 181/181 tests, 18 live database tests, zero vulnerabilities, authenticated browser password denial and unlock, production build and responsive preview checks passed.

### 11J.3 — Reconciliation and reporting integrity (review candidate)
- All reward ledgers, completion histories and projection inputs use ordered, exact-count pagination with a bounded safety cap. Any missing/failed page, changing count or repeated row ID fails closed; no silently truncated totals.
- Both daily and objective projections are fully read and validated before any write. Missing curriculum metadata or input failures preserve existing summaries; upserts run before stale cleanup and each delete is child-scoped and excludes rows from newer refreshes. Write and cleanup errors surface as synchronization failures instead of falsely clearing the retry banner. This is not an atomic transaction or durable worker.
- Parent dashboard now reads complete scoped summaries and reward totals and shows a dedicated retry state rather than invented zero progress when a fetch fails. Synthetic responsive browser checks cover the failure/recovery UI.
- Added local and actual CI PostgREST regression coverage beyond the default 1,000-row result cap (synthetic learner only), plus failed source reads, second-page failures, incomplete curriculum, upsert/cleanup failure, and scoped stale cleanup tests.
- No new schema or hosted operations. The reviewed durable job still needs persistent sync markers, transaction/locking design and a separate approved migration. See `docs/RECONCILIATION_PUBLICATION_DESIGN.md`.


### 11J.3 remote acceptance
- Draft PR #10, [CI #61](https://github.com/yugomania/kidzilla/actions/runs/52356597099): **214/214 tests** (19 live DB tests), including a synthetic learner with 1,234 canonical reward rows whose complete totals were verified in both rewards and parent dashboard. Zero npm vulnerabilities, real browser journey, build and responsive preview suite passed.

### 11J.4 — Offline curriculum pilot draft (not published)
- Added `content/pilot-drafts/primary-1-3-v1.json`: 30 original English/Math lessons for the Primary 1–3 pilot, 60 objectives and 180 draft questions (90 practice/90 assignment) with explanations and all four MVP formats. Every lesson has proposed sequencing and a video-selection brief; all primary/backup media remain null and unapproved.
- Educator-only Markdown exporter supports review without Supabase, network access, or paid AI; the bank is outside app/public source and has no runtime import, seed or publication route. Local tests verify structural and answer-scoring compatibility including case-insensitive answer behavior. New NERDC detailed grade mapping remains unverified; the official reference index and subject offerings are linked in the pack. Human educator/media review, approved publication schema and staging verification remain required.


### 11J.4 remote acceptance
- Draft PR #11, [CI #62](https://github.com/yugomania/kidzilla/actions/runs/52358028670): **245/245 tests** (31 content checks, 19 live DB), zero vulnerabilities, production build, authenticated browser journey, and responsive previews all passed. Content is still unapproved and unpublished.

### 11J.5 — Verified parental consent recording and renewal (review candidate)
- Replaced direct application-browser consent creation with a same-origin server route scoped to the verified, unlocked parent. Initial and renewed consent require affirmative agreement plus fresh parent password reauthentication. Version and identity are server-selected; timestamp comes from the database. A read outage does not masquerade as missing consent, wrong password/unavailable/rate-limited auth does not insert a record, and a sequential repeat returns the confirmed existing consent.
- Browser flow preserves the checkbox and password semantics, distinguishes a status outage from missing consent, and no longer makes unverified claims about external video/AI privacy. The notice remains explicitly placeholder consent copy for legal review.
- CI browser harness now checks status outage/retry, password denial before insert, current consent, Child Mode denial, historical outdated test record renewal and duplicate-free sequential retry. No real consent or hosted services used.
- No schema changes. Current database RLS still allows permitted direct parent writes; persisted revocation, durable uniqueness under concurrent renewal, separate learner identity, RLS-level consent enforcement and production legal text require separately approved design/migrations. Do not claim legal or production compliance.
