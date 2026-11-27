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
- **Milestone 4 Part B (Upcoming):** Parent dashboard & precomputed summary tables (`child_daily_summary`), parent UI to accept/dismiss `working_level_proposals` (`source = 'assessment'`), and editable `parents.timezone` selector in parent settings.
- **Content & Pipeline Launch Gate:** Replace all `PLACEHOLDER` YouTube video IDs in `lesson_resources` (seeded sample lessons flagged in `/admin/content` as `PLACEHOLDER, replace me`) with human-approved Made-for-Kids videos, and confirm `YOUTUBE_API_KEY` and `CRON_SECRET` are set in production server environment variables before pilot launch.
