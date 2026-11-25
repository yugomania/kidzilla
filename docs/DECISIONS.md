# KidHubby Decisions Log (docs/DECISIONS.md)

This log records architectural and technical decisions made during the implementation of KidHubby, along with context and rationale.

| Date | Milestone / Prompt | Decision | Rationale |
|---|---|---|---|
| 2026-11-23 | Prompt 0 | Use Next.js 15+ (App Router) with TypeScript & Tailwind CSS | Standard modern React framework specified in PRD section 11. High performance, native route handlers, SSR/PWA support. |
| 2026-11-23 | Prompt 0 | Modular monolith in `src/modules/*` with strict public index barriers | PRD section 5 & 15 require modular boundaries to prevent spaghetti coupling and ease possible future extractions. |
| 2026-11-23 | Prompt 0 | Enforce module boundaries via ESLint `no-restricted-imports` rule | Programmatically prevents code outside a module from importing internal files, and prevents cross-module internal imports. Only public `index.ts` entry points can be imported. |
| 2026-11-23 | Prompt 0 | Exclude `.env*` except `.env.example` in `.gitignore` | Prevents accidental leakage of local, staging, or production credentials while retaining the configuration template. |
| 2026-11-23 | Prompt 0 | App-shell caching only in Service Worker | PRD section 8.3 & policy compliance mandate video streaming via YouTube IFrame API without local media caching. App shell caching ensures fast UI loads. |
| 2026-11-23 | Prompt 0 | Supabase SSR package (`@supabase/ssr`) with safe defaults in `.env.example` | Provides standard cookie-based authentication and database client helpers for App Router server components and client components. |
| 2026-11-23 | Prompt 0 | Vitest for unit/integration testing | Fast execution, native TypeScript/ESM support, compatibility with Next.js environment without heavy Jest overhead. |
| 2026-11-23 | Prompt 1 | Database schema & migrations placed in `supabase/migrations/` and seed data in `supabase/seed.sql` | Supabase CLI standard convention. Ensures clean local Docker execution (`supabase start`) without touching hosted projects. |
| 2026-11-23 | Prompt 1 | Row-Level Security (RLS) enabled on all 10 schema tables | Guarantees strict data isolation: parents can only read/write their own children and consents; curriculum tables are read-only for all non-admins. |
| 2026-11-23 | Prompt 1 | Admin role mechanism via `public.is_admin()` security definer function | Resolves roles against `public.parents.role = 'admin'` safely inside Postgres without requiring custom JWT claim manipulation. |
| 2026-11-23 | Prompt 1 | Child profile data minimisation strictly enforced at DB schema level | `children` table has no email or free-text bio columns; first name length capped at 30 chars; grade level restricted to `grade_1`, `grade_2`, `grade_3`; daily limit capped between 1 and 120 minutes. |
| 2026-11-23 | Prompt 1 | Single-script RLS test suite runnable via `npm run test:rls` | Executes automated integration tests against local Supabase instance proving Parent A cannot access or mutate Parent B's children. |
| 2026-11-23 | Prompt 2 | Mandatory consent gate before child profile creation | Under COPPA/NDPA and PRD Section 7/10, child profile creation is strictly blocked by code and UI until a versioned, timestamped consent record exists in `consents`. |
| 2026-11-23 | Prompt 2 | Parent Gate exit protection via dynamic arithmetic challenges | Children aged 5–8 cannot easily solve 2-digit addition or multiplication challenges (`What is 17 + 14?`), preventing them from exiting Child Mode or tampering with parent settings. |
| 2026-11-23 | Prompt 2 | Pre-configured avatar library for child profiles | Children select from 6 friendly animal avatars (`avatar_lion`, `avatar_owl`, etc.) avoiding photo uploads and preserving complete visual privacy. |
| 2026-11-23 | Prompt 3 | Strict 6-step state machine with append-only `learning_events` | Enforces the sequence `not_started` ➔ `watching` ➔ `explained` ➔ `practising` ➔ `assignment` ➔ `completed`. Illegal transitions (skipping or regressing) are blocked in code. Every transition appends an immutable event row. |
| 2026-11-23 | Prompt 3 | Privacy-enhanced YouTube IFrame player with one-click fallback | Embeds YouTube via `youtube-nocookie.com` with controls locked to educational video IDs. Includes immediate graceful fallback to secondary vetted video ID if primary fails. |
| 2026-11-23 | Prompt 3 | Touch-friendly on-screen numeric keypad for `number_entry` questions | Designed for 5–8 year old motor skills on touchscreens. Eliminates native keyboard layout issues and avoids text entry distractions. |
| 2026-11-23 | Prompt 3 | Separate practice (formative) and assignment (summative) loops | Practice provides instant explanatory feedback for learning; assignment tracks attempts and rewards stars upon completion. |
| 2026-11-24 | Milestone 2 | Design Foundation & WCAG AA Token System | Built custom design token system per `docs/DESIGN.md`: self-hosted fonts (`Fredoka` & `Andika`), sticker-style tactile components with hard offset shadows (`0 3px 0`, `0 5px 0`, `0 8px 0` in `#2B2A4C`), no gradients, no emoji icons, touch targets >= 48px, dev-only `/design` route. Verified WCAG AA contrast compliance across all text/background pairs. |
| 2026-11-25 | Milestone 2 Part A | Add `objective_prerequisites` (with cycle-prevention trigger) and `child_subject_levels` | Separates school grade (`children.grade_level`) from per-subject working level (`child_subject_levels.working_level` keyed by `(child_id, subject_code)` with `source` in `parent` \| `assessment`), and enforces a cycle-free DAG on `objective_prerequisites` via `prevent_objective_prerequisite_cycle()`. |
| 2026-11-25 | Milestone 2 Part A | Harden `parents` RLS, `is_admin()`, and `questions.status` gating | Prevents non-admin parents from self-inserting or updating `role` to `'admin'`, pins `search_path = public, pg_temp` on `is_admin()`, and adds `questions.status` (`draft \| approved \| rejected`, default `draft`) so non-admins/children only see `approved` questions and `approved` `lesson_resources`. |
| 2026-11-25 | Milestone 2 Part A | Remove `consents.ip_address` for strict data minimisation | PRD 8.1 requires consent timestamp and version only; dropping `consents.ip_address` avoids storing unneeded network metadata under COPPA/NDPA/GDPR-K. |
| 2026-11-25 | Milestone 2 Part A | Defer split between child-data admin and content-admin roles until pre-pilot | Note for pilot readiness: current `is_admin()` grants read access to both curriculum/content and children's records. Before the pilot, split content-reviewer/curriculum admin privileges from any support/child-data read access. |
| 2026-11-25 | Milestone 2 Part B | Enforce consent gate in Postgres RLS and auto-create `parents` row via `auth.users` trigger | `children_insert_policy` now requires an existing `consents` row for `auth.uid()`, and `handle_new_auth_user()` creates `public.parents` on sign-up even before email confirmation completes via `/auth/callback` + Mailpit (`enable_confirmations = true`). |
| 2026-11-25 | Milestone 2 Part B | Route protection via `src/middleware.ts` and child ownership verification | Parent routes (`/family`, `/onboarding/*`) require a verified Supabase user; `/child/*` requires both a logged-in parent and an active child ID owned by that parent (`kidhubby_active_child_id` cookie verified against `children`). |
| 2026-11-25 | Milestone 2 Part B | Placeholder consent version `"placeholder-0.1"` and default subject working levels | Uses `"placeholder-0.1"` until pilot legal review; child creation/editing stores both `children.grade_level` and per-subject `child_subject_levels` (`english`, `mathematics`, `source: 'parent'`), defaulting working levels to the child's school grade. |
| 2026-11-25 | Milestone 2 Part C | Working-level-driven lesson selection (`fetchLessonsForChildSubject`) and approved-only gating | Child subject pages resolve `child_subject_levels.working_level` first (falling back to school grade only if missing); lesson player queries `lesson_resources` and `questions` with `status = 'approved'` in addition to RLS, and uses placeholder YouTube IDs via `youtube-nocookie.com` (`autoplay: 0`, `rel: 0`, `fs: 0`) with an unavailable fallback state. |
| 2026-11-25 | Milestone 2 Part C | Ephemeral lesson session progress in client state + append-only `learning_events` and `attempts` | Each state transition (`not_started` -> `watching` -> `explained` -> `practising` -> `assignment` -> `completed`) validates transitions and active child identity via `performLessonTransition` and writes append-only rows to `learning_events` and `attempts` without adding a full rewards ledger or dashboard yet. |
| 2026-11-25 | Milestone 3 | YouTube API policy compliance: minimal metadata, 24h cache, periodic re-validation, no video downloads | `video_candidates` stores only minimal review fields (`youtube_id`, `channel_id`, `channel_title`, `title`, `duration_seconds`, `made_for_kids`, `has_captions`, `embeddable`, `last_refreshed_at`), omitting bulk descriptions and thumbnails. Search queries are cached for 24h in `youtube_search_cache`, approved videos are re-validated via `runRevalidationJob` (marking unavailable/non-kids/non-embeddable videos `stale`), and videos are never downloaded or re-hosted (embedded via `youtube-nocookie.com` only). |
| 2026-11-25 | Milestone 3 | Server-only `YOUTUBE_API_KEY`, 8,000 units/day quota cap, and Tutor stub scoring | `YOUTUBE_API_KEY` is read strictly on the server in `src/modules/content/youtube-api.ts` and redacted from errors; `api_usage` enforces an 8,000 units/day cap (`100` search + `1` details). AI scoring routes through `scoreVideoCandidate()` in `@/modules/tutor` (`StubVideoScoringProvider` returning neutral `0.5` marked `unscored`) until Milestone 5. |
| 2026-11-25 | Milestone 3 | Ranked `lesson_resources` (`rank = 1` primary, `rank >= 2` backup) synced from `video_candidates` | Drops `UNIQUE(lesson_id)` on `lesson_resources` in favor of `(lesson_id, primary_youtube_id)` + `rank` so approving/reordering candidates updates primary and backup slots cleanly while keeping existing seeded rows valid. |

## Design System Contrast Ratio Measurements (WCAG AA)

Every text and background combination defined in `docs/DESIGN.md` was measured using the WCAG 2.1 relative luminance formula ($L = 0.2126R + 0.7152G + 0.0722B$). All pairings meet or exceed WCAG AA requirements (minimum 4.5:1 for body text, 3:1 for large text / graphical UI components).

| Foreground Token | Foreground Hex | Background Token | Background Hex | Contrast Ratio | WCAG AA Status | Notes |
|---|---|---|---|---|---|---|
| `ink` | `#2B2A4C` | `cream` | `#FFF8EC` | **12.93 : 1** | PASS (AAA) | App main background |
| `ink` | `#2B2A4C` | `paper` | `#FFFFFF` | **13.65 : 1** | PASS (AAA) | Parent-mode cards |
| `ink` | `#2B2A4C` | `sun` | `#FFC233` | **8.46 : 1** | PASS (AAA) | Primary buttons, rewards, stars |
| `ink` | `#2B2A4C` | `sun-tint` | `#FFF0C2` | **12.02 : 1** | PASS (AAA) | Highlight backgrounds |
| `ink` | `#2B2A4C` | `coral` | `#FF6B4A` | **4.85 : 1** | PASS (AA) | Maths badge / tile fill |
| `ink` | `#2B2A4C` | `coral-tint` | `#FFE3DC` | **11.23 : 1** | PASS (AAA) | Maths background panels |
| `ink` | `#2B2A4C` | `teal` | `#1FB5A3` | **5.33 : 1** | PASS (AA) | English badge / tile fill |
| `ink` | `#2B2A4C` | `teal-tint` | `#D5F3EF` | **11.63 : 1** | PASS (AAA) | English background panels |
| `ink` | `#2B2A4C` | `sky` | `#4DA3FF` | **5.20 : 1** | PASS (AA) | Science (future) |
| `ink` | `#2B2A4C` | `sky-tint` | `#DCEBFF` | **11.29 : 1** | PASS (AAA) | Science background panels |
| `ink` | `#2B2A4C` | `leaf` | `#5CC46B` | **6.22 : 1** | PASS (AA) | Correct feedback fill |
| `ink` | `#2B2A4C` | `tangerine` | `#FF9F43` | **6.69 : 1** | PASS (AA) | Try-again feedback fill |
| `ink-soft` | `#5B5A7A` | `cream` | `#FFF8EC` | **6.24 : 1** | PASS (AA) | Secondary parent text / captions |
| `ink-soft` | `#5B5A7A` | `paper` | `#FFFFFF` | **6.59 : 1** | PASS (AA) | Secondary text on paper |

### Non-Compliant Pairs Strictly Forbidden
- **White (`#FFFFFF`) on `coral` (`#FF6B4A`)**: **2.81 : 1** (FAILS WCAG AA).
- **White (`#FFFFFF`) on `teal` (`#1FB5A3`)**: **2.56 : 1** (FAILS WCAG AA).
*Rule enforced:* Text on any coloured fill is `ink` (`#2B2A4C`), never white.

