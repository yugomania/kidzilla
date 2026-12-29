-- 14B: service-only, append-only answer revisions. Approval is independent
-- of curriculum publication and is never imported automatically.
CREATE TABLE public.reviewed_tutor_answers (
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE RESTRICT,
  lesson_version integer NOT NULL CHECK (lesson_version>0),
  mode text NOT NULL CHECK (mode IN ('explain_simply','example')),
  revision integer NOT NULL CHECK (revision>0),
  source_fingerprint text NOT NULL CHECK (source_fingerprint ~ '^[a-f0-9]{32}$'),
  reply text NOT NULL CHECK (char_length(reply) BETWEEN 1 AND 600),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','revoked')),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  revoked_by uuid,
  revoked_at timestamptz,
  revocation_note text,
  PRIMARY KEY (lesson_id,mode,revision),
  CHECK ((status='draft' AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL AND revoked_by IS NULL AND revoked_at IS NULL AND revocation_note IS NULL)
      OR (status='approved' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND char_length(review_note) BETWEEN 8 AND 500 AND revoked_by IS NULL AND revoked_at IS NULL AND revocation_note IS NULL)
      OR (status='revoked' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND char_length(review_note) BETWEEN 8 AND 500 AND revoked_by IS NOT NULL AND revoked_at IS NOT NULL AND char_length(revocation_note) BETWEEN 8 AND 500))
);
ALTER TABLE public.reviewed_tutor_answers ENABLE ROW LEVEL SECURITY;
CREATE POLICY learner_parent_session_lock ON public.reviewed_tutor_answers AS RESTRICTIVE FOR ALL TO authenticated
 USING ((SELECT public.parent_session_data_access_allowed())) WITH CHECK ((SELECT public.parent_session_data_access_allowed()));
REVOKE ALL ON public.reviewed_tutor_answers FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.reviewed_tutor_answers TO service_role;

CREATE FUNCTION public.mutate_reviewed_tutor_answer(
 p_admin_id uuid,p_lesson_id uuid,p_lesson_version integer,p_mode text,
 p_expected_revision integer,p_source_fingerprint text,p_action text,
 p_reply text DEFAULT NULL,p_note text DEFAULT NULL
) RETURNS public.reviewed_tutor_answers
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l public.lessons; a public.reviewed_tutor_answers;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.parents WHERE id=p_admin_id AND role='admin') THEN
   RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';
 END IF;
 -- A single lesson lock serializes saves, approvals, revocations and retirement.
 SELECT * INTO l FROM public.lessons WHERE id=p_lesson_id FOR UPDATE;
 IF NOT FOUND OR l.publication_state<>'published' OR l.is_sample IS DISTINCT FROM false
    OR l.publication_version IS DISTINCT FROM p_lesson_version OR p_mode NOT IN ('explain_simply','example')
    OR p_source_fingerprint IS NULL OR p_source_fingerprint !~ '^[a-f0-9]{32}$' THEN
   RAISE EXCEPTION 'Published lesson version required' USING ERRCODE='42501';
 END IF;
 SELECT * INTO a FROM public.reviewed_tutor_answers WHERE lesson_id=p_lesson_id AND mode=p_mode ORDER BY revision DESC LIMIT 1;
 IF coalesce(a.revision,0) IS DISTINCT FROM p_expected_revision THEN
   RAISE EXCEPTION 'Answer revision changed' USING ERRCODE='40001';
 END IF;
 IF p_action='save' THEN
   IF a.status='approved' OR p_reply IS NULL OR char_length(p_reply) NOT BETWEEN 1 AND 600 THEN
     RAISE EXCEPTION 'Revoke approved answer before saving new draft' USING ERRCODE='42501';
   END IF;
   INSERT INTO public.reviewed_tutor_answers(lesson_id,lesson_version,mode,revision,source_fingerprint,reply,created_by)
     VALUES(p_lesson_id,p_lesson_version,p_mode,p_expected_revision+1,p_source_fingerprint,p_reply,p_admin_id) RETURNING * INTO a;
 ELSIF p_action IN ('approve','revoke') THEN
   IF a.revision IS NULL OR a.source_fingerprint IS DISTINCT FROM p_source_fingerprint OR a.lesson_version IS DISTINCT FROM p_lesson_version
      OR p_note IS NULL OR char_length(trim(p_note)) NOT BETWEEN 8 AND 500 OR p_reply IS NOT NULL THEN
     RAISE EXCEPTION 'Exact reviewed source and reason required' USING ERRCODE='42501';
   END IF;
   IF p_action='approve' AND a.status='draft' THEN
     UPDATE public.reviewed_tutor_answers SET status='approved',reviewed_by=p_admin_id,reviewed_at=now(),review_note=trim(p_note)
     WHERE lesson_id=p_lesson_id AND mode=p_mode AND revision=p_expected_revision RETURNING * INTO a;
   ELSIF p_action='revoke' AND a.status='approved' THEN
     UPDATE public.reviewed_tutor_answers SET status='revoked',revoked_by=p_admin_id,revoked_at=now(),revocation_note=trim(p_note)
     WHERE lesson_id=p_lesson_id AND mode=p_mode AND revision=p_expected_revision RETURNING * INTO a;
   ELSE RAISE EXCEPTION 'Invalid answer transition' USING ERRCODE='42501';
   END IF;
 ELSE RAISE EXCEPTION 'Invalid answer action' USING ERRCODE='22023';
 END IF;
 RETURN a;
END;
$$;
REVOKE ALL ON FUNCTION public.mutate_reviewed_tutor_answer(uuid,uuid,integer,text,integer,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mutate_reviewed_tutor_answer(uuid,uuid,integer,text,integer,text,text,text,text) TO service_role;
