-- 13E: Exit identity remains available to a valid unrevoked opaque credential
-- even after consent withdrawal or rollout pause. The endpoint must verify a
-- fresh parent password before consuming the credential and returning Auth
-- cookies. Expired or erased credentials cannot be used.
CREATE FUNCTION public.resolve_learner_exit_identity(p_token_hash text)
RETURNS TABLE(out_parent_id uuid,out_expires_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT l.parent_id,l.expires_at FROM public.learner_credentials l
    JOIN public.children c ON c.id=l.child_id AND c.parent_id=l.parent_id
    WHERE l.token_hash=p_token_hash AND l.revoked_at IS NULL AND l.expires_at>statement_timestamp();
$$;
REVOKE ALL ON FUNCTION public.resolve_learner_exit_identity(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_learner_exit_identity(text) TO service_role;

CREATE FUNCTION public.consume_learner_exit(p_token_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.learner_credentials SET revoked_at=clock_timestamp()
    WHERE token_hash=p_token_hash AND revoked_at IS NULL AND expires_at>statement_timestamp();
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_learner_exit(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_learner_exit(text) TO service_role;

-- Narrow flag read prevents either runtime (legacy or restricted) from
-- operating when application and database mode disagree.
CREATE FUNCTION public.learner_session_lock_mode_enabled() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT enforce_learner_session_locks FROM public.curriculum_runtime_policy WHERE singleton),true);
$$;
REVOKE ALL ON FUNCTION public.learner_session_lock_mode_enabled() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.learner_session_lock_mode_enabled() TO authenticated,service_role;
