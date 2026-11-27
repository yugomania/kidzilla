-- KidHubby Milestone 4, Part B: Parent Dashboard Projection Tables
-- Tables: child_daily_summary, child_objective_summary
-- Built idempotently by the projection job from learning_events, attempts, and objective_mastery.
-- Dashboard UI/queries read ONLY these projection tables + working_level_proposals + children + child_subject_levels.

-- ============================================================================
-- 1. Child Daily Summary Projection Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.child_daily_summary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    local_date DATE NOT NULL,
    lessons_completed INTEGER NOT NULL DEFAULT 0 CHECK (lessons_completed >= 0),
    active_minutes INTEGER NOT NULL DEFAULT 0 CHECK (active_minutes >= 0),
    questions_answered INTEGER NOT NULL DEFAULT 0 CHECK (questions_answered >= 0),
    correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
    last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT child_daily_summary_unique UNIQUE (child_id, local_date)
);

CREATE INDEX IF NOT EXISTS idx_child_daily_summary_child_date
    ON public.child_daily_summary(child_id, local_date DESC);

ALTER TABLE public.child_daily_summary ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS child_daily_summary_select_policy ON public.child_daily_summary;
CREATE POLICY child_daily_summary_select_policy ON public.child_daily_summary
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS child_daily_summary_insert_policy ON public.child_daily_summary;
CREATE POLICY child_daily_summary_insert_policy ON public.child_daily_summary
    FOR INSERT
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS child_daily_summary_update_policy ON public.child_daily_summary;
CREATE POLICY child_daily_summary_update_policy ON public.child_daily_summary
    FOR UPDATE
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    )
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS child_daily_summary_delete_policy ON public.child_daily_summary;
CREATE POLICY child_daily_summary_delete_policy ON public.child_daily_summary
    FOR DELETE
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

-- ============================================================================
-- 2. Child Objective Summary Projection Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.child_objective_summary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    objective_id UUID NOT NULL REFERENCES public.objectives(id) ON DELETE CASCADE,
    subject_code TEXT NOT NULL CHECK (subject_code IN ('english', 'mathematics')),
    mastery_status TEXT NOT NULL DEFAULT 'learning' CHECK (mastery_status IN ('learning', 'secure', 'needs_revision')),
    attempts_count INTEGER NOT NULL DEFAULT 0 CHECK (attempts_count >= 0),
    recent_attempts_count INTEGER NOT NULL DEFAULT 0 CHECK (recent_attempts_count >= 0),
    recent_correct_count INTEGER NOT NULL DEFAULT 0 CHECK (recent_correct_count >= 0),
    last_attempted_at TIMESTAMPTZ,
    last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT child_objective_summary_unique UNIQUE (child_id, objective_id)
);

CREATE INDEX IF NOT EXISTS idx_child_objective_summary_child_subject
    ON public.child_objective_summary(child_id, subject_code);

ALTER TABLE public.child_objective_summary ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS child_objective_summary_select_policy ON public.child_objective_summary;
CREATE POLICY child_objective_summary_select_policy ON public.child_objective_summary
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS child_objective_summary_insert_policy ON public.child_objective_summary;
CREATE POLICY child_objective_summary_insert_policy ON public.child_objective_summary
    FOR INSERT
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS child_objective_summary_update_policy ON public.child_objective_summary;
CREATE POLICY child_objective_summary_update_policy ON public.child_objective_summary
    FOR UPDATE
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    )
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS child_objective_summary_delete_policy ON public.child_objective_summary;
CREATE POLICY child_objective_summary_delete_policy ON public.child_objective_summary
    FOR DELETE
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );
