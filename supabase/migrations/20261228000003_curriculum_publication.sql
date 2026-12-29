-- 11K.3: safe draft/review/publication lifecycle. Historical live rows are
-- retained as legacy; only disposable seed explicitly enables legacy access.
CREATE TABLE public.curriculum_runtime_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  allow_legacy_preview boolean NOT NULL DEFAULT false
);
INSERT INTO public.curriculum_runtime_policy(singleton) VALUES(true);
ALTER TABLE public.curriculum_runtime_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.curriculum_runtime_policy FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.curriculum_runtime_policy TO service_role;
CREATE FUNCTION public.learner_legacy_curriculum_enabled() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((SELECT allow_legacy_preview FROM public.curriculum_runtime_policy WHERE singleton),false);
$$;
REVOKE ALL ON FUNCTION public.learner_legacy_curriculum_enabled() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.learner_legacy_curriculum_enabled() TO anon, authenticated, service_role;

ALTER TABLE public.lessons ADD COLUMN publication_state text NOT NULL DEFAULT 'legacy'
  CHECK (publication_state IN ('legacy','draft','published','retired')),
  ADD COLUMN publication_content_key text, ADD COLUMN publication_version integer;
ALTER TABLE public.lessons ALTER COLUMN publication_state SET DEFAULT 'draft';
CREATE TABLE public.curriculum_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_key text NOT NULL CHECK (content_key ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  version integer NOT NULL CHECK (version > 0),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE RESTRICT,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','reviewed','published','retired')),
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  reviewed_by uuid, reviewed_at timestamptz, reviewed_revision integer, review_note text,
  published_lesson_id uuid UNIQUE REFERENCES public.lessons(id) ON DELETE RESTRICT,
  published_by uuid, published_at timestamptz,
  retired_by uuid, retired_at timestamptz, retirement_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(content_key,version)
);
ALTER TABLE public.curriculum_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.curriculum_drafts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.curriculum_drafts TO service_role;
ALTER TABLE public.lessons ADD COLUMN source_draft_id uuid UNIQUE REFERENCES public.curriculum_drafts(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX one_published_curriculum_version ON public.lessons(publication_content_key) WHERE publication_state='published';
CREATE UNIQUE INDEX one_published_topic_order ON public.lessons(topic_id, order_index) WHERE publication_state='published';

-- Browsers cannot access drafts or unreviewed legacy rows in a hosted DB.
-- A parent with a historical run may read retired/legacy metadata for reports;
-- learner RPCs still explicitly restrict new access to published states.
CREATE FUNCTION public.can_read_historical_lesson(p_lesson_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS(SELECT 1 FROM public.lesson_runs r JOIN public.children c ON c.id=r.child_id
    WHERE r.lesson_id=p_lesson_id AND c.parent_id=auth.uid());
$$;
REVOKE ALL ON FUNCTION public.can_read_historical_lesson(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_historical_lesson(uuid) TO anon, authenticated, service_role;
DROP POLICY IF EXISTS lessons_read_policy ON public.lessons;
CREATE POLICY lessons_read_policy ON public.lessons FOR SELECT TO anon, authenticated
  USING (publication_state='published'
    OR (publication_state='legacy' AND public.learner_legacy_curriculum_enabled())
    OR (publication_state IN ('legacy','retired') AND public.can_read_historical_lesson(id)));
DROP POLICY IF EXISTS objectives_read_policy ON public.objectives;
CREATE POLICY objectives_read_policy ON public.objectives FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.lessons l WHERE l.id=objectives.lesson_id));
DROP POLICY IF EXISTS resources_read_policy ON public.lesson_resources;
CREATE POLICY resources_read_policy ON public.lesson_resources FOR SELECT TO anon, authenticated
  USING (status='approved' AND EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=lesson_resources.lesson_id
    AND (l.publication_state='published' OR (l.publication_state='legacy' AND public.learner_legacy_curriculum_enabled()))));

CREATE FUNCTION public.guard_lesson_publication() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.publication_state IN ('published','retired') THEN RAISE EXCEPTION 'Published curriculum is immutable' USING ERRCODE='42501'; END IF;
    IF OLD.publication_state='legacy' AND NOT public.learner_legacy_curriculum_enabled()
       AND EXISTS(SELECT 1 FROM public.lesson_runs WHERE lesson_id=OLD.id) THEN
      RAISE EXCEPTION 'Historical lesson cannot be deleted' USING ERRCODE='42501';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.publication_state='draft' OR (NEW.publication_state='legacy' AND public.learner_legacy_curriculum_enabled()) THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'Use the reviewed publication workflow' USING ERRCODE='42501';
  END IF;
  IF OLD.publication_state='published' THEN
    IF current_user='service_role' AND NEW.publication_state='retired'
      AND (to_jsonb(NEW)-'publication_state'-'updated_at')=(to_jsonb(OLD)-'publication_state'-'updated_at')
      AND NOT EXISTS (SELECT 1 FROM public.lesson_runs WHERE lesson_id=OLD.id AND status='active') THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'Published curriculum is immutable' USING ERRCODE='42501';
  ELSIF OLD.publication_state='retired' THEN
    RAISE EXCEPTION 'Retired curriculum is immutable' USING ERRCODE='42501';
  END IF;
  IF NEW.publication_state='published' THEN
    IF current_user='service_role' AND OLD.publication_state='draft' AND EXISTS (
      SELECT 1 FROM public.curriculum_drafts d WHERE d.id=NEW.source_draft_id
        AND d.status='reviewed' AND d.reviewed_revision=d.revision AND d.topic_id=NEW.topic_id
        AND d.content_key=NEW.publication_content_key AND d.version=NEW.publication_version
    ) THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'Use the reviewed publication workflow' USING ERRCODE='42501';
  ELSIF NEW.publication_state='retired' OR
    (NEW.publication_state='legacy' AND OLD.publication_state<>'legacy' AND NOT public.learner_legacy_curriculum_enabled()) THEN
    RAISE EXCEPTION 'Invalid publication state change' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER lesson_publication_guard BEFORE INSERT OR UPDATE OR DELETE ON public.lessons
  FOR EACH ROW EXECUTE FUNCTION public.guard_lesson_publication();

-- Published question/objective/media identity cannot be edited or cascaded
-- away. A safety revalidation may mark an existing resource stale/rejected
-- without replacing the reviewed video ID.
CREATE FUNCTION public.guard_published_lesson_content() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_lesson uuid; v_old_lesson uuid; v_state text;
BEGIN
  IF TG_OP='DELETE' THEN v_lesson:=OLD.lesson_id; ELSE v_lesson:=NEW.lesson_id; END IF;
  SELECT publication_state INTO v_state FROM public.lessons WHERE id=v_lesson;
  IF TG_OP='UPDATE' THEN
    v_old_lesson:=OLD.lesson_id;
    IF v_old_lesson IS DISTINCT FROM v_lesson AND EXISTS(SELECT 1 FROM public.lessons WHERE id=v_old_lesson AND publication_state IN ('published','retired')) THEN
      RAISE EXCEPTION 'Published curriculum content is immutable' USING ERRCODE='42501';
    END IF;
  END IF;
  IF v_state IN ('published','retired') THEN
    IF TG_TABLE_NAME='video_candidates' AND TG_OP='UPDATE' THEN
      IF NEW.status IN ('stale','rejected') AND NEW.youtube_id=OLD.youtube_id AND NEW.lesson_id=OLD.lesson_id
        AND NEW.rank IS NOT DISTINCT FROM OLD.rank THEN RETURN NEW; END IF;
    END IF;
    IF TG_TABLE_NAME='lesson_resources' AND TG_OP='UPDATE' THEN
      IF NEW.status IN ('stale','rejected') AND (to_jsonb(NEW)-'status')=(to_jsonb(OLD)-'status') THEN RETURN NEW; END IF;
    END IF;
    RAISE EXCEPTION 'Published curriculum content is immutable' USING ERRCODE='42501';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_published_lesson_content() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER immutable_published_objectives BEFORE INSERT OR UPDATE OR DELETE ON public.objectives FOR EACH ROW EXECUTE FUNCTION public.guard_published_lesson_content();
CREATE TRIGGER immutable_published_questions BEFORE INSERT OR UPDATE OR DELETE ON public.questions FOR EACH ROW EXECUTE FUNCTION public.guard_published_lesson_content();
CREATE TRIGGER immutable_published_resources BEFORE INSERT OR UPDATE OR DELETE ON public.lesson_resources FOR EACH ROW EXECUTE FUNCTION public.guard_published_lesson_content();

CREATE TRIGGER immutable_published_video_candidates BEFORE INSERT OR UPDATE OR DELETE ON public.video_candidates FOR EACH ROW EXECUTE FUNCTION public.guard_published_lesson_content();
CREATE FUNCTION public.guard_published_prerequisites() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE ids uuid[];
BEGIN
  IF TG_OP='INSERT' THEN ids:=ARRAY[NEW.objective_id,NEW.prerequisite_objective_id];
  ELSIF TG_OP='DELETE' THEN ids:=ARRAY[OLD.objective_id,OLD.prerequisite_objective_id];
  ELSE ids:=ARRAY[OLD.objective_id,OLD.prerequisite_objective_id,NEW.objective_id,NEW.prerequisite_objective_id]; END IF;
  IF EXISTS(SELECT 1 FROM public.objectives o JOIN public.lessons l ON l.id=o.lesson_id
    WHERE o.id=ANY(ids) AND l.publication_state IN ('published','retired')) THEN
    RAISE EXCEPTION 'Published prerequisite graph is immutable' USING ERRCODE='42501'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_published_prerequisites() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER immutable_published_prerequisites BEFORE INSERT OR UPDATE OR DELETE ON public.objective_prerequisites FOR EACH ROW EXECUTE FUNCTION public.guard_published_prerequisites();

CREATE FUNCTION public.guard_published_hierarchy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.lessons l JOIN public.topics t ON t.id=l.topic_id
    JOIN public.strands st ON st.id=t.strand_id JOIN public.subjects s ON s.id=st.subject_id
    WHERE l.publication_state IN ('published','retired')
      AND CASE TG_TABLE_NAME WHEN 'topics' THEN t.id=OLD.id WHEN 'strands' THEN st.id=OLD.id
        WHEN 'subjects' THEN s.id=OLD.id WHEN 'levels' THEN s.level_id=OLD.id ELSE false END
  ) THEN RAISE EXCEPTION 'Published curriculum hierarchy is immutable' USING ERRCODE='42501'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_published_hierarchy() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER immutable_published_topic BEFORE UPDATE OR DELETE ON public.topics FOR EACH ROW EXECUTE FUNCTION public.guard_published_hierarchy();
CREATE TRIGGER immutable_published_strand BEFORE UPDATE OR DELETE ON public.strands FOR EACH ROW EXECUTE FUNCTION public.guard_published_hierarchy();
CREATE TRIGGER immutable_published_subject BEFORE UPDATE OR DELETE ON public.subjects FOR EACH ROW EXECUTE FUNCTION public.guard_published_hierarchy();
CREATE TRIGGER immutable_published_level BEFORE UPDATE OR DELETE ON public.levels FOR EACH ROW EXECUTE FUNCTION public.guard_published_hierarchy();

-- DB transaction boundary for learner access, including trusted server RPCs.
-- FOR SHARE serializes fresh activity with retirement's FOR UPDATE lock.
CREATE FUNCTION public.require_published_learning_lesson() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_state text;
BEGIN
  PERFORM 1 FROM public.lessons l WHERE l.id=NEW.lesson_id FOR SHARE;
  SELECT publication_state INTO v_state FROM public.lessons WHERE id=NEW.lesson_id;
  IF v_state IS DISTINCT FROM 'published'
    AND NOT (COALESCE(v_state='legacy',false) AND public.learner_legacy_curriculum_enabled()) THEN
    RAISE EXCEPTION 'Lesson is not published' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.require_published_learning_lesson() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lesson_runs_publication_guard BEFORE INSERT OR UPDATE OF current_step,status,lesson_id ON public.lesson_runs FOR EACH ROW EXECUTE FUNCTION public.require_published_learning_lesson();
CREATE TRIGGER attempts_publication_guard BEFORE INSERT ON public.attempts FOR EACH ROW EXECUTE FUNCTION public.require_published_learning_lesson();
CREATE TRIGGER events_publication_guard BEFORE INSERT ON public.learning_events FOR EACH ROW EXECUTE FUNCTION public.require_published_learning_lesson();
CREATE TRIGGER tutor_publication_guard BEFORE INSERT ON public.tutor_sessions FOR EACH ROW EXECUTE FUNCTION public.require_published_learning_lesson();

-- Full validation at both review and publication. Draft save accepts incomplete
-- material, but no learner-facing write occurs until this validation passes.
CREATE FUNCTION public.validate_curriculum_publication(p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE o jsonb; q jsonb; v jsonb; pair jsonb; obj_keys text[] := '{}';
  practice_keys text[] := '{}'; assignment_keys text[] := '{}';
  prompt_keys text[] := '{}'; order_keys text[] := '{}'; seen_options text[]; seen_right text[];
  key text; answer text; question_type text; stage boolean; n_practice integer:=0; n_assignment integer:=0; video_ids text[]:='{}';
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR length(btrim(COALESCE(p->>'title','')))<3
    OR length(p->>'title')>120 OR length(btrim(COALESCE(p->>'shortExplanation','')))<10
    OR length(p->>'shortExplanation')>2000 OR COALESCE(p->>'orderIndex','') !~ '^[1-9][0-9]{0,3}$' THEN
    RAISE EXCEPTION 'Invalid title, explanation or order' USING ERRCODE='22023';
  END IF;
  IF jsonb_typeof(p->'objectives') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'questions') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p->'videos') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Missing curriculum arrays' USING ERRCODE='22023'; END IF;
  IF jsonb_array_length(p->'objectives') NOT BETWEEN 1 AND 10 OR jsonb_array_length(p->'questions') NOT BETWEEN 10 AND 30
    OR jsonb_array_length(p->'videos')<>2 THEN RAISE EXCEPTION 'Incomplete curriculum coverage' USING ERRCODE='22023'; END IF;
  FOR o IN SELECT value FROM jsonb_array_elements(p->'objectives') LOOP
    key:=COALESCE(o->>'key','');
    IF key !~ '^[a-z0-9][a-z0-9-]{0,79}$' OR key=ANY(obj_keys) OR length(btrim(COALESCE(o->>'description','')))<3 OR length(o->>'description')>280 THEN
      RAISE EXCEPTION 'Invalid or duplicate objective' USING ERRCODE='22023'; END IF;
    obj_keys:=array_append(obj_keys,key);
  END LOOP;
  FOR q IN SELECT value FROM jsonb_array_elements(p->'questions') LOOP
    key:=COALESCE(q->>'objectiveKey',''); answer:=COALESCE(q->>'correctAnswer',''); question_type:=COALESCE(q->>'type','');
    IF NOT(key=ANY(obj_keys)) OR question_type NOT IN ('multiple_choice','true_false','number_entry','tap_to_match')
      OR jsonb_typeof(q->'isAssignment') IS DISTINCT FROM 'boolean' OR jsonb_typeof(q->'options') IS DISTINCT FROM 'array'
      OR COALESCE(q->>'orderIndex','') !~ '^[1-9][0-9]?$'
      OR length(btrim(COALESCE(q->>'prompt','')))<3 OR length(q->>'prompt')>500
      OR lower(btrim(q->>'prompt'))=ANY(prompt_keys)
      OR length(btrim(COALESCE(q->>'explanation','')))<3 OR length(q->>'explanation')>1000
      OR length(btrim(answer))=0 OR length(answer)>1000 THEN
      RAISE EXCEPTION 'Invalid question metadata' USING ERRCODE='22023'; END IF;
    prompt_keys:=array_append(prompt_keys,lower(btrim(q->>'prompt')));
    stage:=(q->>'isAssignment')::boolean;
    IF (stage::text||':'||(q->>'orderIndex'))=ANY(order_keys) THEN RAISE EXCEPTION 'Duplicate stage order' USING ERRCODE='22023'; END IF;
    order_keys:=array_append(order_keys,stage::text||':'||(q->>'orderIndex'));
    IF stage THEN n_assignment:=n_assignment+1; assignment_keys:=array_append(assignment_keys,key);
    ELSE n_practice:=n_practice+1; practice_keys:=array_append(practice_keys,key); END IF;
    IF question_type='number_entry' THEN
      IF jsonb_array_length(q->'options')<>0 OR answer !~ '^[0-9]{1,8}$' THEN RAISE EXCEPTION 'Invalid numeric answer' USING ERRCODE='22023'; END IF;
    ELSIF question_type='true_false' THEN
      IF q->'options' <> '["True","False"]'::jsonb OR answer NOT IN ('True','False') THEN RAISE EXCEPTION 'Invalid true/false answer' USING ERRCODE='22023'; END IF;
    ELSIF question_type='multiple_choice' THEN
      IF jsonb_array_length(q->'options') NOT BETWEEN 2 AND 4 THEN RAISE EXCEPTION 'Invalid answer choices' USING ERRCODE='22023'; END IF;
      seen_options:='{}';
      FOR v IN SELECT value FROM jsonb_array_elements(q->'options') LOOP
        IF jsonb_typeof(v) IS DISTINCT FROM 'string' OR length(btrim(v#>>'{}'))=0 OR length(v#>>'{}')>140
          OR lower(btrim(v#>>'{}'))=ANY(seen_options) THEN RAISE EXCEPTION 'Duplicate/invalid choice' USING ERRCODE='22023'; END IF;
        seen_options:=array_append(seen_options,lower(btrim(v#>>'{}')));
      END LOOP;
      IF NOT(lower(btrim(answer))=ANY(seen_options)) THEN RAISE EXCEPTION 'Missing choice answer' USING ERRCODE='22023'; END IF;
    ELSE
      IF jsonb_array_length(q->'options') NOT BETWEEN 2 AND 4 THEN RAISE EXCEPTION 'Invalid matching pairs' USING ERRCODE='22023'; END IF;
      seen_options:='{}';seen_right:='{}';
      FOR pair IN SELECT value FROM jsonb_array_elements(q->'options') LOOP
        IF length(btrim(COALESCE(pair->>'left','')))=0 OR length(btrim(COALESCE(pair->>'right','')))=0
          OR lower(btrim(pair->>'left'))=ANY(seen_options) OR lower(btrim(pair->>'right'))=ANY(seen_right)
          OR length(pair->>'left')>120 OR length(pair->>'right')>120 THEN RAISE EXCEPTION 'Invalid matching pair' USING ERRCODE='22023'; END IF;
        seen_options:=array_append(seen_options,lower(btrim(pair->>'left')));
        seen_right:=array_append(seen_right,lower(btrim(pair->>'right')));
      END LOOP;
      IF answer::jsonb<>q->'options' THEN RAISE EXCEPTION 'Mismatched answer pairs' USING ERRCODE='22023'; END IF;
    END IF;
  END LOOP;
  IF n_practice<5 OR n_assignment<5 OR NOT(obj_keys<@practice_keys) OR NOT(obj_keys<@assignment_keys) THEN
    RAISE EXCEPTION 'Every objective needs practice and assignment coverage' USING ERRCODE='22023'; END IF;
  FOR v IN SELECT value FROM jsonb_array_elements(p->'videos') LOOP
    key:=COALESCE(v->>'youtubeId','');
    IF key !~ '^[A-Za-z0-9_-]{11}$' OR key=ANY(video_ids) OR lower(key) LIKE '%placeholder%'
      OR COALESCE(v->>'durationSeconds','') !~ '^[1-9][0-9]{0,3}$'
      OR (v->>'durationSeconds')::integer NOT BETWEEN 60 AND 720
      OR key IN ('DR-cfDsHCGA','u9rhjFp3g3U','qftuW2s4Z6w','gIZjrcG9pW0','1F3AycEDksY','UJhy4nL2y7Y','HF3Ua8m4zY0','bXqH5p0w4dE','dpvWbN1x8y0','8jL1zD4w2oU')
      OR v->'madeForKids' IS DISTINCT FROM 'true'::jsonb OR v->'hasCaptions' IS DISTINCT FROM 'true'::jsonb
      OR v->'embeddable' IS DISTINCT FROM 'true'::jsonb OR v->'humanReviewed' IS DISTINCT FROM 'true'::jsonb
      OR COALESCE(v->>'channelId','') !~ '^UC[A-Za-z0-9_-]{22}$'
      OR length(btrim(COALESCE(v->>'channelTitle','')))<2 OR length(v->>'channelTitle')>120
      OR length(btrim(COALESCE(v->>'title','')))<2 OR length(v->>'title')>200
      OR length(btrim(COALESCE(v->>'reviewEvidence','')))<8 OR length(v->>'reviewEvidence')>500 THEN
      RAISE EXCEPTION 'Both distinct media items need review evidence' USING ERRCODE='22023'; END IF;
    video_ids:=array_append(video_ids,key);
  END LOOP;
END;
$$;

CREATE FUNCTION public.assert_publication_admin(p_admin_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.parents p WHERE p.id=p_admin_id AND p.role='admin') THEN
    RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
END;
$$;

CREATE FUNCTION public.save_curriculum_draft(p_admin_id uuid,p_draft_id uuid,p_content_key text,p_version integer,p_topic_id uuid,p_expected_revision integer,p_payload jsonb)
RETURNS public.curriculum_drafts LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE d public.curriculum_drafts;
BEGIN
  PERFORM public.assert_publication_admin(p_admin_id);
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::text)>100000
    OR p_content_key !~ '^[a-z0-9][a-z0-9-]{2,79}$' OR p_version<1 OR p_version>1000 THEN
    RAISE EXCEPTION 'Invalid draft payload' USING ERRCODE='22023'; END IF;
  IF p_draft_id IS NULL THEN
    IF p_expected_revision<>0 OR (p_version>1 AND NOT EXISTS(
      SELECT 1 FROM public.curriculum_drafts WHERE content_key=p_content_key AND version=p_version-1 AND status IN ('published','retired')
    )) THEN RAISE EXCEPTION 'Invalid initial version' USING ERRCODE='22023'; END IF;
    INSERT INTO public.curriculum_drafts(content_key,version,topic_id,payload,created_by,updated_by)
      VALUES(p_content_key,p_version,p_topic_id,p_payload,p_admin_id,p_admin_id) RETURNING * INTO d;
  ELSE
    UPDATE public.curriculum_drafts SET topic_id=p_topic_id,payload=p_payload,revision=revision+1,status='draft',
      reviewed_by=NULL,reviewed_at=NULL,reviewed_revision=NULL,review_note=NULL,updated_by=p_admin_id,updated_at=clock_timestamp()
    WHERE id=p_draft_id AND content_key=p_content_key AND version=p_version AND revision=p_expected_revision AND status IN ('draft','reviewed')
    RETURNING * INTO d;
    IF NOT FOUND THEN RAISE EXCEPTION 'Draft changed or no longer editable' USING ERRCODE='40001'; END IF;
  END IF;
  RETURN d;
END;
$$;

CREATE FUNCTION public.review_curriculum_draft(p_admin_id uuid,p_draft_id uuid,p_expected_revision integer,p_review_note text)
RETURNS public.curriculum_drafts LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE d public.curriculum_drafts;
BEGIN
  PERFORM public.assert_publication_admin(p_admin_id);
  SELECT * INTO d FROM public.curriculum_drafts WHERE id=p_draft_id FOR UPDATE;
  IF NOT FOUND OR d.revision<>p_expected_revision OR d.status NOT IN ('draft','reviewed') THEN
    RAISE EXCEPTION 'Draft changed or not reviewable' USING ERRCODE='40001'; END IF;
  IF length(btrim(COALESCE(p_review_note,'')))<8 OR length(p_review_note)>500 THEN
    RAISE EXCEPTION 'Review evidence required' USING ERRCODE='22023'; END IF;
  PERFORM public.validate_curriculum_publication(d.payload);
  UPDATE public.curriculum_drafts SET status='reviewed',reviewed_by=p_admin_id,reviewed_at=clock_timestamp(),
    reviewed_revision=d.revision,review_note=p_review_note,updated_by=p_admin_id,updated_at=clock_timestamp()
  WHERE id=d.id RETURNING * INTO d;
  RETURN d;
END;
$$;

CREATE FUNCTION public.publish_curriculum_draft(p_admin_id uuid,p_draft_id uuid,p_expected_revision integer)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE d public.curriculum_drafts; new_lesson uuid; new_obj uuid; new_candidate uuid; obj_map jsonb:='{}'; o jsonb; q jsonb; v jsonb; ord integer:=0;
BEGIN
  PERFORM public.assert_publication_admin(p_admin_id);
  SELECT * INTO d FROM public.curriculum_drafts WHERE id=p_draft_id FOR UPDATE;
  IF NOT FOUND OR d.revision<>p_expected_revision THEN RAISE EXCEPTION 'Draft changed' USING ERRCODE='40001'; END IF;
  IF d.status='published' AND d.published_lesson_id IS NOT NULL THEN RETURN d.published_lesson_id; END IF;
  IF d.status<>'reviewed' OR d.reviewed_revision IS DISTINCT FROM d.revision OR d.reviewed_by IS NULL THEN
    RAISE EXCEPTION 'Review the exact current revision first' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM public.lessons WHERE publication_content_key=d.content_key AND publication_state='published') THEN
    RAISE EXCEPTION 'Retire the prior published version before replacing it' USING ERRCODE='40001'; END IF;
  PERFORM public.validate_curriculum_publication(d.payload);
  INSERT INTO public.lessons(topic_id,title,short_explanation,order_index,is_sample,publication_state,publication_content_key,publication_version,source_draft_id)
  VALUES(d.topic_id,d.payload->>'title',d.payload->>'shortExplanation',(d.payload->>'orderIndex')::integer,false,'draft',d.content_key,d.version,d.id)
  RETURNING id INTO new_lesson;
  FOR o IN SELECT value FROM jsonb_array_elements(d.payload->'objectives') LOOP
    ord:=ord+1;
    INSERT INTO public.objectives(lesson_id,description,order_index) VALUES(new_lesson,o->>'description',ord) RETURNING id INTO new_obj;
    obj_map:=obj_map||jsonb_build_object(o->>'key',new_obj::text);
  END LOOP;
  FOR q IN SELECT value FROM jsonb_array_elements(d.payload->'questions') LOOP
    INSERT INTO public.questions(lesson_id,objective_id,type,prompt,options,correct_answer,explanation,is_assignment,is_sample,status,order_index)
      VALUES(new_lesson,(obj_map->>(q->>'objectiveKey'))::uuid,q->>'type',q->>'prompt',q->'options',q->>'correctAnswer',q->>'explanation',(q->>'isAssignment')::boolean,false,'approved',(q->>'orderIndex')::integer);
  END LOOP;
  ord:=0;
  FOR v IN SELECT value FROM jsonb_array_elements(d.payload->'videos') LOOP
    ord:=ord+1;
    INSERT INTO public.video_candidates(youtube_id,lesson_id,channel_id,channel_title,title,duration_seconds,
      made_for_kids,has_captions,embeddable,status,rank,source)
      VALUES(v->>'youtubeId',new_lesson,v->>'channelId',v->>'channelTitle',v->>'title',(v->>'durationSeconds')::integer,
        true,true,true,'approved',ord,'manual') RETURNING id INTO new_candidate;
    INSERT INTO public.lesson_resources(lesson_id,primary_youtube_id,fallback_youtube_id,duration_seconds,status,rank,candidate_id)
      VALUES(new_lesson,v->>'youtubeId',CASE WHEN ord=1 THEN d.payload->'videos'->1->>'youtubeId' ELSE NULL END,
        (v->>'durationSeconds')::integer,'approved',ord,new_candidate);
  END LOOP;
  UPDATE public.lessons SET publication_state='published' WHERE id=new_lesson;
  UPDATE public.curriculum_drafts SET status='published',published_lesson_id=new_lesson,published_by=p_admin_id,published_at=clock_timestamp(),updated_by=p_admin_id,updated_at=clock_timestamp() WHERE id=d.id;
  RETURN new_lesson;
END;
$$;

CREATE FUNCTION public.retire_curriculum_draft(p_admin_id uuid,p_draft_id uuid,p_expected_revision integer,p_note text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE d public.curriculum_drafts;
BEGIN
  PERFORM public.assert_publication_admin(p_admin_id);
  SELECT * INTO d FROM public.curriculum_drafts WHERE id=p_draft_id FOR UPDATE;
  IF NOT FOUND OR d.revision<>p_expected_revision OR d.status<>'published' THEN RAISE EXCEPTION 'Not a published revision' USING ERRCODE='40001'; END IF;
  IF length(btrim(COALESCE(p_note,'')))<8 OR length(p_note)>500 THEN RAISE EXCEPTION 'Retirement reason required' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM public.lessons WHERE id=d.published_lesson_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.lesson_runs WHERE lesson_id=d.published_lesson_id AND status='active') THEN
    RAISE EXCEPTION 'Active learners must finish before retirement' USING ERRCODE='40001'; END IF;
  UPDATE public.lessons SET publication_state='retired' WHERE id=d.published_lesson_id;
  UPDATE public.curriculum_drafts SET status='retired',retired_by=p_admin_id,retired_at=clock_timestamp(),retirement_note=p_note,updated_by=p_admin_id,updated_at=clock_timestamp() WHERE id=d.id;
  RETURN d.published_lesson_id;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_curriculum_publication(jsonb), public.assert_publication_admin(uuid),
 public.save_curriculum_draft(uuid,uuid,text,integer,uuid,integer,jsonb),
 public.review_curriculum_draft(uuid,uuid,integer,text), public.publish_curriculum_draft(uuid,uuid,integer),
 public.retire_curriculum_draft(uuid,uuid,integer,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_curriculum_publication(jsonb), public.assert_publication_admin(uuid),
 public.save_curriculum_draft(uuid,uuid,text,integer,uuid,integer,jsonb),
 public.review_curriculum_draft(uuid,uuid,integer,text), public.publish_curriculum_draft(uuid,uuid,integer),
 public.retire_curriculum_draft(uuid,uuid,integer,text) TO service_role;
