-- 12D: Grounded tutor admission, tested only in disposable CI Supabase.
-- One bounded per-child counter row and aggregate provider/day reservation.
-- No learner text, prompt, model output, lesson ID or identity in spend ledger.
CREATE TABLE public.child_tutor_admission (
  child_id uuid PRIMARY KEY REFERENCES public.children(id) ON DELETE CASCADE,
  quota_date date NOT NULL,
  requests_today integer NOT NULL DEFAULT 0 CHECK (requests_today BETWEEN 0 AND 20),
  recent_requests timestamptz[] NOT NULL DEFAULT '{}' CHECK (cardinality(recent_requests)<=6)
);
CREATE TABLE public.tutor_provider_reservations (
  quota_date date NOT NULL,
  provider text NOT NULL CHECK(provider IN ('openai','gemini','huggingface')),
  reserved_usd numeric(12,6) NOT NULL DEFAULT 0 CHECK(reserved_usd>=0),
  requests bigint NOT NULL DEFAULT 0 CHECK (requests>=0),
  PRIMARY KEY(quota_date,provider)
);
ALTER TABLE public.child_tutor_admission ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_provider_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.child_tutor_admission,public.tutor_provider_reservations FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.child_tutor_admission,public.tutor_provider_reservations TO service_role;

-- Serialization is across application processes. Reservations are never
-- refunded, even on provider timeout. Child deletion cascades only the
-- per-child quota row, not the anonymous aggregate financial reservation.
-- Count existing cost ledger on top of reservations (conservative double-
-- counting); this is an estimated app budget, not a provider billing guarantee.
CREATE FUNCTION public.reserve_grounded_tutor_budget(
  p_child_id uuid,p_lesson_id uuid,p_provider text,p_daily_cap numeric,p_reserve numeric,
  p_daily_limit integer,p_minute_limit integer
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_parent uuid;
  v_now timestamptz;
  v_date date;
  v_child public.child_tutor_admission%ROWTYPE;
  v_provider public.tutor_provider_reservations%ROWTYPE;
  v_recent timestamptz[];
  v_spend numeric;
BEGIN
  IF current_user<>'service_role' THEN RETURN 'unavailable'; END IF;
  IF p_provider NOT IN ('openai','gemini','huggingface') OR p_provider IS NULL
    OR p_daily_cap IS NULL OR p_reserve IS NULL OR NOT (p_daily_cap BETWEEN 0.000001 AND 1000)
    OR NOT (p_reserve BETWEEN 0.000001 AND p_daily_cap)
    OR round(p_daily_cap,6)<>p_daily_cap OR round(p_reserve,6)<>p_reserve
    OR p_daily_limit IS NULL OR p_daily_limit NOT BETWEEN 1 AND 20
    OR p_minute_limit IS NULL OR p_minute_limit NOT BETWEEN 1 AND 6 THEN
    RETURN 'unavailable';
  END IF;
  SELECT c.parent_id INTO v_parent FROM public.children c WHERE c.id=p_child_id;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  -- Shared consent lifecycle lock; after waiting, recheck current consent and
  -- the current child/run/published lesson. No external call happens in SQL.
  PERFORM 1 FROM public.parents p WHERE p.id=v_parent FOR UPDATE;
  IF NOT FOUND OR NOT public.has_current_parent_consent(v_parent) THEN RETURN 'unavailable'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.children c WHERE c.id=p_child_id AND c.parent_id=v_parent)
    OR NOT EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=p_lesson_id AND l.publication_state='published' AND l.is_sample=false)
    OR NOT EXISTS(SELECT 1 FROM public.lesson_runs r WHERE r.child_id=p_child_id AND r.lesson_id=p_lesson_id
      AND r.status='active' AND r.current_step='explained') THEN RETURN 'unavailable'; END IF;
  v_now:=clock_timestamp();
  v_date:=(v_now AT TIME ZONE 'UTC')::date;
  INSERT INTO public.child_tutor_admission(child_id,quota_date) VALUES(p_child_id,v_date)
    ON CONFLICT(child_id) DO NOTHING;
  SELECT * INTO v_child FROM public.child_tutor_admission WHERE child_id=p_child_id FOR UPDATE;
  SELECT coalesce(array_agg(t ORDER BY t),'{}'::timestamptz[]) INTO v_recent
    FROM unnest(v_child.recent_requests) t WHERE t>v_now-interval '60 seconds';
  IF v_child.quota_date=v_date AND v_child.requests_today>=p_daily_limit THEN RETURN 'daily_child_limit'; END IF;
  IF cardinality(v_recent)>=p_minute_limit THEN RETURN 'rate_limit'; END IF;
  INSERT INTO public.tutor_provider_reservations(quota_date,provider) VALUES(v_date,p_provider)
    ON CONFLICT(quota_date,provider) DO NOTHING;
  SELECT * INTO v_provider FROM public.tutor_provider_reservations
    WHERE quota_date=v_date AND provider=p_provider FOR UPDATE;
  IF (clock_timestamp() AT TIME ZONE 'UTC')::date<>v_date THEN RETURN 'unavailable'; END IF;
  SELECT coalesce(sum(cost),0) INTO v_spend FROM public.usage_costs WHERE date=v_date AND provider=p_provider;
  IF v_spend+v_provider.reserved_usd+p_reserve>p_daily_cap THEN RETURN 'provider_spend_cap'; END IF;
  UPDATE public.child_tutor_admission SET quota_date=v_date,
    requests_today=CASE WHEN v_child.quota_date=v_date THEN v_child.requests_today+1 ELSE 1 END,
    recent_requests=array_append(v_recent,v_now) WHERE child_id=p_child_id;
  UPDATE public.tutor_provider_reservations SET reserved_usd=reserved_usd+p_reserve,requests=requests+1
    WHERE quota_date=v_date AND provider=p_provider;
  RETURN 'admitted';
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_grounded_tutor_budget(uuid,uuid,text,numeric,numeric,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_grounded_tutor_budget(uuid,uuid,text,numeric,numeric,integer,integer) TO service_role;
