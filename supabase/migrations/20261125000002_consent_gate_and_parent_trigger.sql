-- KidHubby Milestone 2, Part B: Consent Gate RLS & Auth User -> Parents Trigger
-- 1. Enforce verifiable parental consent at the Postgres RLS layer before any child row can be created.
-- 2. Automatically create a public.parents row whenever a parent signs up in auth.users.

-- ============================================================================
-- 1. Auto-create public.parents row on Supabase Auth sign-up
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.parents (id, email, role)
    VALUES (NEW.id, COALESCE(NEW.email, ''), 'parent')
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- 2. Enforce Consent Before Child Creation at DB Policy Level
-- A parent cannot INSERT into public.children until at least one consent row
-- exists for that parent_id (auth.uid()).
-- ============================================================================

DROP POLICY IF EXISTS children_insert_policy ON public.children;
CREATE POLICY children_insert_policy ON public.children
    FOR INSERT
    WITH CHECK (
        (
            parent_id = auth.uid()
            AND EXISTS (
                SELECT 1 FROM public.consents c
                WHERE c.parent_id = auth.uid()
            )
        )
        OR public.is_admin()
    );
