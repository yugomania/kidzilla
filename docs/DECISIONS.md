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
