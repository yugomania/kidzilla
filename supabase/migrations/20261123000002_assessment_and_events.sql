-- KidHubby Assessment & Learning Events
-- Milestone 2, Part C: Questions, Attempts, and Append-Only Learning Events

-- ============================================================================
-- 1. Question Bank
-- Types: multiple_choice, true_false, tap_to_match, number_entry
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    objective_id UUID REFERENCES public.objectives(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK (type IN ('multiple_choice', 'true_false', 'tap_to_match', 'number_entry')),
    prompt TEXT NOT NULL,
    options JSONB NOT NULL DEFAULT '[]'::jsonb,
    correct_answer TEXT NOT NULL,
    explanation TEXT NOT NULL,
    is_assignment BOOLEAN NOT NULL DEFAULT FALSE,
    is_sample BOOLEAN NOT NULL DEFAULT FALSE,
    order_index INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. Question Attempts
-- Records each answer submitted by a child
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    given_answer TEXT NOT NULL,
    is_correct BOOLEAN NOT NULL,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. Append-Only Learning Events
-- Tracks every state machine transition and milestone event
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.learning_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. Row-Level Security
-- ============================================================================

ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_events ENABLE ROW LEVEL SECURITY;

-- Questions RLS: Read-only for all, write for admins only
DROP POLICY IF EXISTS questions_read_policy ON public.questions;
CREATE POLICY questions_read_policy ON public.questions
    FOR SELECT USING (true);

DROP POLICY IF EXISTS questions_admin_write ON public.questions;
CREATE POLICY questions_admin_write ON public.questions
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Attempts RLS: Parents can access attempts of their own children
DROP POLICY IF EXISTS attempts_select_policy ON public.attempts;
CREATE POLICY attempts_select_policy ON public.attempts
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS attempts_insert_policy ON public.attempts;
CREATE POLICY attempts_insert_policy ON public.attempts
    FOR INSERT
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

-- Learning Events RLS: Append-only for child sessions; no updates or deletes
DROP POLICY IF EXISTS events_select_policy ON public.learning_events;
CREATE POLICY events_select_policy ON public.learning_events
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS events_insert_policy ON public.learning_events;
CREATE POLICY events_insert_policy ON public.learning_events
    FOR INSERT
    WITH CHECK (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );
