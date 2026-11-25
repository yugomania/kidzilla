-- KidHubby Milestone 3: Content Pipeline & Admin Review Queue
-- Tables: trusted_channels, video_candidates, api_usage, youtube_search_cache
-- Extends lesson_resources with rank + candidate_id while keeping existing approved rows intact.

-- ============================================================================
-- 1. Trusted Channels (Admin-only)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.trusted_channels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel_id TEXT UNIQUE NOT NULL,
    channel_title TEXT NOT NULL,
    notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    added_by UUID REFERENCES public.parents(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.trusted_channels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS trusted_channels_admin_only ON public.trusted_channels;
CREATE POLICY trusted_channels_admin_only ON public.trusted_channels
    FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- 2. Video Candidates (Minimal Metadata Only, Admin-only)
-- Stores no bulk video descriptions or thumbnails per YouTube API policy.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.video_candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    youtube_id TEXT NOT NULL,
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    channel_id TEXT NOT NULL,
    channel_title TEXT NOT NULL,
    title TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
    made_for_kids BOOLEAN NOT NULL DEFAULT FALSE,
    has_captions BOOLEAN NOT NULL DEFAULT FALSE,
    embeddable BOOLEAN NOT NULL DEFAULT FALSE,
    relevance_score NUMERIC(4, 3),
    age_fit_score NUMERIC(4, 3),
    scoring_status TEXT NOT NULL DEFAULT 'unscored' CHECK (scoring_status IN ('unscored', 'scored')),
    status TEXT NOT NULL DEFAULT 'discovered' CHECK (status IN ('discovered', 'in_review', 'approved', 'rejected', 'stale')),
    rejection_reason TEXT,
    rank INTEGER CHECK (rank IS NULL OR rank >= 1),
    source TEXT NOT NULL DEFAULT 'search' CHECK (source IN ('search', 'manual')),
    last_refreshed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT video_candidates_lesson_youtube_unique UNIQUE (lesson_id, youtube_id)
);

CREATE INDEX IF NOT EXISTS idx_video_candidates_lesson_status
    ON public.video_candidates(lesson_id, status);

CREATE INDEX IF NOT EXISTS idx_video_candidates_status_refreshed
    ON public.video_candidates(status, last_refreshed_at);

DROP TRIGGER IF EXISTS tr_video_candidates_updated_at ON public.video_candidates;
CREATE TRIGGER tr_video_candidates_updated_at
BEFORE UPDATE ON public.video_candidates
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.video_candidates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS video_candidates_admin_only ON public.video_candidates;
CREATE POLICY video_candidates_admin_only ON public.video_candidates
    FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- 3. YouTube API Daily Quota Tracking & Search Cache (Admin-only)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.api_usage (
    date DATE PRIMARY KEY DEFAULT CURRENT_DATE,
    units_used INTEGER NOT NULL DEFAULT 0 CHECK (units_used >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS tr_api_usage_updated_at ON public.api_usage;
CREATE TRIGGER tr_api_usage_updated_at
BEFORE UPDATE ON public.api_usage
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.api_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS api_usage_admin_only ON public.api_usage;
CREATE POLICY api_usage_admin_only ON public.api_usage
    FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

CREATE TABLE IF NOT EXISTS public.youtube_search_cache (
    query_key TEXT PRIMARY KEY,
    youtube_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    cached_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.youtube_search_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS youtube_search_cache_admin_only ON public.youtube_search_cache;
CREATE POLICY youtube_search_cache_admin_only ON public.youtube_search_cache
    FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- 4. Ranked Lesson Resources (Supports Primary rank=1 and Backup rank>=2)
-- Preserves existing primary_youtube_id / fallback_youtube_id seed rows.
-- ============================================================================

ALTER TABLE public.lesson_resources
    DROP CONSTRAINT IF EXISTS lesson_resources_lesson_id_key;

ALTER TABLE public.lesson_resources
    ADD COLUMN IF NOT EXISTS rank INTEGER NOT NULL DEFAULT 1 CHECK (rank >= 1);

ALTER TABLE public.lesson_resources
    ADD COLUMN IF NOT EXISTS candidate_id UUID REFERENCES public.video_candidates(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_lesson_resources_lesson_youtube
    ON public.lesson_resources(lesson_id, primary_youtube_id);

CREATE INDEX IF NOT EXISTS idx_lesson_resources_lesson_status_rank
    ON public.lesson_resources(lesson_id, status, rank);
