-- KidHubby Initial Schema & Row-Level Security
-- Milestone 2, Part A: Database, Curriculum and Security

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- 1. Identity & Family
-- ============================================================================

-- Parents profile table linked to Supabase auth.users
CREATE TABLE IF NOT EXISTS public.parents (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'parent' CHECK (role IN ('parent', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Admin verification helper (used by RLS policies)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.parents
        WHERE id = auth.uid() AND role = 'admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Verifiable parental consent records
CREATE TABLE IF NOT EXISTS public.consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id UUID NOT NULL REFERENCES public.parents(id) ON DELETE CASCADE,
    consent_version TEXT NOT NULL,
    agreed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Children profiles: minimal data, no email, no free-text personal data
CREATE TABLE IF NOT EXISTS public.children (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id UUID NOT NULL REFERENCES public.parents(id) ON DELETE CASCADE,
    first_name TEXT NOT NULL CHECK (char_length(first_name) >= 1 AND char_length(first_name) <= 30),
    avatar TEXT NOT NULL DEFAULT 'avatar_1',
    grade_level TEXT NOT NULL CHECK (grade_level IN ('grade_1', 'grade_2', 'grade_3')),
    daily_time_limit_minutes INTEGER NOT NULL DEFAULT 20 CHECK (daily_time_limit_minutes > 0 AND daily_time_limit_minutes <= 120),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. Curriculum
-- Hierarchy: Level -> Subject -> Strand -> Topic -> Lesson -> Objective -> Resource
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.levels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL CHECK (code IN ('grade_1', 'grade_2', 'grade_3')),
    name TEXT NOT NULL,
    target_age_range TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    level_id UUID NOT NULL REFERENCES public.levels(id) ON DELETE CASCADE,
    code TEXT NOT NULL CHECK (code IN ('english', 'mathematics')),
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT 'book',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(level_id, code)
);

CREATE TABLE IF NOT EXISTS public.strands (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.topics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    strand_id UUID NOT NULL REFERENCES public.strands(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    order_index INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    topic_id UUID NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    short_explanation TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.objectives (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lesson_resources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID UNIQUE NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    primary_youtube_id TEXT NOT NULL,
    fallback_youtube_id TEXT,
    duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
    status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending_review', 'rejected', 'stale')),
    approved_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatic updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_parents_updated_at ON public.parents;
CREATE TRIGGER tr_parents_updated_at
BEFORE UPDATE ON public.parents
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS tr_children_updated_at ON public.children;
CREATE TRIGGER tr_children_updated_at
BEFORE UPDATE ON public.children
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS tr_lessons_updated_at ON public.lessons;
CREATE TRIGGER tr_lessons_updated_at
BEFORE UPDATE ON public.lessons
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. Row-Level Security (RLS) Configuration
-- ============================================================================

ALTER TABLE public.parents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_resources ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Parents RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS parents_select_policy ON public.parents;
CREATE POLICY parents_select_policy ON public.parents
    FOR SELECT
    USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS parents_insert_policy ON public.parents;
CREATE POLICY parents_insert_policy ON public.parents
    FOR INSERT
    WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS parents_update_policy ON public.parents;
CREATE POLICY parents_update_policy ON public.parents
    FOR UPDATE
    USING (id = auth.uid() OR public.is_admin())
    WITH CHECK (id = auth.uid() OR public.is_admin());

-- ----------------------------------------------------------------------------
-- Consents RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS consents_select_policy ON public.consents;
CREATE POLICY consents_select_policy ON public.consents
    FOR SELECT
    USING (parent_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS consents_insert_policy ON public.consents;
CREATE POLICY consents_insert_policy ON public.consents
    FOR INSERT
    WITH CHECK (parent_id = auth.uid());

-- ----------------------------------------------------------------------------
-- Children RLS (Strict isolation: a parent only accesses their own children)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS children_select_policy ON public.children;
CREATE POLICY children_select_policy ON public.children
    FOR SELECT
    USING (parent_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS children_insert_policy ON public.children;
CREATE POLICY children_insert_policy ON public.children
    FOR INSERT
    WITH CHECK (parent_id = auth.uid());

DROP POLICY IF EXISTS children_update_policy ON public.children;
CREATE POLICY children_update_policy ON public.children
    FOR UPDATE
    USING (parent_id = auth.uid() OR public.is_admin())
    WITH CHECK (parent_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS children_delete_policy ON public.children;
CREATE POLICY children_delete_policy ON public.children
    FOR DELETE
    USING (parent_id = auth.uid() OR public.is_admin());

-- ----------------------------------------------------------------------------
-- Curriculum RLS (Read-only for all users, write/admin only for admins)
-- ----------------------------------------------------------------------------

-- Levels
DROP POLICY IF EXISTS levels_read_policy ON public.levels;
CREATE POLICY levels_read_policy ON public.levels FOR SELECT USING (true);
DROP POLICY IF EXISTS levels_admin_write ON public.levels;
CREATE POLICY levels_admin_write ON public.levels FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Subjects
DROP POLICY IF EXISTS subjects_read_policy ON public.subjects;
CREATE POLICY subjects_read_policy ON public.subjects FOR SELECT USING (true);
DROP POLICY IF EXISTS subjects_admin_write ON public.subjects;
CREATE POLICY subjects_admin_write ON public.subjects FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Strands
DROP POLICY IF EXISTS strands_read_policy ON public.strands;
CREATE POLICY strands_read_policy ON public.strands FOR SELECT USING (true);
DROP POLICY IF EXISTS strands_admin_write ON public.strands;
CREATE POLICY strands_admin_write ON public.strands FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Topics
DROP POLICY IF EXISTS topics_read_policy ON public.topics;
CREATE POLICY topics_read_policy ON public.topics FOR SELECT USING (true);
DROP POLICY IF EXISTS topics_admin_write ON public.topics;
CREATE POLICY topics_admin_write ON public.topics FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Lessons
DROP POLICY IF EXISTS lessons_read_policy ON public.lessons;
CREATE POLICY lessons_read_policy ON public.lessons FOR SELECT USING (true);
DROP POLICY IF EXISTS lessons_admin_write ON public.lessons;
CREATE POLICY lessons_admin_write ON public.lessons FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Objectives
DROP POLICY IF EXISTS objectives_read_policy ON public.objectives;
CREATE POLICY objectives_read_policy ON public.objectives FOR SELECT USING (true);
DROP POLICY IF EXISTS objectives_admin_write ON public.objectives;
CREATE POLICY objectives_admin_write ON public.objectives FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Lesson Resources (Children only see approved videos)
DROP POLICY IF EXISTS resources_read_policy ON public.lesson_resources;
CREATE POLICY resources_read_policy ON public.lesson_resources
    FOR SELECT
    USING (status = 'approved' OR public.is_admin());

DROP POLICY IF EXISTS resources_admin_write ON public.lesson_resources;
CREATE POLICY resources_admin_write ON public.lesson_resources
    FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());
