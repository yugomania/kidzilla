-- KidHubby v0.2 Schema Additions & Security Hardening
-- Milestone 2, Part A: objective_prerequisites (with cycle prevention),
-- child_subject_levels, data minimisation (drop consents.ip_address),
-- question approval gating, and RLS hardening.

-- ============================================================================
-- 1. Harden Admin Verification Helper
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.parents
        WHERE id = auth.uid() AND role = 'admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public, pg_temp;

-- ============================================================================
-- 2. Harden Parents RLS (Prevent Self-Promotion to Admin)
-- ============================================================================

DROP POLICY IF EXISTS parents_insert_policy ON public.parents;
CREATE POLICY parents_insert_policy ON public.parents
    FOR INSERT
    WITH CHECK ((id = auth.uid() AND role = 'parent') OR public.is_admin());

DROP POLICY IF EXISTS parents_update_policy ON public.parents;
CREATE POLICY parents_update_policy ON public.parents
    FOR UPDATE
    USING (id = auth.uid() OR public.is_admin())
    WITH CHECK ((id = auth.uid() AND role = 'parent') OR public.is_admin());

-- ============================================================================
-- 3. Data Minimisation on Consents
-- PRD 8.1 requires consent timestamp and version only; drop unused ip_address.
-- ============================================================================

ALTER TABLE public.consents DROP COLUMN IF EXISTS ip_address;

-- ============================================================================
-- 4. Question Approval Status & RLS Gating
-- Children / non-admins can only read approved questions (not draft or rejected).
-- ============================================================================

ALTER TABLE public.questions
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'approved', 'rejected'));

DROP POLICY IF EXISTS questions_read_policy ON public.questions;
CREATE POLICY questions_read_policy ON public.questions
    FOR SELECT
    USING (status = 'approved' OR public.is_admin());

-- ============================================================================
-- 5. Objective Prerequisites (Cycle-Free Curriculum DAG)
-- Links each objective to prerequisite objectives (e.g., counting before addition)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.objective_prerequisites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    objective_id UUID NOT NULL REFERENCES public.objectives(id) ON DELETE CASCADE,
    prerequisite_objective_id UUID NOT NULL REFERENCES public.objectives(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT objective_prerequisites_no_self CHECK (objective_id <> prerequisite_objective_id),
    CONSTRAINT objective_prerequisites_unique UNIQUE (objective_id, prerequisite_objective_id)
);

CREATE INDEX IF NOT EXISTS idx_objective_prerequisites_objective_id
    ON public.objective_prerequisites(objective_id);

CREATE INDEX IF NOT EXISTS idx_objective_prerequisites_prereq_id
    ON public.objective_prerequisites(prerequisite_objective_id);

-- Reject direct and transitive cycles (e.g. A -> B and B -> A)
CREATE OR REPLACE FUNCTION public.prevent_objective_prerequisite_cycle()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.objective_id = NEW.prerequisite_objective_id THEN
        RAISE EXCEPTION 'An objective cannot depend on itself (%).', NEW.objective_id
            USING ERRCODE = 'check_violation';
    END IF;

    IF EXISTS (
        WITH RECURSIVE prereq_chain(obj_id) AS (
            SELECT op.prerequisite_objective_id
            FROM public.objective_prerequisites op
            WHERE op.objective_id = NEW.prerequisite_objective_id
              AND (TG_OP = 'INSERT' OR op.id <> NEW.id)
            UNION
            SELECT op.prerequisite_objective_id
            FROM public.objective_prerequisites op
            JOIN prereq_chain pc ON op.objective_id = pc.obj_id
            WHERE (TG_OP = 'INSERT' OR op.id <> NEW.id)
        )
        SELECT 1 FROM prereq_chain WHERE obj_id = NEW.objective_id
    ) THEN
        RAISE EXCEPTION 'Cycle detected in objective_prerequisites between % and %.',
            NEW.objective_id, NEW.prerequisite_objective_id
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS tr_objective_prerequisites_prevent_cycle ON public.objective_prerequisites;
CREATE TRIGGER tr_objective_prerequisites_prevent_cycle
BEFORE INSERT OR UPDATE ON public.objective_prerequisites
FOR EACH ROW EXECUTE FUNCTION public.prevent_objective_prerequisite_cycle();

ALTER TABLE public.objective_prerequisites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS objective_prerequisites_read_policy ON public.objective_prerequisites;
CREATE POLICY objective_prerequisites_read_policy ON public.objective_prerequisites
    FOR SELECT
    USING (true);

DROP POLICY IF EXISTS objective_prerequisites_admin_write ON public.objective_prerequisites;
CREATE POLICY objective_prerequisites_admin_write ON public.objective_prerequisites
    FOR ALL
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- 6. Child Subject Levels (Per-Subject Working Level Separate from School Grade)
-- A child's school grade lives on children.grade_level; their working level per
-- subject lives here and is set by parent or assessment.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.child_subject_levels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    subject_code TEXT NOT NULL CHECK (subject_code IN ('english', 'mathematics')),
    working_level TEXT NOT NULL CHECK (working_level IN ('grade_1', 'grade_2', 'grade_3')) REFERENCES public.levels(code) ON UPDATE CASCADE,
    source TEXT NOT NULL CHECK (source IN ('parent', 'assessment')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT child_subject_levels_unique UNIQUE (child_id, subject_code)
);

CREATE INDEX IF NOT EXISTS idx_child_subject_levels_child_id
    ON public.child_subject_levels(child_id);

DROP TRIGGER IF EXISTS tr_child_subject_levels_updated_at ON public.child_subject_levels;
CREATE TRIGGER tr_child_subject_levels_updated_at
BEFORE UPDATE ON public.child_subject_levels
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.child_subject_levels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS child_subject_levels_select_policy ON public.child_subject_levels;
CREATE POLICY child_subject_levels_select_policy ON public.child_subject_levels
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.children c
            WHERE c.id = child_id AND c.parent_id = auth.uid()
        )
        OR public.is_admin()
    );

DROP POLICY IF EXISTS child_subject_levels_insert_policy ON public.child_subject_levels;
CREATE POLICY child_subject_levels_insert_policy ON public.child_subject_levels
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.children c
            WHERE c.id = child_id AND c.parent_id = auth.uid()
        )
        OR public.is_admin()
    );

DROP POLICY IF EXISTS child_subject_levels_update_policy ON public.child_subject_levels;
CREATE POLICY child_subject_levels_update_policy ON public.child_subject_levels
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.children c
            WHERE c.id = child_id AND c.parent_id = auth.uid()
        )
        OR public.is_admin()
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.children c
            WHERE c.id = child_id AND c.parent_id = auth.uid()
        )
        OR public.is_admin()
    );

DROP POLICY IF EXISTS child_subject_levels_delete_policy ON public.child_subject_levels;
CREATE POLICY child_subject_levels_delete_policy ON public.child_subject_levels
    FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.children c
            WHERE c.id = child_id AND c.parent_id = auth.uid()
        )
        OR public.is_admin()
    );
