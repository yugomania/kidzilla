DROP POLICY IF EXISTS questions_read_policy ON public.questions;
CREATE POLICY questions_read_policy ON public.questions FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS attempts_insert_policy ON public.attempts;
REVOKE INSERT ON public.attempts FROM anon, authenticated;
CREATE POLICY assessment_events_server_only ON public.learning_events AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (event_type NOT IN ('practice_attempt', 'assignment_completed'));
