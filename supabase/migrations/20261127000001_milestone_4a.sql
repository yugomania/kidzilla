-- KidHubby Milestone 4, Part A:
-- 1. Parent timezone (default Africa/Lagos) for streak and daily time limit day boundaries
-- 2. Question provenance & rejection tracking
-- 3. Objective Mastery table (objective_mastery)
-- 4. Working Level Proposals table (working_level_proposals)
-- 5. Event-driven append-only Rewards tables (points_ledger, badges)

-- ============================================================================
-- 1. Parent Timezone
-- ============================================================================

ALTER TABLE public.parents
    ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Africa/Lagos';

-- ============================================================================
-- 2. Question Approval Provenance Metadata
-- ============================================================================

ALTER TABLE public.questions
    ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

ALTER TABLE public.questions
    ADD COLUMN IF NOT EXISTS generation_source TEXT NOT NULL DEFAULT 'manual'
    CHECK (generation_source IN ('manual', 'stub', 'ai'));

ALTER TABLE public.questions
    ADD COLUMN IF NOT EXISTS generation_status TEXT NOT NULL DEFAULT 'scored'
    CHECK (generation_status IN ('unscored', 'scored'));

-- ============================================================================
-- 3. Objective Mastery (Per Child, Per Objective)
-- Updated from attempts; never blocks a child from moving on.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.objective_mastery (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    objective_id UUID NOT NULL REFERENCES public.objectives(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'learning' CHECK (status IN ('learning', 'secure', 'needs_revision')),
    attempts_count INTEGER NOT NULL DEFAULT 0 CHECK (attempts_count >= 0),
    recent_attempts_count INTEGER NOT NULL DEFAULT 0 CHECK (recent_attempts_count >= 0),
    recent_correct_count INTEGER NOT NULL DEFAULT 0 CHECK (recent_correct_count >= 0),
    last_attempted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT objective_mastery_child_obj_unique UNIQUE (child_id, objective_id)
);

CREATE INDEX IF NOT EXISTS idx_objective_mastery_child_id
    ON public.objective_mastery(child_id);

DROP TRIGGER IF EXISTS tr_objective_mastery_updated_at ON public.objective_mastery;
CREATE TRIGGER tr_objective_mastery_updated_at
BEFORE UPDATE ON public.objective_mastery
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.objective_mastery ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS objective_mastery_select_policy ON public.objective_mastery;
CREATE POLICY objective_mastery_select_policy ON public.objective_mastery
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS objective_mastery_insert_policy ON public.objective_mastery;
CREATE POLICY objective_mastery_insert_policy ON public.objective_mastery
    FOR INSERT
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS objective_mastery_update_policy ON public.objective_mastery;
CREATE POLICY objective_mastery_update_policy ON public.objective_mastery
    FOR UPDATE
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    )
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS objective_mastery_delete_policy ON public.objective_mastery;
CREATE POLICY objective_mastery_delete_policy ON public.objective_mastery
    FOR DELETE
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

-- ============================================================================
-- 4. Working-Level Proposals (Per Child, Per Subject)
-- Proposals never auto-mutate child_subject_levels; only parent acceptance (Part B) does.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.working_level_proposals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    subject_code TEXT NOT NULL CHECK (subject_code IN ('english', 'mathematics')),
    current_level TEXT NOT NULL CHECK (current_level IN ('grade_1', 'grade_2', 'grade_3')) REFERENCES public.levels(code) ON UPDATE CASCADE,
    proposed_level TEXT NOT NULL CHECK (proposed_level IN ('grade_1', 'grade_2', 'grade_3')) REFERENCES public.levels(code) ON UPDATE CASCADE,
    direction TEXT NOT NULL CHECK (direction IN ('up', 'down')),
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'dismissed')),
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_working_level_proposals_pending
    ON public.working_level_proposals(child_id, subject_code)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_working_level_proposals_child_id
    ON public.working_level_proposals(child_id);

DROP TRIGGER IF EXISTS tr_working_level_proposals_updated_at ON public.working_level_proposals;
CREATE TRIGGER tr_working_level_proposals_updated_at
BEFORE UPDATE ON public.working_level_proposals
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.working_level_proposals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS working_level_proposals_select_policy ON public.working_level_proposals;
CREATE POLICY working_level_proposals_select_policy ON public.working_level_proposals
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS working_level_proposals_insert_policy ON public.working_level_proposals;
CREATE POLICY working_level_proposals_insert_policy ON public.working_level_proposals
    FOR INSERT
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS working_level_proposals_update_policy ON public.working_level_proposals;
CREATE POLICY working_level_proposals_update_policy ON public.working_level_proposals
    FOR UPDATE
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    )
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS working_level_proposals_delete_policy ON public.working_level_proposals;
CREATE POLICY working_level_proposals_delete_policy ON public.working_level_proposals
    FOR DELETE
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

-- ============================================================================
-- 5. Event-Driven Append-Only Rewards (points_ledger & badges)
-- Strictly append-only for parent/child sessions via RLS (SELECT + INSERT only).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.points_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    event_key TEXT NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('step_completed', 'lesson_stars', 'daily_streak', 'badge_bonus')),
    lesson_id UUID REFERENCES public.lessons(id) ON DELETE SET NULL,
    points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
    stars INTEGER NOT NULL DEFAULT 0 CHECK (stars >= 0),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT points_ledger_child_event_unique UNIQUE (child_id, event_key)
);

CREATE INDEX IF NOT EXISTS idx_points_ledger_child_id
    ON public.points_ledger(child_id);

ALTER TABLE public.points_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS points_ledger_select_policy ON public.points_ledger;
CREATE POLICY points_ledger_select_policy ON public.points_ledger
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS points_ledger_insert_policy ON public.points_ledger;
CREATE POLICY points_ledger_insert_policy ON public.points_ledger
    FOR INSERT
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

CREATE TABLE IF NOT EXISTS public.badges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    badge_code TEXT NOT NULL CHECK (badge_code IN ('first_lesson', 'three_day_streak', 'first_perfect_assignment', 'five_lessons_completed')),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT badges_child_code_unique UNIQUE (child_id, badge_code)
);

CREATE INDEX IF NOT EXISTS idx_badges_child_id
    ON public.badges(child_id);

ALTER TABLE public.badges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS badges_select_policy ON public.badges;
CREATE POLICY badges_select_policy ON public.badges
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS badges_insert_policy ON public.badges;
CREATE POLICY badges_insert_policy ON public.badges
    FOR INSERT
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );
