-- Kidzilla Milestone 11E.4: Restrict direct client writes to learning_events,
-- points_ledger, badges, and objective_mastery.
-- Owner-scoped SELECT RLS policies remain intact.
-- working_level_proposals, child_daily_summary, and child_objective_summary policies remain intact.

DROP POLICY IF EXISTS events_insert_policy ON public.learning_events;
DROP POLICY IF EXISTS assessment_events_server_only ON public.learning_events;
REVOKE INSERT, UPDATE, DELETE ON public.learning_events FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS points_ledger_insert_policy ON public.points_ledger;
REVOKE INSERT, UPDATE, DELETE ON public.points_ledger FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS badges_insert_policy ON public.badges;
REVOKE INSERT, UPDATE, DELETE ON public.badges FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS objective_mastery_insert_policy ON public.objective_mastery;
DROP POLICY IF EXISTS objective_mastery_update_policy ON public.objective_mastery;
DROP POLICY IF EXISTS objective_mastery_delete_policy ON public.objective_mastery;
REVOKE INSERT, UPDATE, DELETE ON public.objective_mastery FROM PUBLIC, anon, authenticated;
