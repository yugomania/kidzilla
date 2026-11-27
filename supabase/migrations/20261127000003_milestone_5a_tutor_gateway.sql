-- KidHubby Milestone 5, Part A: Tutor Gateway Core Tables, Append-Only RLS, & Cost Ledger

-- ============================================================================
-- 1. Tutor Sessions (Pseudonymous session ID sent to external models)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tutor_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    pseudonymous_session_id TEXT NOT NULL,
    provider TEXT NOT NULL CHECK (provider IN ('stub', 'local', 'gemini', 'huggingface', 'openai')),
    model TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tutor_sessions_child_started
    ON public.tutor_sessions (child_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_tutor_sessions_started
    ON public.tutor_sessions (started_at DESC);

-- ============================================================================
-- 2. Tutor Messages (90-day content purge; costs & flag metadata retained)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tutor_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.tutor_sessions(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('child', 'tutor')),
    content TEXT,
    content_purged_at TIMESTAMPTZ,
    flagged BOOLEAN NOT NULL DEFAULT FALSE,
    flag_reason TEXT,
    tokens_in INTEGER NOT NULL DEFAULT 0 CHECK (tokens_in >= 0),
    tokens_out INTEGER NOT NULL DEFAULT 0 CHECK (tokens_out >= 0),
    latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
    cost_estimate NUMERIC(12, 6) NOT NULL DEFAULT 0 CHECK (cost_estimate >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tutor_messages_session_created
    ON public.tutor_messages (session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tutor_messages_flagged_created
    ON public.tutor_messages (flagged, created_at DESC);

-- ============================================================================
-- 3. Tutor Flags (Safety & Moderation Escalation Ledger)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tutor_flags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES public.tutor_sessions(id) ON DELETE CASCADE,
    message_id UUID REFERENCES public.tutor_messages(id) ON DELETE CASCADE,
    child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
    source TEXT NOT NULL CHECK (
        source IN ('input_moderation', 'output_moderation', 'provider_fallback', 'rate_limit', 'cost_cap')
    ),
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tutor_flags_created
    ON public.tutor_flags (created_at DESC);

-- ============================================================================
-- 4. Usage Costs (Daily Request, Token & Spend Aggregation per Provider & Task)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.usage_costs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date DATE NOT NULL DEFAULT (TIMEZONE('UTC', NOW()))::DATE,
    provider TEXT NOT NULL CHECK (provider IN ('stub', 'local', 'gemini', 'huggingface', 'openai')),
    task TEXT NOT NULL CHECK (task IN ('tutor', 'scoring', 'generation')),
    requests INTEGER NOT NULL DEFAULT 0 CHECK (requests >= 0),
    tokens INTEGER NOT NULL DEFAULT 0 CHECK (tokens >= 0),
    cost NUMERIC(12, 6) NOT NULL DEFAULT 0 CHECK (cost >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT usage_costs_date_provider_task_unique UNIQUE (date, provider, task)
);

-- ============================================================================
-- 5. Preset Tutor Response Cache (Never stores free-text requests)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tutor_response_cache (
    cache_key TEXT PRIMARY KEY,
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    mode TEXT NOT NULL CHECK (mode IN ('hint', 'explain_simply', 'example', 'read_question')),
    hint_level INTEGER NOT NULL CHECK (hint_level >= 0),
    question_id UUID REFERENCES public.questions(id) ON DELETE CASCADE,
    prompt_version TEXT NOT NULL,
    reply_text TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. Atomic Server-Side Cost Increment Function (Service Role Only)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.increment_usage_cost(
    p_date DATE,
    p_provider TEXT,
    p_task TEXT,
    p_requests INTEGER,
    p_tokens INTEGER,
    p_cost NUMERIC
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    INSERT INTO public.usage_costs (date, provider, task, requests, tokens, cost, updated_at)
    VALUES (
        p_date,
        p_provider,
        p_task,
        GREATEST(0, COALESCE(p_requests, 0)),
        GREATEST(0, COALESCE(p_tokens, 0)),
        GREATEST(0, COALESCE(p_cost, 0)),
        NOW()
    )
    ON CONFLICT (date, provider, task)
    DO UPDATE SET
        requests = public.usage_costs.requests + GREATEST(0, COALESCE(EXCLUDED.requests, 0)),
        tokens = public.usage_costs.tokens + GREATEST(0, COALESCE(EXCLUDED.tokens, 0)),
        cost = public.usage_costs.cost + GREATEST(0, COALESCE(EXCLUDED.cost, 0)),
        updated_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.increment_usage_cost(DATE, TEXT, TEXT, INTEGER, INTEGER, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_usage_cost(DATE, TEXT, TEXT, INTEGER, INTEGER, NUMERIC) TO service_role;

-- ============================================================================
-- 7. Strict Append-Only RLS Policies (Service Role Writes Only; Client Read Only)
-- ============================================================================

ALTER TABLE public.tutor_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_response_cache ENABLE ROW LEVEL SECURITY;

-- Prevent any authenticated/anon client INSERT, UPDATE, or DELETE on tutor tables
REVOKE INSERT, UPDATE, DELETE ON public.tutor_sessions FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tutor_messages FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tutor_flags FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.usage_costs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.tutor_response_cache FROM anon, authenticated;

DROP POLICY IF EXISTS tutor_sessions_select_policy ON public.tutor_sessions;
CREATE POLICY tutor_sessions_select_policy ON public.tutor_sessions
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS tutor_messages_select_policy ON public.tutor_messages;
CREATE POLICY tutor_messages_select_policy ON public.tutor_messages
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1
            FROM public.tutor_sessions ts
            JOIN public.children c ON c.id = ts.child_id
            WHERE ts.id = session_id
              AND c.parent_id = auth.uid()
        )
        OR public.is_admin()
    );

DROP POLICY IF EXISTS tutor_flags_select_policy ON public.tutor_flags;
CREATE POLICY tutor_flags_select_policy ON public.tutor_flags
    FOR SELECT
    USING (
        child_id IN (SELECT id FROM public.children WHERE parent_id = auth.uid())
        OR public.is_admin()
    );

DROP POLICY IF EXISTS usage_costs_admin_select ON public.usage_costs;
CREATE POLICY usage_costs_admin_select ON public.usage_costs
    FOR SELECT
    USING (public.is_admin());

DROP POLICY IF EXISTS tutor_cache_admin_select ON public.tutor_response_cache;
CREATE POLICY tutor_cache_admin_select ON public.tutor_response_cache
    FOR SELECT
    USING (public.is_admin());
