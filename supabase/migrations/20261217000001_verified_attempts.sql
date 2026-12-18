-- Persist verified attempts and their events atomically; only trusted server callers.
ALTER TABLE public.attempts ADD COLUMN IF NOT EXISTS submission_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS attempts_child_submission_unique
  ON public.attempts(child_id, submission_id);

CREATE OR REPLACE FUNCTION public.save_verified_attempt(
  p_child_id uuid, p_lesson_id uuid, p_question_id uuid,
  p_submission_id uuid, p_given_answer text, p_is_correct boolean
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
  v_assignment boolean;
  v_attempt public.attempts%ROWTYPE;
BEGIN
  SELECT is_assignment INTO v_assignment FROM public.questions
    WHERE id = p_question_id AND lesson_id = p_lesson_id AND status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'Question unavailable'; END IF;
  INSERT INTO public.attempts(child_id, lesson_id, question_id, submission_id, given_answer, is_correct)
    VALUES(p_child_id, p_lesson_id, p_question_id, p_submission_id, p_given_answer, p_is_correct)
    ON CONFLICT (child_id, submission_id) DO NOTHING RETURNING * INTO v_attempt;
  IF NOT FOUND THEN
    SELECT * INTO STRICT v_attempt FROM public.attempts
      WHERE child_id = p_child_id AND submission_id = p_submission_id;
    IF v_attempt.lesson_id <> p_lesson_id OR v_attempt.question_id <> p_question_id
       OR v_attempt.given_answer <> p_given_answer THEN
      RAISE EXCEPTION 'Submission identifier already used';
    END IF;
    RETURN v_attempt.is_correct;
  END IF;
  INSERT INTO public.learning_events(child_id, lesson_id, event_type, payload)
    VALUES(p_child_id, p_lesson_id,
      CASE WHEN v_assignment THEN 'assignment_completed' ELSE 'practice_attempt' END,
      jsonb_build_object('questionId', p_question_id, 'givenAnswer', p_given_answer,
        'isCorrect', p_is_correct, 'timestamp', now()));
  RETURN v_attempt.is_correct;
END;
$$;
REVOKE ALL ON FUNCTION public.save_verified_attempt(uuid, uuid, uuid, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_verified_attempt(uuid, uuid, uuid, uuid, text, boolean) TO service_role;
