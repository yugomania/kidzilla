-- 13A: Fail closed for actual child enrollment while consent copy is a placeholder.
-- Only the disposable local seed enables placeholder consent. Real approval
-- requires a separately reviewed non-placeholder version and policy update.
ALTER TABLE public.curriculum_runtime_policy
  ADD COLUMN allow_placeholder_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN approved_consent_version text CHECK(approved_consent_version IS NULL OR
    (length(approved_consent_version) BETWEEN 1 AND 100 AND approved_consent_version NOT ILIKE 'placeholder%'));

CREATE FUNCTION public.consent_runtime_is_approved() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT
    CASE WHEN public.current_consent_version() ILIKE 'placeholder%' THEN allow_placeholder_consent
    ELSE approved_consent_version=public.current_consent_version() END
    FROM public.curriculum_runtime_policy WHERE singleton),false);
$$;
REVOKE ALL ON FUNCTION public.consent_runtime_is_approved() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.consent_runtime_is_approved() TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.has_current_parent_consent(p_parent_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.consent_runtime_is_approved() AND EXISTS (
    SELECT 1 FROM public.consents c WHERE c.parent_id=p_parent_id
      AND c.consent_version=public.current_consent_version()
      AND c.revoked_at IS NULL AND c.superseded_at IS NULL
  );
$$;

-- Even a service-role direct insert must not create consent while enrollment
-- is closed. Existing consent history and withdrawal/deletion are unaffected.
CREATE FUNCTION public.guard_consent_rollout_insert() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.curriculum_runtime_policy WHERE singleton FOR SHARE;
  IF NOT public.consent_runtime_is_approved() THEN
    RAISE EXCEPTION 'Enrollment not approved' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_consent_rollout_insert() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER consent_rollout_insert_guard BEFORE INSERT ON public.consents
  FOR EACH ROW EXECUTE FUNCTION public.guard_consent_rollout_insert();

CREATE OR REPLACE FUNCTION public.record_parent_consent(p_parent_id uuid)
RETURNS TABLE(out_consent_id uuid, out_version text, out_already_recorded boolean)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_record public.consents%ROWTYPE;
BEGIN
  -- Serializes record/revoke operations across tabs and processes.
  PERFORM 1 FROM public.parents p WHERE p.id = p_parent_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parent unavailable' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.curriculum_runtime_policy WHERE singleton FOR SHARE;
  IF NOT public.consent_runtime_is_approved() THEN RAISE EXCEPTION 'Enrollment not approved' USING ERRCODE = '42501'; END IF;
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

CREATE OR REPLACE FUNCTION public.require_current_consent_for_learning()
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
  PERFORM 1 FROM public.curriculum_runtime_policy WHERE singleton FOR SHARE;
  IF NOT public.has_current_parent_consent(v_parent) THEN
    RAISE EXCEPTION 'Current parental consent required' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
