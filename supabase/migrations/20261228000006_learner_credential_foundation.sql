-- 13C: Restricted learner credential foundation. NOT wired into the current
-- child-mode cookie yet; deliberately does not change parent RLS policies.
-- Service-only, opaque random token hash, fixed expiry, consent binding and
-- durable markers for future per-Auth-session RLS lockdown.
CREATE TABLE public.parent_auth_session_locks (
  auth_session_id uuid PRIMARY KEY,
  parent_id uuid NOT NULL REFERENCES public.parents(id) ON DELETE CASCADE,
  locked_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.learner_credentials (
  token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
  parent_auth_session_id uuid NOT NULL REFERENCES public.parent_auth_session_locks(auth_session_id) ON DELETE CASCADE,
  parent_id uuid NOT NULL REFERENCES public.parents(id) ON DELETE CASCADE,
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  consent_id uuid NOT NULL REFERENCES public.consents(id) ON DELETE CASCADE,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '2 hours'),
  CHECK(revoked_at IS NULL OR revoked_at>=issued_at)
);
CREATE UNIQUE INDEX one_unrevoked_learner_per_parent_session ON public.learner_credentials(parent_auth_session_id) WHERE revoked_at IS NULL;
ALTER TABLE public.parent_auth_session_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learner_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.parent_auth_session_locks,public.learner_credentials FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.parent_auth_session_locks,public.learner_credentials TO service_role;

-- The issuer must come from a verified server-side Auth session. Check that
-- Auth itself knows the provided session belongs to that parent. Never accept
-- a caller's choice of parent, auth session, child or arbitrary token hash.
-- The caller generates the 256-bit raw token outside SQL; only its hash enters DB.
CREATE FUNCTION public.issue_learner_credential(p_parent_id uuid,p_child_id uuid,p_auth_session_id uuid,p_token_hash text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_now timestamptz; v_consent uuid; v_exp timestamptz;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid learner credential' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM public.parents WHERE id=p_parent_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_current_parent_consent(p_parent_id) THEN
    RAISE EXCEPTION 'Learner credential unavailable' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=p_auth_session_id AND s.user_id=p_parent_id)
    OR NOT EXISTS(SELECT 1 FROM public.children c WHERE c.id=p_child_id AND c.parent_id=p_parent_id) THEN
    RAISE EXCEPTION 'Learner credential unavailable' USING ERRCODE='42501';
  END IF;
  SELECT c.id INTO v_consent FROM public.consents c WHERE c.parent_id=p_parent_id
    AND c.consent_version=public.current_consent_version() AND c.revoked_at IS NULL AND c.superseded_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Learner credential unavailable' USING ERRCODE='42501'; END IF;
  v_now:=clock_timestamp();v_exp:=v_now+interval '2 hours';
  INSERT INTO public.parent_auth_session_locks(auth_session_id,parent_id) VALUES(p_auth_session_id,p_parent_id)
    ON CONFLICT(auth_session_id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM public.parent_auth_session_locks WHERE auth_session_id=p_auth_session_id AND parent_id=p_parent_id) THEN
    RAISE EXCEPTION 'Learner credential unavailable' USING ERRCODE='42501';
  END IF;
  -- Replacement is atomic and does not unlock the old parent Auth token.
  UPDATE public.learner_credentials SET revoked_at=v_now WHERE parent_auth_session_id=p_auth_session_id AND revoked_at IS NULL;
  INSERT INTO public.learner_credentials(token_hash,parent_auth_session_id,parent_id,child_id,consent_id,issued_at,expires_at)
    VALUES(p_token_hash,p_auth_session_id,p_parent_id,p_child_id,v_consent,v_now,v_exp);
  RETURN v_exp;
END;
$$;
REVOKE ALL ON FUNCTION public.issue_learner_credential(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.issue_learner_credential(uuid,uuid,uuid,text) TO service_role;

CREATE FUNCTION public.resolve_learner_credential(p_token_hash text)
RETURNS TABLE(out_parent_id uuid,out_child_id uuid,out_expires_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT l.parent_id,l.child_id,l.expires_at
    FROM public.learner_credentials l
    JOIN public.children c ON c.id=l.child_id AND c.parent_id=l.parent_id
    JOIN public.consents co ON co.id=l.consent_id AND co.parent_id=l.parent_id
    WHERE l.token_hash=p_token_hash AND l.revoked_at IS NULL AND l.expires_at>statement_timestamp()
      AND co.revoked_at IS NULL AND co.superseded_at IS NULL AND co.consent_version=public.current_consent_version()
      AND public.consent_runtime_is_approved();
$$;
REVOKE ALL ON FUNCTION public.resolve_learner_credential(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_learner_credential(text) TO service_role;

CREATE FUNCTION public.revoke_learner_credential(p_token_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.learner_credentials SET revoked_at=coalesce(revoked_at,clock_timestamp()) WHERE token_hash=p_token_hash;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_learner_credential(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_learner_credential(text) TO service_role;

-- A future restrictive RLS policy can call this against the signed Supabase
-- session_id claim. Learner expiry, replacement, withdrawal and child erasure
-- must not release the old parent JWT lock. No policy uses it yet;
-- parent-session rotation must be implemented before that activation.
CREATE FUNCTION public.parent_auth_session_is_locked() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS(SELECT 1 FROM public.parent_auth_session_locks l
    WHERE l.parent_id=auth.uid() AND l.auth_session_id::text=auth.jwt()->>'session_id');
$$;
REVOKE ALL ON FUNCTION public.parent_auth_session_is_locked() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.parent_auth_session_is_locked() TO authenticated,service_role;

CREATE FUNCTION public.purge_expired_learner_credentials() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  DELETE FROM public.learner_credentials WHERE expires_at<=clock_timestamp() OR revoked_at IS NOT NULL;
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.purge_expired_learner_credentials() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_learner_credentials() TO service_role;
