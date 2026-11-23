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
