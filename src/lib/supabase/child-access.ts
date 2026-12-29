import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {LEARNER_SESSION_COOKIE,learnerCookieOptions,restrictedLearnerModeEnabled,restrictedLearnerDbLockEnabled,restrictedLearnerDbLockState,resolveLearnerCredential,resolveLearnerExitIdentity} from "@/lib/supabase/learner-credential";
import {
  ACTIVE_CHILD_COOKIE,
  createServiceRoleClient,
  getActiveChildCookieOptions,
} from "@/lib/supabase/admin-auth";
import {
  computeLessonProgression,
  evaluateLessonEligibility,
  extractCompletedLessonIds,
  fetchLessonBundle,
  fetchLessonsForChildSubject,
  LESSON_UUID_REGEX,
  type GradeLevel,
  type LessonBundle,
} from "@/modules/curriculum";
import {
  canAccessChildProfile,
  checkParentCurrentConsent,
  consentVersionAllowedForEndpoint,
  CONSENT_REVIEW_PENDING_DISPLAY,
  type ConsentEvaluation,
} from "@/modules/identity";
import {
  checkChildDailyTimeLimit,
  fetchLessonSessionProgress,
  type DailyTimeLimitStatus,
  type ResumableLessonState,
} from "@/modules/sessions";

export interface AuthorizedChildRow {
  id: string;
  parent_id: string;
  first_name: string;
  avatar: string;
  grade_level: GradeLevel;
  daily_time_limit_minutes: number;
  created_at: string;
  updated_at: string;
}

export function noStoreJson(body: object, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export type AuthorizedChildSessionResult =
  | {
      ok: true;
      supabase: SupabaseClient;
      userId: string;
      child: AuthorizedChildRow;
      consent: ConsentEvaluation;
    }
  | {
      ok: false;
      response: NextResponse;
    };

/**
 * Reusable server-side guard enforcing:
 * 1. Authenticated parent session
 * 2. Valid active Child Mode cookie UUID
 * 3. Active child ownership by the authenticated parent (clears invalid cookie)
 * 4. Current-version parental consent (preserves Child Mode lock on denial)
 */
export async function requireAuthorizedChildSession(
  request: NextRequest,
  deps?: { supabase?: SupabaseClient }
): Promise<AuthorizedChildSessionResult> {
  const opaque=request.cookies.get(LEARNER_SESSION_COOKIE)?.value;
  if(opaque){
    const service=createServiceRoleClient();
    if(!service)return {ok:false,response:noStoreJson({error:"Learner service unavailable."},503)};
    const resolved=await resolveLearnerCredential(service,opaque);
    if(!resolved){
      if(await resolveLearnerExitIdentity(service,opaque)){
        return {ok:false,response:noStoreJson({error:"Parental consent must be renewed before learning can continue.",code:"CONSENT_REQUIRED",requiredVersion:CONSENT_REVIEW_PENDING_DISPLAY},403)};
      }
      const response=noStoreJson({error:"The learner session expired. Ask a grown-up to sign in.",code:"UNAUTHORIZED"},401);
      response.cookies.set(LEARNER_SESSION_COOKIE,"",learnerCookieOptions(0));
      return {ok:false,response};
    }
    if(!restrictedLearnerModeEnabled()||!await restrictedLearnerDbLockEnabled(service)||!consentVersionAllowedForEndpoint(process.env.NEXT_PUBLIC_SUPABASE_URL)){
      return {ok:false,response:noStoreJson({error:"Learning is paused pending review.",code:"CONSENT_REQUIRED",requiredVersion:CONSENT_REVIEW_PENDING_DISPLAY},403)};
    }
    const {data:child,error}=await service.from("children").select("*").eq("id",resolved.childId).eq("parent_id",resolved.parentId).maybeSingle();
    if(error||!child)return {ok:false,response:noStoreJson({error:"Learner profile unavailable."},503)};
    const consent=await checkParentCurrentConsent(service,resolved.parentId);
    if(!consent.hasCurrentConsent)return {ok:false,response:noStoreJson({error:"Parental consent must be renewed.",code:"CONSENT_REQUIRED",requiredVersion:consent.requiredVersion},403)};
    return {ok:true,supabase:service,userId:resolved.parentId,child:child as AuthorizedChildRow,consent};
  }
  if(restrictedLearnerModeEnabled()){
    if(request.cookies.get(ACTIVE_CHILD_COOKIE)?.value)return {ok:false,response:noStoreJson({error:"Return to Family Hub and start a new learner session.",code:"CONSENT_REQUIRED",requiredVersion:CONSENT_REVIEW_PENDING_DISPLAY},403)};
    return {ok:false,response:noStoreJson({error:"Ask a grown-up to sign in and choose a learner.",code:"UNAUTHORIZED"},401)};
  }
  const supabase = deps?.supabase ?? (await createClient(request));
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: noStoreJson(
        { error: "Please log in again.", code: "UNAUTHORIZED" },
        401
      ),
    };
  }

  if(await restrictedLearnerDbLockState(supabase)!==false)
    return {ok:false,response:noStoreJson({error:"Learner mode configuration is paused.",code:"CONSENT_REQUIRED",requiredVersion:CONSENT_REVIEW_PENDING_DISPLAY},403)};

  if(!consentVersionAllowedForEndpoint(process.env.NEXT_PUBLIC_SUPABASE_URL)){
    return {ok:false,response:noStoreJson({error:"Child enrollment is not open while consent review is pending.",code:"CONSENT_REQUIRED",consentStatus:"review_pending",requiredVersion:CONSENT_REVIEW_PENDING_DISPLAY},403)};
  }
  const activeChildId = request.cookies.get(ACTIVE_CHILD_COOKIE)?.value?.trim();
  if (!activeChildId || !LESSON_UUID_REGEX.test(activeChildId)) {
    return {
      ok: false,
      response: noStoreJson(
        { error: "Choose a learner first.", code: "NO_ACTIVE_CHILD" },
        403
      ),
    };
  }

  const { data: childRow } = await supabase
    .from("children")
    .select("*")
    .eq("id", activeChildId)
    .eq("parent_id", user.id)
    .maybeSingle();

  if (
    !childRow ||
    !canAccessChildProfile({ parentId: childRow.parent_id as string }, user.id)
  ) {
    const res = noStoreJson(
      { error: "Invalid child profile.", code: "CHILD_OWNERSHIP_DENIED" },
      403
    );
    res.cookies.set(ACTIVE_CHILD_COOKIE, "", getActiveChildCookieOptions(0));
    return { ok: false, response: res };
  }

  const consent = await checkParentCurrentConsent(supabase, user.id);
  if (!consent.hasCurrentConsent) {
    // Intentionally preserve ACTIVE_CHILD_COOKIE so the child cannot bypass Parent Gate
    // while consent needs renewal by a grown-up.
    return {
      ok: false,
      response: noStoreJson(
        {
          error: "Parental consent must be renewed before learning can continue.",
          code: "CONSENT_REQUIRED",
          consentStatus: consent.status,
          requiredVersion: consent.status==="review_pending"?CONSENT_REVIEW_PENDING_DISPLAY:consent.requiredVersion,
        },
        403
      ),
    };
  }

  return {
    ok: true,
    supabase,
    userId: user.id,
    child: childRow as AuthorizedChildRow,
    consent,
  };
}

export interface NextRecommendedLesson {
  id: string;
  title: string;
  subjectCode: "mathematics" | "english";
  href: string;
}

export type EligibleChildLessonResult =
  | {
      ok: true;
      supabase: SupabaseClient;
      serviceSupabase: SupabaseClient;
      userId: string;
      child: AuthorizedChildRow;
      consent: ConsentEvaluation;
      lesson: LessonBundle;
      workingLevel: GradeLevel;
      progressState: "completed" | "available";
      dailyLimitStatus: DailyTimeLimitStatus;
      sessionProgress: ResumableLessonState;
      nextRecommendedLesson: NextRecommendedLesson | null;
    }
  | {
      ok: false;
      response: NextResponse;
    };

/**
 * Reusable authoritative server-side lesson eligibility guard.
 * Acquires service_role ONLY after parent auth, child ownership, current-version
 * consent, and lesson UUID validation succeed. Never returns lesson content when denied.
 */
export async function requireEligibleChildLesson(params: {
  request: NextRequest;
  lessonId: string;
  allowActiveInProgressUnderDailyLimit?: boolean;
  completedRunIdForSyncRetry?: string;
  deps?: { supabase?: SupabaseClient; serviceSupabase?: SupabaseClient | null };
}): Promise<EligibleChildLessonResult> {
  const session = await requireAuthorizedChildSession(params.request, {
    supabase: params.deps?.supabase,
  });
  if (!session.ok) return session;

  const { supabase, userId, child, consent } = session;

  if (!params.lessonId || !LESSON_UUID_REGEX.test(params.lessonId)) {
    return {
      ok: false,
      response: noStoreJson(
        { error: "Invalid lesson link.", code: "invalid_lesson_id" },
        400
      ),
    };
  }

  const serviceSupabase =
    params.deps && "serviceSupabase" in params.deps
      ? params.deps.serviceSupabase
      : createServiceRoleClient();

  if (!serviceSupabase) {
    return {
      ok: false,
      response: noStoreJson(
        { error: "Lesson service unavailable.", code: "SERVICE_UNAVAILABLE" },
        503
      ),
    };
  }

  const bundle = await fetchLessonBundle(serviceSupabase, params.lessonId);
  if (!bundle) {
    return {
      ok: false,
      response: noStoreJson(
        { error: "Lesson unavailable.", code: "lesson_not_found" },
        404
      ),
    };
  }

  const [subjectCurriculum, eventsRes, dailyLimitStatus, sessionProgress] =
    await Promise.all([
      fetchLessonsForChildSubject({
        supabase: serviceSupabase,
        childId: child.id,
        subjectCode: bundle.subjectCode,
        schoolGrade: child.grade_level,
      }),
      serviceSupabase
        .from("learning_events")
        .select("lesson_id, event_type, payload")
        .eq("child_id", child.id)
        .in("event_type", ["lesson_completed", "step_transition"]),
      checkChildDailyTimeLimit({
        supabase: serviceSupabase,
        childId: child.id,
      }),
      fetchLessonSessionProgress(
        serviceSupabase,
        child.id,
        bundle.id,
        bundle.practiceQuestions.map((q) => q.id),
        bundle.assignmentQuestions.map((q) => q.id)
      ),
    ]);

  const subjectWorkingLevelLessons = subjectCurriculum.topics.flatMap(
    (topic) => topic.lessons
  );
  const completedLessonIds = extractCompletedLessonIds(eventsRes.data ?? []);
  const hasActiveInProgressSession =
    sessionProgress.currentStep === "practising" ||
    sessionProgress.currentStep === "assignment";

  // Allow idempotent reward/projection sync retry for an already-completed run even if
  // the daily learning limit has subsequently been reached. Starting any new lesson or
  // modifying non-completed runs remains strictly blocked by daily_limit_reached.
  let hasCompletedRunSyncRetry = false;
  if (
    params.allowActiveInProgressUnderDailyLimit &&
    dailyLimitStatus.limitReached &&
    !hasActiveInProgressSession &&
    params.completedRunIdForSyncRetry &&
    LESSON_UUID_REGEX.test(params.completedRunIdForSyncRetry)
  ) {
    const { data: completedRun } = await serviceSupabase
      .from("lesson_runs")
      .select("id")
      .eq("id", params.completedRunIdForSyncRetry)
      .eq("child_id", child.id)
      .eq("lesson_id", bundle.id)
      .eq("status", "completed")
      .maybeSingle();

    hasCompletedRunSyncRetry = Boolean(completedRun?.id);
  }

  const decision = evaluateLessonEligibility({
    lessonId: params.lessonId,
    lessonExists: true,
    subjectWorkingLevelLessons,
    completedLessonIds,
    workingLevel: subjectCurriculum.workingLevel,
    dailyLimitReached: dailyLimitStatus.limitReached,
    allowActiveInProgressUnderDailyLimit:
      params.allowActiveInProgressUnderDailyLimit,
    hasActiveInProgressSession:
      hasActiveInProgressSession || hasCompletedRunSyncRetry,
  });

  if (!decision.allowed) {
    return {
      ok: false,
      response: noStoreJson(
        {
          error: decision.message,
          code: decision.reason,
          ...(decision.reason === "daily_limit_reached"
            ? {
                childName: child.first_name,
                dailyLimitMinutes: child.daily_time_limit_minutes,
              }
            : {}),
        },
        decision.status
      ),
    };
  }

  const completedIncludingCurrent = new Set(completedLessonIds);
  completedIncludingCurrent.add(bundle.id);
  const nextEntry = computeLessonProgression(
    subjectWorkingLevelLessons,
    completedIncludingCurrent
  ).find((entry) => entry.state === "available");

  const nextRecommendedLesson: NextRecommendedLesson | null = nextEntry
    ? {
        id: nextEntry.lesson.id,
        title: nextEntry.lesson.title,
        subjectCode: bundle.subjectCode,
        href: `/child/lesson/${nextEntry.lesson.id}`,
      }
    : null;

  return {
    ok: true,
    supabase,
    serviceSupabase,
    userId,
    child,
    consent,
    lesson: bundle,
    workingLevel: decision.workingLevel,
    progressState: decision.progressState,
    dailyLimitStatus,
    sessionProgress,
    nextRecommendedLesson,
  };
}
