-- Kidzilla Milestone 11E.4: Verified Lesson Runs & Transactional RPCs
-- Development and remote CI testing only.
-- Keeps existing 6-arg save_verified_attempt intact for backward compatibility.

-- ============================================================================
-- 1. Dedicated lesson_runs table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.lesson_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    current_step TEXT NOT NULL DEFAULT 'not_started'
        CHECK (current_step IN ('not_started', 'watching', 'explained', 'practising', 'assignment', 'completed')),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'completed', 'abandoned')),
    assignment_score INTEGER CHECK (assignment_score IS NULL OR assignment_score >= 0),
    assignment_total INTEGER CHECK (assignment_total IS NULL OR assignment_total >= 0),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- At most one active run per (child_id, lesson_id) even under concurrent starts.
CREATE UNIQUE INDEX IF NOT EXISTS lesson_runs_one_active_per_child_lesson
    ON public.lesson_runs (child_id, lesson_id)
    WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_lesson_runs_child_lesson_started
    ON public.lesson_runs (child_id, lesson_id, started_at DESC);

DROP TRIGGER IF EXISTS tr_lesson_runs_updated_at ON public.lesson_runs;
CREATE TRIGGER tr_lesson_runs_updated_at
BEFORE UPDATE ON public.lesson_runs
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.lesson_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lesson_runs_select_policy ON public.lesson_runs;
CREATE POLICY lesson_runs_select_policy ON public.lesson_runs
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

REVOKE INSERT, UPDATE, DELETE ON public.lesson_runs FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 2. Backward-compatible nullable run_id foreign keys
-- Existing historical records retain run_id IS NULL.
-- ============================================================================

ALTER TABLE public.attempts
    ADD COLUMN IF NOT EXISTS run_id UUID REFERENCES public.lesson_runs(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_attempts_child_lesson_run
    ON public.attempts (child_id, lesson_id, run_id, attempted_at ASC);

ALTER TABLE public.learning_events
    ADD COLUMN IF NOT EXISTS run_id UUID REFERENCES public.lesson_runs(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_learning_events_child_lesson_run
    ON public.learning_events (child_id, lesson_id, run_id, created_at ASC);

-- ============================================================================
-- 3. Transactional Lesson Run RPCs (service_role only)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.start_lesson_run(
    p_child_id UUID,
    p_lesson_id UUID
)
RETURNS TABLE (
    out_run_id UUID,
    out_current_step TEXT,
    out_status TEXT,
    out_created BOOLEAN
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_run public.lesson_runs%ROWTYPE;
    v_attempt INTEGER;
BEGIN
    FOR v_attempt IN 1..3 LOOP
        INSERT INTO public.lesson_runs (child_id, lesson_id, current_step, status)
        VALUES (p_child_id, p_lesson_id, 'watching', 'active')
        ON CONFLICT (child_id, lesson_id) WHERE status = 'active' DO NOTHING
        RETURNING * INTO v_run;

        IF FOUND THEN
            INSERT INTO public.learning_events (child_id, lesson_id, run_id, event_type, payload)
            VALUES (
                p_child_id,
                p_lesson_id,
                v_run.id,
                'step_transition',
                jsonb_build_object(
                    'fromStep', 'not_started',
                    'toStep', 'watching',
                    'runId', v_run.id,
                    'timestamp', NOW()
                )
            );
            RETURN QUERY SELECT v_run.id, v_run.current_step, v_run.status, TRUE;
            RETURN;
        END IF;

        SELECT * INTO v_run
        FROM public.lesson_runs lr
        WHERE lr.child_id = p_child_id
          AND lr.lesson_id = p_lesson_id
          AND lr.status = 'active'
        FOR UPDATE;

        IF FOUND THEN
            RETURN QUERY SELECT v_run.id, v_run.current_step, v_run.status, FALSE;
            RETURN;
        END IF;
    END LOOP;

    RAISE EXCEPTION 'Could not start lesson run';
END;
$$;

CREATE OR REPLACE FUNCTION public.save_verified_run_attempt(
    p_child_id UUID,
    p_lesson_id UUID,
    p_run_id UUID,
    p_question_id UUID,
    p_submission_id UUID,
    p_given_answer TEXT,
    p_is_correct BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_run public.lesson_runs%ROWTYPE;
    v_assignment BOOLEAN;
    v_attempt public.attempts%ROWTYPE;
BEGIN
    IF p_run_id IS NULL THEN
        RAISE EXCEPTION 'Invalid or inactive lesson run';
    END IF;

    SELECT * INTO v_run
    FROM public.lesson_runs lr
    WHERE lr.id = p_run_id
      AND lr.child_id = p_child_id
      AND lr.lesson_id = p_lesson_id
    FOR UPDATE;

    IF NOT FOUND OR v_run.status <> 'active' THEN
        RAISE EXCEPTION 'Invalid or inactive lesson run';
    END IF;

    SELECT q.is_assignment INTO v_assignment
    FROM public.questions q
    WHERE q.id = p_question_id
      AND q.lesson_id = p_lesson_id
      AND q.status = 'approved';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Question unavailable';
    END IF;

    IF (v_assignment AND v_run.current_step <> 'assignment')
       OR (NOT v_assignment AND v_run.current_step <> 'practising') THEN
        RAISE EXCEPTION 'Incorrect assessment stage';
    END IF;

    INSERT INTO public.attempts (
        child_id,
        lesson_id,
        run_id,
        question_id,
        submission_id,
        given_answer,
        is_correct
    )
    VALUES (
        p_child_id,
        p_lesson_id,
        p_run_id,
        p_question_id,
        p_submission_id,
        p_given_answer,
        p_is_correct
    )
    ON CONFLICT (child_id, submission_id) DO NOTHING
    RETURNING * INTO v_attempt;

    IF NOT FOUND THEN
        SELECT * INTO STRICT v_attempt
        FROM public.attempts a
        WHERE a.child_id = p_child_id
          AND a.submission_id = p_submission_id;

        IF v_attempt.lesson_id <> p_lesson_id
           OR v_attempt.question_id <> p_question_id
           OR v_attempt.given_answer <> p_given_answer
           OR v_attempt.run_id IS DISTINCT FROM p_run_id THEN
            RAISE EXCEPTION 'Submission identifier already used';
        END IF;

        RETURN v_attempt.is_correct;
    END IF;

    INSERT INTO public.learning_events (child_id, lesson_id, run_id, event_type, payload)
    VALUES (
        p_child_id,
        p_lesson_id,
        p_run_id,
        CASE WHEN v_assignment THEN 'assignment_completed' ELSE 'practice_attempt' END,
        jsonb_build_object(
            'questionId', p_question_id,
            'givenAnswer', p_given_answer,
            'isCorrect', p_is_correct,
            'runId', p_run_id,
            'timestamp', NOW()
        )
    );

    RETURN v_attempt.is_correct;
END;
$$;

CREATE OR REPLACE FUNCTION public.transition_lesson_run(
    p_child_id UUID,
    p_lesson_id UUID,
    p_run_id UUID,
    p_from_step TEXT,
    p_to_step TEXT
)
RETURNS TABLE (
    out_run_id UUID,
    out_current_step TEXT,
    out_status TEXT
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_run public.lesson_runs%ROWTYPE;
BEGIN
    IF NOT (
        (p_from_step = 'watching' AND p_to_step = 'explained')
        OR (p_from_step = 'explained' AND p_to_step = 'practising')
        OR (p_from_step = 'practising' AND p_to_step = 'assignment')
    ) THEN
        RAISE EXCEPTION 'Invalid state transition';
    END IF;

    SELECT * INTO v_run
    FROM public.lesson_runs lr
    WHERE lr.id = p_run_id
      AND lr.child_id = p_child_id
      AND lr.lesson_id = p_lesson_id
    FOR UPDATE;

    IF NOT FOUND OR v_run.status <> 'active' THEN
        RAISE EXCEPTION 'Invalid or inactive lesson run';
    END IF;

    IF v_run.current_step <> p_from_step THEN
        RAISE EXCEPTION 'Lesson step mismatch: expected %', v_run.current_step;
    END IF;

    UPDATE public.lesson_runs lr
    SET current_step = p_to_step
    WHERE lr.id = p_run_id
    RETURNING * INTO v_run;

    INSERT INTO public.learning_events (child_id, lesson_id, run_id, event_type, payload)
    VALUES (
        p_child_id,
        p_lesson_id,
        p_run_id,
        'step_transition',
        jsonb_build_object(
            'fromStep', p_from_step,
            'toStep', p_to_step,
            'runId', p_run_id,
            'timestamp', NOW()
        )
    );

    RETURN QUERY SELECT v_run.id, v_run.current_step, v_run.status;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_verified_lesson_run(
    p_child_id UUID,
    p_lesson_id UUID,
    p_run_id UUID
)
RETURNS TABLE (
    out_run_id UUID,
    out_assignment_score INTEGER,
    out_assignment_total INTEGER,
    out_already_completed BOOLEAN
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_run public.lesson_runs%ROWTYPE;
    v_total INTEGER := 0;
    v_answered INTEGER := 0;
    v_score INTEGER := 0;
    v_stars INTEGER := 2;
BEGIN
    SELECT * INTO v_run
    FROM public.lesson_runs lr
    WHERE lr.id = p_run_id
      AND lr.child_id = p_child_id
      AND lr.lesson_id = p_lesson_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive lesson run';
    END IF;

    IF v_run.status = 'completed' THEN
        IF EXISTS (
            SELECT 1
            FROM public.lesson_runs r2
            WHERE r2.child_id = p_child_id
              AND r2.lesson_id = p_lesson_id
              AND (
                  r2.started_at > v_run.started_at
                  OR (
                      r2.started_at = v_run.started_at
                      AND r2.id <> v_run.id
                      AND r2.status = 'active'
                  )
              )
        ) THEN
            RAISE EXCEPTION 'Stale lesson run';
        END IF;

        RETURN QUERY
        SELECT
            v_run.id,
            COALESCE(v_run.assignment_score, 0),
            COALESCE(v_run.assignment_total, 0),
            TRUE;
        RETURN;
    END IF;

    IF v_run.status <> 'active' THEN
        RAISE EXCEPTION 'Invalid or inactive lesson run';
    END IF;

    IF v_run.current_step <> 'assignment' THEN
        RAISE EXCEPTION 'Lesson step mismatch: expected %', v_run.current_step;
    END IF;

    WITH assignment_qs AS (
        SELECT q.id
        FROM public.questions q
        WHERE q.lesson_id = p_lesson_id
          AND q.is_assignment = TRUE
          AND q.status = 'approved'
    ),
    first_attempts AS (
        SELECT DISTINCT ON (a.question_id)
            a.question_id,
            a.is_correct
        FROM public.attempts a
        WHERE a.child_id = p_child_id
          AND a.lesson_id = p_lesson_id
          AND a.run_id = p_run_id
        ORDER BY a.question_id, a.attempted_at ASC, a.id ASC
    )
    SELECT
        COUNT(aq.id)::INTEGER,
        COUNT(fa.question_id)::INTEGER,
        COALESCE(SUM(CASE WHEN fa.is_correct THEN 1 ELSE 0 END), 0)::INTEGER
    INTO v_total, v_answered, v_score
    FROM assignment_qs aq
    LEFT JOIN first_attempts fa ON fa.question_id = aq.id;

    IF v_answered < v_total THEN
        RAISE EXCEPTION 'Incomplete assignment: % question(s) remaining', (v_total - v_answered);
    END IF;

    IF v_total <= 0 THEN
        v_stars := 2;
    ELSIF v_score >= v_total THEN
        v_stars := 3;
    ELSIF v_score * 5 >= v_total * 3 THEN
        v_stars := 2;
    ELSE
        v_stars := 1;
    END IF;

    UPDATE public.lesson_runs lr
    SET current_step = 'completed',
        status = 'completed',
        assignment_score = v_score,
        assignment_total = v_total,
        completed_at = NOW()
    WHERE lr.id = p_run_id;

    INSERT INTO public.learning_events (child_id, lesson_id, run_id, event_type, payload)
    VALUES
        (
            p_child_id,
            p_lesson_id,
            p_run_id,
            'step_transition',
            jsonb_build_object(
                'fromStep', 'assignment',
                'toStep', 'completed',
                'runId', p_run_id,
                'timestamp', NOW()
            )
        ),
        (
            p_child_id,
            p_lesson_id,
            p_run_id,
            'lesson_completed',
            jsonb_build_object(
                'assignmentScore', v_score,
                'assignmentTotal', v_total,
                'starsEarned', v_stars,
                'runId', p_run_id,
                'timestamp', NOW()
            )
        );

    RETURN QUERY SELECT p_run_id, v_score, v_total, FALSE;
END;
$$;

-- Restrict execution of all four transactional RPCs strictly to service_role
REVOKE ALL ON FUNCTION public.start_lesson_run(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_lesson_run(UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.save_verified_run_attempt(UUID, UUID, UUID, UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_verified_run_attempt(UUID, UUID, UUID, UUID, UUID, TEXT, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.transition_lesson_run(UUID, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_lesson_run(UUID, UUID, UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.complete_verified_lesson_run(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_verified_lesson_run(UUID, UUID, UUID) TO service_role;
