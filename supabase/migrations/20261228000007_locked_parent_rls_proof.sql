-- 13D: Direct PostgREST parent JWT lockdown proof, disabled by default.
-- A separate reviewed route/session transition must precede activation.
ALTER TABLE public.curriculum_runtime_policy
  ADD COLUMN enforce_learner_session_locks boolean NOT NULL DEFAULT false;

-- A signed Auth session claim is required in strict mode. This exposes only
-- an authorization boolean, never another parent's lock or session details.
CREATE FUNCTION public.parent_session_data_access_allowed() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT CASE
    WHEN NOT enforce_learner_session_locks THEN true
    ELSE auth.uid() IS NOT NULL
      AND coalesce(auth.jwt()->>'session_id','') ~ '^[a-fA-F0-9-]{36}$'
      AND NOT public.parent_auth_session_is_locked()
    END FROM public.curriculum_runtime_policy WHERE singleton),false);
$$;
REVOKE ALL ON FUNCTION public.parent_session_data_access_allowed() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.parent_session_data_access_allowed() TO authenticated,service_role;

-- Restrictive policies are ANDed with all existing permissive policies for an
-- authenticated role. Include every current public RLS table; service_role
-- still bypasses RLS, so the future credential resolver must strictly scope
-- each server query. New tables require the same policy in their migration.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT c.relname FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relrowsecurity
  LOOP
    EXECUTE format('CREATE POLICY learner_parent_session_lock ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.parent_session_data_access_allowed())) WITH CHECK ((SELECT public.parent_session_data_access_allowed()))',t.relname);
  END LOOP;
END;
$$;

-- Publicly executable historical/admin predicates are SECURITY DEFINER:
-- explicitly include the lock check and fixed search path rather than assuming
-- an underlying restrictive policy applies inside the definer.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.parent_session_data_access_allowed() AND EXISTS(
    SELECT 1 FROM public.parents WHERE id=auth.uid() AND role='admin'
  );
$$;
CREATE OR REPLACE FUNCTION public.can_read_historical_lesson(p_lesson_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.parent_session_data_access_allowed() AND EXISTS(
    SELECT 1 FROM public.lesson_runs r JOIN public.children c ON c.id=r.child_id
    WHERE r.lesson_id=p_lesson_id AND c.parent_id=auth.uid()
  );
$$;
