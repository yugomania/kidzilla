-- 11K.2: durable per-learner reconciliation with monotonic source revisions.
-- Queue metadata contains no prompts, answers, tokens, or child names.
CREATE TABLE public.child_reconciliation_jobs (
  child_id uuid PRIMARY KEY REFERENCES public.children(id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  rewards_revision bigint NOT NULL DEFAULT 0 CHECK (rewards_revision >= 0),
  projections_revision bigint NOT NULL DEFAULT 0 CHECK (projections_revision >= 0),
  due_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
  CHECK (rewards_revision <= revision AND projections_revision <= revision),
  CHECK ((lease_token IS NULL) = (lease_until IS NULL))
);
ALTER TABLE public.child_reconciliation_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.child_reconciliation_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.child_reconciliation_jobs TO service_role;
CREATE INDEX reconciliation_due_idx ON public.child_reconciliation_jobs(due_at, child_id)
  WHERE rewards_revision < revision OR projections_revision < revision;

-- Existing learner summaries/ledgers remain intact; old rows are eligible for
-- one reconciliation instead of pretending they have already synced.
INSERT INTO public.child_reconciliation_jobs(child_id) SELECT id FROM public.children;

CREATE FUNCTION public.enqueue_child_reconciliation(p_child_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- A child cascading out of the database must not recreate work.
  IF NOT EXISTS (SELECT 1 FROM public.children WHERE id = p_child_id) THEN RETURN; END IF;
  INSERT INTO public.child_reconciliation_jobs(child_id) VALUES(p_child_id)
  ON CONFLICT (child_id) DO UPDATE
     SET revision = public.child_reconciliation_jobs.revision + 1,
         due_at = clock_timestamp(), failure_count = 0;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_child_reconciliation(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_child_reconciliation(uuid) TO service_role;

CREATE FUNCTION public.enqueue_learning_source_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'children' THEN
    PERFORM public.enqueue_child_reconciliation(NEW.id);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.enqueue_child_reconciliation(OLD.child_id);
  ELSE
    PERFORM public.enqueue_child_reconciliation(NEW.child_id);
    IF TG_OP = 'UPDATE' AND OLD.child_id IS DISTINCT FROM NEW.child_id THEN
      PERFORM public.enqueue_child_reconciliation(OLD.child_id);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_learning_source_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reconciliation_new_child AFTER INSERT ON public.children
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_learning_source_change();
CREATE TRIGGER reconciliation_events AFTER INSERT OR UPDATE OR DELETE ON public.learning_events
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_learning_source_change();
CREATE TRIGGER reconciliation_attempts AFTER INSERT OR UPDATE OR DELETE ON public.attempts
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_learning_source_change();
CREATE TRIGGER reconciliation_mastery AFTER INSERT OR UPDATE OR DELETE ON public.objective_mastery
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_learning_source_change();

CREATE FUNCTION public.enqueue_family_reconciliation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_parent uuid; v_child uuid;
BEGIN
  IF TG_TABLE_NAME = 'parents' THEN v_parent := NEW.id; ELSE v_parent := NEW.parent_id; END IF;
  FOR v_child IN SELECT id FROM public.children WHERE parent_id = v_parent ORDER BY id LOOP
    PERFORM public.enqueue_child_reconciliation(v_child);
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_family_reconciliation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER reconciliation_timezone AFTER UPDATE OF timezone ON public.parents
  FOR EACH ROW WHEN (OLD.timezone IS DISTINCT FROM NEW.timezone)
  EXECUTE FUNCTION public.enqueue_family_reconciliation();
CREATE TRIGGER reconciliation_consent AFTER INSERT OR UPDATE OF revoked_at, superseded_at, consent_version ON public.consents
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_family_reconciliation();

-- Service-only snapshot acquisition. The shared parent row lock serializes
-- consent and source writes with revision acknowledgement/atomic replacement.
CREATE FUNCTION public.ensure_learning_revision(p_child_id uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_parent uuid; v_revision bigint;
BEGIN
  SELECT c.parent_id INTO v_parent FROM public.children c WHERE c.id = p_child_id;
  PERFORM 1 FROM public.parents p WHERE p.id = v_parent FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.consents c WHERE c.parent_id = v_parent
      AND c.consent_version = public.current_consent_version()
      AND c.revoked_at IS NULL AND c.superseded_at IS NULL
  ) THEN RAISE EXCEPTION 'Current parental consent required' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.child_reconciliation_jobs(child_id) VALUES(p_child_id)
  ON CONFLICT DO NOTHING;
  SELECT j.revision INTO v_revision FROM public.child_reconciliation_jobs j WHERE j.child_id = p_child_id;
  RETURN v_revision;
END;
$$;

CREATE FUNCTION public.acknowledge_rewards_revision(p_child_id uuid, p_revision bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF public.ensure_learning_revision(p_child_id) IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'Stale reward source revision' USING ERRCODE = '40001';
  END IF;
  UPDATE public.child_reconciliation_jobs
  SET rewards_revision = p_revision
  WHERE child_id = p_child_id AND revision = p_revision;
  RETURN FOUND;
END;
$$;

-- The entire replacement is one DB transaction. Child scope and timestamps
-- are chosen by SQL, not supplied inside the JSON records. A malformed row,
-- FK error, revoked consent or changed source revision rolls everything back.
CREATE FUNCTION public.apply_learning_projections(
  p_child_id uuid, p_revision bigint, p_daily jsonb, p_objectives jsonb
) RETURNS TABLE(out_daily_count integer, out_objective_count integer, out_updated_at timestamptz)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_updated timestamptz := clock_timestamp();
BEGIN
  IF p_daily IS NULL OR jsonb_typeof(p_daily) <> 'array' OR p_objectives IS NULL
    OR jsonb_typeof(p_objectives) <> 'array' THEN
    RAISE EXCEPTION 'Projection arrays required' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_daily) > 50000 OR jsonb_array_length(p_objectives) > 50000 THEN
    RAISE EXCEPTION 'Projection exceeds bounded size' USING ERRCODE = '22023';
  END IF;
  IF public.ensure_learning_revision(p_child_id) IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'Stale projection source revision' USING ERRCODE = '40001';
  END IF;
  PERFORM 1 FROM public.child_reconciliation_jobs j
    WHERE j.child_id = p_child_id AND j.revision = p_revision FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Stale projection source revision' USING ERRCODE = '40001'; END IF;

  INSERT INTO public.child_daily_summary
    (child_id, local_date, lessons_completed, active_minutes, questions_answered, correct_count, last_updated_at)
  SELECT p_child_id, r.local_date, r.lessons_completed, r.active_minutes,
         r.questions_answered, r.correct_count, v_updated
  FROM jsonb_to_recordset(p_daily) AS r(local_date date, lessons_completed integer,
       active_minutes integer, questions_answered integer, correct_count integer)
  ON CONFLICT (child_id, local_date) DO UPDATE SET
    lessons_completed=EXCLUDED.lessons_completed, active_minutes=EXCLUDED.active_minutes,
    questions_answered=EXCLUDED.questions_answered, correct_count=EXCLUDED.correct_count,
    last_updated_at=EXCLUDED.last_updated_at;

  INSERT INTO public.child_objective_summary
    (child_id, objective_id, subject_code, mastery_status, attempts_count,
     recent_attempts_count, recent_correct_count, last_attempted_at, last_updated_at)
  SELECT p_child_id, r.objective_id, r.subject_code, r.mastery_status,
         r.attempts_count, r.recent_attempts_count, r.recent_correct_count,
         r.last_attempted_at, v_updated
  FROM jsonb_to_recordset(p_objectives) AS r(objective_id uuid, subject_code text,
       mastery_status text, attempts_count integer, recent_attempts_count integer,
       recent_correct_count integer, last_attempted_at timestamptz)
  ON CONFLICT (child_id, objective_id) DO UPDATE SET
    subject_code=EXCLUDED.subject_code, mastery_status=EXCLUDED.mastery_status,
    attempts_count=EXCLUDED.attempts_count, recent_attempts_count=EXCLUDED.recent_attempts_count,
    recent_correct_count=EXCLUDED.recent_correct_count, last_attempted_at=EXCLUDED.last_attempted_at,
    last_updated_at=EXCLUDED.last_updated_at;

  DELETE FROM public.child_daily_summary s
    WHERE s.child_id = p_child_id AND NOT EXISTS (
      SELECT 1 FROM jsonb_to_recordset(p_daily) AS r(local_date date) WHERE r.local_date = s.local_date
    );
  DELETE FROM public.child_objective_summary s
    WHERE s.child_id = p_child_id AND NOT EXISTS (
      SELECT 1 FROM jsonb_to_recordset(p_objectives) AS r(objective_id uuid) WHERE r.objective_id = s.objective_id
    );
  UPDATE public.child_reconciliation_jobs SET projections_revision = p_revision
    WHERE child_id = p_child_id AND revision = p_revision;
  RETURN QUERY SELECT jsonb_array_length(p_daily), jsonb_array_length(p_objectives), v_updated;
END;
$$;

CREATE FUNCTION public.claim_learning_reconciliation(p_limit integer DEFAULT 5)
RETURNS TABLE(out_child_id uuid, out_revision bigint, out_token uuid, out_rewards_revision bigint, out_projections_revision bigint)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 20 THEN
    RAISE EXCEPTION 'Invalid reconciliation batch size' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  WITH candidate AS (
    SELECT j.child_id FROM public.child_reconciliation_jobs j
    JOIN public.children c ON c.id = j.child_id
    WHERE (j.rewards_revision < j.revision OR j.projections_revision < j.revision)
      AND j.due_at <= clock_timestamp()
      AND (j.lease_until IS NULL OR j.lease_until <= clock_timestamp())
      AND public.has_current_parent_consent(c.parent_id)
    ORDER BY j.due_at, j.child_id
    LIMIT p_limit FOR UPDATE OF j SKIP LOCKED
  )
  UPDATE public.child_reconciliation_jobs j
  SET lease_token = gen_random_uuid(), lease_until = clock_timestamp() + interval '5 minutes'
  FROM candidate c WHERE c.child_id = j.child_id
  RETURNING j.child_id, j.revision, j.lease_token, j.rewards_revision, j.projections_revision;
END;
$$;

CREATE FUNCTION public.finish_learning_reconciliation(p_child_id uuid, p_token uuid, p_claimed_revision bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_job public.child_reconciliation_jobs%ROWTYPE; v_pending boolean;
BEGIN
  SELECT * INTO v_job FROM public.child_reconciliation_jobs WHERE child_id = p_child_id FOR UPDATE;
  IF NOT FOUND OR p_token IS NULL OR p_claimed_revision IS NULL OR v_job.lease_until IS NULL OR v_job.lease_token IS DISTINCT FROM p_token OR v_job.lease_until <= clock_timestamp() THEN
    RETURN false;
  END IF;
  v_pending := v_job.rewards_revision < v_job.revision OR v_job.projections_revision < v_job.revision;
  UPDATE public.child_reconciliation_jobs
  SET lease_token = NULL, lease_until = NULL,
      failure_count = CASE WHEN NOT v_pending OR v_job.revision <> p_claimed_revision THEN 0 ELSE least(failure_count + 1, 20) END,
      due_at = CASE WHEN NOT v_pending OR v_job.revision <> p_claimed_revision THEN clock_timestamp()
        ELSE clock_timestamp() + make_interval(secs => least(900, 15 * (2 ^ least(failure_count, 6))::integer)) END
  WHERE child_id = p_child_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_learning_revision(uuid), public.acknowledge_rewards_revision(uuid,bigint),
  public.apply_learning_projections(uuid,bigint,jsonb,jsonb), public.claim_learning_reconciliation(integer),
  public.finish_learning_reconciliation(uuid,uuid,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_learning_revision(uuid), public.acknowledge_rewards_revision(uuid,bigint),
  public.apply_learning_projections(uuid,bigint,jsonb,jsonb), public.claim_learning_reconciliation(integer),
  public.finish_learning_reconciliation(uuid,uuid,bigint) TO service_role;

-- Projection tables are derived server-owned data. Parents may read their own
-- canonical summaries; erasure still cascades through deletion of the learner.
REVOKE INSERT, UPDATE, DELETE ON public.child_daily_summary, public.child_objective_summary FROM PUBLIC, anon, authenticated;
