-- 11K.1: persisted consent history and service-only lifecycle.
-- Additive migration; preserve all historical records including legacy duplicates.
ALTER TABLE public.consents
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS superseded_at timestamptz;

-- Keep the latest active record per parent/version without calling historical
-- duplicates "revoked" or deleting them. A renewal creates a fresh record.
WITH ranked AS (
  SELECT id, row_number() OVER (
    PARTITION BY parent_id, consent_version
    ORDER BY agreed_at DESC, created_at DESC, id DESC
  ) AS rn
  FROM public.consents
  WHERE revoked_at IS NULL AND superseded_at IS NULL
)
UPDATE public.consents c SET superseded_at = statement_timestamp()
FROM ranked r WHERE c.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS consents_one_active_version
  ON public.consents(parent_id, consent_version)
  WHERE revoked_at IS NULL AND superseded_at IS NULL;

-- Keep in sync with CURRENT_CONSENT_VERSION in identity/consent.ts.
-- Changing legal copy/version is a separately approved rollout.
CREATE FUNCTION public.current_consent_version()
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT 'placeholder-0.1'::text;
$$;

CREATE FUNCTION public.has_current_parent_consent(p_parent_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.consents c
    WHERE c.parent_id = p_parent_id
      AND c.consent_version = public.current_consent_version()
      AND c.revoked_at IS NULL AND c.superseded_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION public.current_consent_version() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_consent_version() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.has_current_parent_consent(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_current_parent_consent(uuid) TO authenticated, service_role;

-- Lifecycle is server-service-only: the API performs verified parent password
-- reauthentication and exact-origin checks before calling these RPCs. A parent
-- JWT may read own records, but cannot forge consent via direct PostgREST.
DROP POLICY IF EXISTS consents_insert_policy ON public.consents;
REVOKE INSERT, UPDATE, DELETE ON public.consents FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.record_parent_consent(p_parent_id uuid)
RETURNS TABLE(out_consent_id uuid, out_version text, out_already_recorded boolean)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_record public.consents%ROWTYPE;
BEGIN
  -- Serializes record/revoke operations across tabs and processes.
  PERFORM 1 FROM public.parents p WHERE p.id = p_parent_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parent unavailable' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_record FROM public.consents c
  WHERE c.parent_id = p_parent_id
    AND c.consent_version = public.current_consent_version()
    AND c.revoked_at IS NULL AND c.superseded_at IS NULL;
  IF FOUND THEN
    RETURN QUERY SELECT v_record.id, v_record.consent_version, true;
    RETURN;
  END IF;
  INSERT INTO public.consents(parent_id, consent_version)
  VALUES (p_parent_id, public.current_consent_version())
  RETURNING * INTO v_record;
  RETURN QUERY SELECT v_record.id, v_record.consent_version, false;
END;
$$;

CREATE FUNCTION public.revoke_parent_consent(p_parent_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_count integer;
BEGIN
  PERFORM 1 FROM public.parents p WHERE p.id = p_parent_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parent unavailable' USING ERRCODE = '22023'; END IF;
  -- All still-active versions are withdrawn, preserving historic records.
  UPDATE public.consents c SET revoked_at = clock_timestamp()
  WHERE c.parent_id = p_parent_id AND c.revoked_at IS NULL AND c.superseded_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.record_parent_consent(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_parent_consent(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_parent_consent(uuid), public.revoke_parent_consent(uuid) TO service_role;

-- Parent management reads and deletion remain possible after withdrawal;
-- creation/update of learner profiles requires active current consent.
DROP POLICY IF EXISTS children_insert_policy ON public.children;
CREATE POLICY children_insert_policy ON public.children FOR INSERT TO authenticated
  WITH CHECK ((parent_id = auth.uid() OR public.is_admin())
              AND public.has_current_parent_consent(parent_id));
DROP POLICY IF EXISTS children_update_policy ON public.children;
CREATE POLICY children_update_policy ON public.children FOR UPDATE TO authenticated
  USING (parent_id = auth.uid() OR public.is_admin())
  WITH CHECK ((parent_id = auth.uid() OR public.is_admin())
              AND public.has_current_parent_consent(parent_id));

-- DB transaction boundary for fresh learning activity, even for service-role
-- operations. Lock the parent row shared with the lifecycle RPC so a committed
-- revocation cannot race with a new learning mutation. No DELETE guard:
-- withdrawal must never block erasure or retention cleanup.
CREATE FUNCTION public.require_current_consent_for_learning()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_parent uuid;
BEGIN
  IF TG_TABLE_NAME = 'children' THEN
    v_parent := NEW.parent_id;
  ELSIF TG_TABLE_NAME = 'tutor_messages' THEN
    SELECT c.parent_id INTO v_parent
    FROM public.tutor_sessions s JOIN public.children c ON c.id = s.child_id
    WHERE s.id = NEW.session_id;
  ELSE
    SELECT c.parent_id INTO v_parent FROM public.children c WHERE c.id = NEW.child_id;
  END IF;
  IF v_parent IS NULL THEN RAISE EXCEPTION 'Current parental consent required' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.parents p WHERE p.id = v_parent FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Current parental consent required' USING ERRCODE = '42501'; END IF;
  -- Separate query after locking the parent obtains a fresh READ COMMITTED
  -- snapshot; it must see any withdrawal that committed while we waited.
  IF NOT EXISTS (SELECT 1 FROM public.consents c
      WHERE c.parent_id = v_parent
        AND c.consent_version = public.current_consent_version()
        AND c.revoked_at IS NULL AND c.superseded_at IS NULL) THEN
    RAISE EXCEPTION 'Current parental consent required' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.require_current_consent_for_learning() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER children_current_consent_guard BEFORE INSERT OR UPDATE ON public.children
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER subject_levels_current_consent_guard BEFORE INSERT OR UPDATE ON public.child_subject_levels
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER lesson_runs_current_consent_guard
  BEFORE INSERT OR UPDATE OF child_id, lesson_id, current_step, status, assignment_score, assignment_total
  ON public.lesson_runs FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER attempts_current_consent_guard BEFORE INSERT ON public.attempts
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER learning_events_current_consent_guard BEFORE INSERT ON public.learning_events
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER tutor_sessions_current_consent_guard BEFORE INSERT ON public.tutor_sessions
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER tutor_messages_current_consent_guard BEFORE INSERT ON public.tutor_messages
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER tutor_flags_current_consent_guard BEFORE INSERT ON public.tutor_flags
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();

-- Do not recompute new derived learner data after withdrawal. Existing ledger,
-- summaries, and retained history are readable by the owner; deletion and
-- tutor message content purges remain available.
CREATE TRIGGER proposals_current_consent_guard BEFORE INSERT OR UPDATE ON public.working_level_proposals
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER rewards_current_consent_guard BEFORE INSERT OR UPDATE OF child_id, event_key, event_type, points, stars ON public.points_ledger
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER badges_current_consent_guard BEFORE INSERT OR UPDATE ON public.badges
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER mastery_current_consent_guard BEFORE INSERT OR UPDATE ON public.objective_mastery
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER daily_summary_current_consent_guard BEFORE INSERT OR UPDATE ON public.child_daily_summary
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
CREATE TRIGGER objective_summary_current_consent_guard BEFORE INSERT OR UPDATE ON public.child_objective_summary
  FOR EACH ROW EXECUTE FUNCTION public.require_current_consent_for_learning();
