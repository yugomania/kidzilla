# KidHubby Feature Backlog (docs/BACKLOG.md)

Items proposed outside current agreed MVP milestones are recorded here and deliberately not built yet.

- **Phase 2 - Heritage Languages:** Yoruba, Igbo, and Hausa lessons and interfaces.
- **Phase 2 - Voice Tutor:** Full voice recognition and speech-to-speech AI guidance for pre-literate children.
- **Phase 2 - Adaptive Difficulty Engine:** Dynamic real-time branching difficulty based on historical attempt scores.
- **Phase 2 - Live Teacher Sessions:** Scheduled 1-on-1 or cohort video tutoring.
- **Phase 2 - Additional Subjects:** Science, Social Studies, Art, and Coding.
- **Phase 2 - Native App Packaging:** Capacitor / React Native wrapper for Google Play & Apple App Store.
- **Phase 2 - In-App Subscription & Payment Gateway:** Stripe / Paystack integrations.

## Pre-Launch Checklist
- **Pilot Compliance - Parent Account Deletion:** Provide a parent self-service account deletion flow that permanently removes parent credentials alongside all cascading family records (beyond current single-child deletion).
- **Milestone 5 Part B (Upcoming):** Child Lesson Player "Help" button, curriculum retrieval/embeddings, voice read-aloud / speech features, and classifier/LLM moderation upgrade beyond first-layer keyword/regex rules.
- **Content & Pipeline Launch Gate:** Replace all `PLACEHOLDER` YouTube video IDs in `lesson_resources` (seeded sample lessons flagged in `/admin/content` as `PLACEHOLDER, replace me`) with human-approved Made-for-Kids videos, and confirm `YOUTUBE_API_KEY` and `CRON_SECRET` are set in production server environment variables before pilot launch.
- **Auth Security Launch Gate (Hosted Supabase):** Before launch, configure hosted Supabase Auth with `Minimum password length = 15` (matching `supabase/config.toml` and `src/modules/identity/password-policy.ts`) and enable **compromised / leaked password detection** (HaveIBeenPwned / GoTrue breached-password protection). Do not add client-side `minLength` blocking to `/auth/login` so existing users with shorter passwords are never locked out.
- **Rewards Security Launch Gate (RLS Audit):** Investigate whether authenticated parents can directly award points or badges through existing `INSERT` RLS policies on `points_ledger` and `badges`. Move reward issuance behind server-verified / database-enforced paths before launch so points and badges cannot be manipulated directly by clients.
