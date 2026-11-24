# KidHubby: Product Requirements Document (v0.2, agreed)

**Status:** v0.2 agreed. Changes from v0.1: a working level per child per subject, prerequisites on objectives, and a pilot of 25 to 30 lessons.

## 1. Overview
KidHubby is a web-first (PWA) guided tutoring platform for children aged 5 to 8 (Grades 1 to 3). Each lesson follows a complete teaching loop: a vetted video, a simple AI explanation, practice, an assignment, and measurable progress that parents can see.

**One-sentence pitch:** KidHubby turns a universal, structured learning framework into a guided daily lesson for each child, with approved videos, a safe AI tutor, assignments and parent-visible progress.

## 2. Problem
- Parents have no shortage of educational videos, but no structure: children drift, nothing is practised, and parents cannot tell if learning happened.
- General AI chatbots are not safe or grounded enough for young children.
- Existing platforms are tied to one country's curriculum or are content libraries rather than tutors.

## 3. Target users
- **Child (5 to 8):** completes daily lessons on a parent's phone, tablet or computer. Cannot read much, so the UI is visual and touch-first.
- **Parent/guardian:** creates the account, adds child profiles, gives consent, monitors progress.
- **Admin/content reviewer (internal):** approves videos, reviews questions, manages the curriculum.

## 4. Goals and non-goals
### Goals (MVP)
1. A child can complete a full lesson loop in 15 to 20 minutes without adult help.
2. A parent can see what was learned, scores and weak areas.
3. Every video and question a child sees has passed review.
4. The system is cheap to run and safe by design.

### Non-goals (MVP)
- Native iOS/Android apps (PWA first).
- Multiple national curricula (one universal framework only).
- Yoruba, Igbo and Hausa lessons (Phase 2).
- Voice tutor, adaptive difficulty engine, live teacher sessions.
- Subjects beyond English and Mathematics.
- Payments (decide after pilot).

## 5. Platform decisions
- Web app, mobile-first and tablet-friendly, installable as a PWA.
- Backend exposed through a clean API so a native wrapper can be added later.
- Modular monolith: one deployable app with strict module boundaries.

## 6. Learning framework
Structure: Level, Subject, Strand, Topic, Lesson, Objective.
- **Levels:** Grade 1, Grade 2, Grade 3 (typical ages 5 to 6, 6 to 7, 7 to 8). Each child has a school grade and a separate working level per subject (for example, Grade 3 at school but Grade 2 in maths). Parents set the working level at sign-up, and assessment results can adjust it.
- **Subjects:** English, Mathematics.
- **Target for pilot:** 25 to 30 carefully checked lessons across the three levels, hand-curated.
- **Every lesson has:** title, objectives, short explanation text, one approved video (with a backup), 5 to 8 practice questions, a 5 to 10 question assignment. Each objective lists its prerequisite objectives (for example, counting before addition).
- The framework is KidHubby's own, informed by international standards. It is stored as data so it can be edited without code changes.

## 7. Core user flows
- **Parent onboarding:** sign up, verify email, accept consent and privacy terms, add child (first name, avatar, grade), set daily time limit.
- **Child lesson loop (state machine):** `not_started`, `watching`, `explained`, `practising`, `assignment`, `completed`. Each transition emits an event.
  1. Child picks a subject from the home screen (large icons, audio prompts).
  2. Watches the approved video inside the app (embedded player only).
  3. Gets a short explanation; can ask the AI tutor for hints.
  4. Completes practice questions with instant feedback.
  5. Completes the assignment; receives points and stars.
- **Parent dashboard:** lessons completed, time spent, scores by subject and objective, strengths and weaknesses, recommended revision.
- **Admin:** review queue for videos and questions; curriculum editor.

## 8. Functional requirements
### 8.1 Identity and family
- Parents authenticate; children have profiles only, with no email, no free-text personal data.
- Consent records stored with timestamp and version.
- Row-level security: a parent only reads their own children's data.

### 8.2 Curriculum
- CRUD for levels, subjects, topics, lessons, objectives (admin only).
- Read-heavy and cached.

### 8.3 Content pipeline
- Scheduled job finds lessons without an approved video and queries the YouTube Data API.
- Automatic filters: made for kids, duration range, captions available.
- AI scoring of topic match, age fit and clarity from title, description and captions.
- Human review queue: approve, reject, reorder. Trusted-channel whitelist.
- Children only ever see approved video IDs. No live search, no browsing.
- Periodic re-validation for removed or private videos.
- Playback via the YouTube IFrame Player only; comply with YouTube's API and developer policies.

### 8.4 Assessment
- Question bank generated in batches by AI, reviewed by a human, then stored.
- Question types for MVP: multiple choice, true/false, tap-to-match, number entry.
- Attempts, scores and per-objective mastery tracked. Mastery feeds the child's working level and, through prerequisites, the revision suggestions.

### 8.5 AI Tutor Gateway
- All model calls go through one service.
- Every prompt includes the child's grade, lesson, objectives and approved lesson content (retrieval).
- Tutor rules: hints before answers, short simple language, stays on the lesson topic.
- Input and output moderation; no personal data sent to the model.
- Per-child daily limits, response caching, provider abstraction (OpenAI or Gemini).
- All interactions logged for safety review.

### 8.6 Rewards
- Points per completed step, stars per lesson, daily streak, a few badges. Event-driven.

### 8.7 Parent dashboard
- Reads only from precomputed summary tables, never the raw event log.

## 9. Non-functional requirements
- **Performance:** lesson page interactive in under 3 seconds on a mid-range phone on 4G.
- **Scalability:** stateless app servers, append-only event log, heavy work off the request path.
- **Accessibility:** large touch targets, high contrast, audio read-aloud of instructions, no reliance on reading.
- **Reliability:** graceful fallback to a backup video if the primary fails.
- **Cost control:** AI spend tracked per child and per day.

## 10. Safety, privacy and compliance
- Parent-owned accounts and verifiable parental consent.
- Data minimisation for children; no ads, no third-party tracking.
- No open web or open YouTube access for children.
- Legal review for target markets before launch (COPPA, GDPR-K/UK Children's Code, Nigeria NDPA).
- Audit logs for all AI interactions.

## 11. Proposed technical stack
- **Frontend:** Next.js (React), Tailwind, PWA manifest and service worker.
- **Backend:** Next.js route handlers (a Python service only if the AI work needs it).
- **Database/Auth/Storage:** Supabase (Postgres, RLS, pgvector).
- **Background jobs:** scheduled functions plus a queue (Inngest or similar).
- **AI:** OpenAI or Gemini behind the Tutor Gateway.
- **Hosting:** Vercel plus Supabase.

## 12. Core data model (summary)
- **Curriculum:** levels, subjects, topics, lessons, objectives, objective_prerequisites, lesson_resources.
- **Content:** video_candidates (status, scores, made_for_kids, last_refreshed_at), trusted_channels.
- **Family:** parents, children, consents, child_subject_levels (child, subject, working level, source: parent or assessment).
- **Learning:** learning_events (append-only), attempts, mastery, child_daily_summary.
- **Rewards:** points_ledger, badges.
- **Tutor:** tutor_sessions, tutor_messages, usage_costs.

## 13. Success metrics (pilot)
- 20 to 30 families, 4 weeks.
- Lesson completion rate above 70%.
- At least 3 lessons per child per week.
- Week-2 return rate above 40%.
- Average score improvement on repeated objectives.
- Parent satisfaction (short survey) of 4 out of 5 or higher.
- Zero safety incidents.

## 14. Milestones
1. PRD and learning framework agreed.
2. Core platform: auth, family and child profiles, curriculum tables, lesson player.
3. Content pipeline and review queue; 25 to 30 lessons published.
4. Assessment, events, rewards, parent dashboard.
5. Tutor Gateway.
6. Pilot with real families.
7. Phase 2: heritage languages, voice, more subjects, adaptive learning, native app wrapper.

## 15. Working rules for AI agents
- Read this PRD before every task; do not add features that are not in scope.
- Build one milestone at a time and stop for review at the end of each.
- Keep modules separate; no module reads another module's tables directly.
- Every table needs RLS and a migration. Every AI call goes through the Tutor Gateway.
- Write tests for scoring, state transitions and permission rules.
- Record decisions in docs/DECISIONS.md.

## 16. Assumptions and open questions
**Assumptions:** ages 5 to 8, English and Mathematics, video-led lessons with an on-demand AI tutor, web-first PWA. After the pilot, a tutor-led lesson variant is compared against the video-led one using real completion and score data.

**Open questions:**
1. Initial market for the pilot (Nigeria, diaspora, or both)?
2. Free during pilot, or paid from the start?
3. Who reviews content in the pilot: you alone, or a teacher you recruit?
4. English variety for lessons and voices (British, American, neutral)?
5. Team size and which AI agent tools you will build with.
