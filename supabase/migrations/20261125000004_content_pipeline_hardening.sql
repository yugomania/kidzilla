-- KidHubby Milestone 3 Hardening:
-- 1. Align api_usage date default to YouTube's quota reset timezone (midnight America/Los_Angeles).
-- 2. Enforce UNIQUE (lesson_id, rank) on lesson_resources so no duplicate rank exists per lesson.

ALTER TABLE public.api_usage
    ALTER COLUMN date SET DEFAULT (NOW() AT TIME ZONE 'America/Los_Angeles')::date;

ALTER TABLE public.lesson_resources
    DROP CONSTRAINT IF EXISTS lesson_resources_lesson_rank_unique;

ALTER TABLE public.lesson_resources
    ADD CONSTRAINT lesson_resources_lesson_rank_unique UNIQUE (lesson_id, rank);
