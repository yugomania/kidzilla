export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type GradeLevel = "grade_1" | "grade_2" | "grade_3";
export type SubjectCode = "english" | "mathematics";
export type ResourceStatus = "approved" | "pending_review" | "rejected" | "stale";
export type ParentRole = "parent" | "admin";
export type WorkingLevelSource = "parent" | "assessment";
export type QuestionStatus = "draft" | "approved" | "rejected";
export type QuestionType = "multiple_choice" | "true_false" | "tap_to_match" | "number_entry";
export type QuestionGenerationSource = "manual" | "stub" | "ai";
export type MasteryStatus = "learning" | "secure" | "needs_revision";
export type ProposalStatus = "pending" | "accepted" | "dismissed";
export type ProposalDirection = "up" | "down";
export type PointsEventType = "step_completed" | "lesson_stars" | "daily_streak" | "badge_bonus";
export type BadgeCode =
  | "first_lesson"
  | "three_day_streak"
  | "first_perfect_assignment"
  | "five_lessons_completed";
export type VideoCandidateStatus = "discovered" | "in_review" | "approved" | "rejected" | "stale";
export type VideoCandidateSource = "search" | "manual";
export type VideoScoringStatus = "unscored" | "scored";
export type AIProviderId = "stub" | "local" | "gemini" | "huggingface" | "openai";
export type AITaskType = "tutor" | "scoring" | "generation";
export type TutorPresetMode = "hint" | "explain_simply" | "example" | "read_question";
export type TutorMessageRole = "child" | "tutor";
export type TutorFlagSource =
  | "input_moderation"
  | "output_moderation"
  | "provider_fallback"
  | "rate_limit"
  | "cost_cap";

export interface ParentRow {
  id: string;
  email: string;
  role: ParentRole;
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface ConsentRow {
  id: string;
  parent_id: string;
  consent_version: string;
  agreed_at: string;
  revoked_at: string | null;
  superseded_at: string | null;
  created_at: string;
}

export interface ChildRow {
  id: string;
  parent_id: string;
  first_name: string;
  avatar: string;
  grade_level: GradeLevel;
  daily_time_limit_minutes: number;
  created_at: string;
  updated_at: string;
}

export interface LevelRow {
  id: string;
  code: GradeLevel;
  name: string;
  target_age_range: string;
  created_at: string;
}

export interface SubjectRow {
  id: string;
  level_id: string;
  code: SubjectCode;
  name: string;
  icon: string;
  created_at: string;
}

export interface LessonRow {
  id: string;
  topic_id: string;
  title: string;
  short_explanation: string;
  order_index: number;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export interface ObjectiveRow {
  id: string;
  lesson_id: string;
  description: string;
  order_index: number;
  created_at: string;
}

export interface ObjectivePrerequisiteRow {
  id: string;
  objective_id: string;
  prerequisite_objective_id: string;
  created_at: string;
}

export interface ChildSubjectLevelRow {
  id: string;
  child_id: string;
  subject_code: SubjectCode;
  working_level: GradeLevel;
  source: WorkingLevelSource;
  created_at: string;
  updated_at: string;
}

export interface LessonResourceRow {
  id: string;
  lesson_id: string;
  primary_youtube_id: string;
  fallback_youtube_id: string | null;
  duration_seconds: number;
  status: ResourceStatus;
  rank: number;
  candidate_id: string | null;
  approved_at: string | null;
  created_at: string;
}

export interface TrustedChannelRow {
  id: string;
  channel_id: string;
  channel_title: string;
  notes: string | null;
  is_active: boolean;
  added_by: string | null;
  created_at: string;
}

export interface VideoCandidateRow {
  id: string;
  youtube_id: string;
  lesson_id: string;
  channel_id: string;
  channel_title: string;
  title: string;
  duration_seconds: number;
  made_for_kids: boolean;
  has_captions: boolean;
  embeddable: boolean;
  relevance_score: number | null;
  age_fit_score: number | null;
  scoring_status: VideoScoringStatus;
  status: VideoCandidateStatus;
  rejection_reason: string | null;
  rank: number | null;
  source: VideoCandidateSource;
  last_refreshed_at: string;
  created_at: string;
  updated_at: string;
}

export interface ApiUsageRow {
  date: string;
  units_used: number;
  updated_at: string;
}

export interface QuestionRow {
  id: string;
  lesson_id: string;
  objective_id: string | null;
  type: QuestionType;
  prompt: string;
  options: Json;
  correct_answer: string;
  explanation: string;
  is_assignment: boolean;
  is_sample: boolean;
  status: QuestionStatus;
  rejection_reason: string | null;
  generation_source: QuestionGenerationSource;
  generation_status: VideoScoringStatus;
  order_index: number;
  created_at: string;
}

export interface ObjectiveMasteryRow {
  id: string;
  child_id: string;
  objective_id: string;
  status: MasteryStatus;
  attempts_count: number;
  recent_attempts_count: number;
  recent_correct_count: number;
  last_attempted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkingLevelProposalRow {
  id: string;
  child_id: string;
  subject_code: SubjectCode;
  current_level: GradeLevel;
  proposed_level: GradeLevel;
  direction: ProposalDirection;
  reason: string;
  status: ProposalStatus;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PointsLedgerRow {
  id: string;
  child_id: string;
  event_key: string;
  event_type: PointsEventType;
  lesson_id: string | null;
  points: number;
  stars: number;
  metadata: Json;
  created_at: string;
}

export interface BadgeRow {
  id: string;
  child_id: string;
  badge_code: BadgeCode;
  title: string;
  description: string;
  earned_at: string;
}

export interface ChildDailySummaryRow {
  id: string;
  child_id: string;
  local_date: string;
  lessons_completed: number;
  active_minutes: number;
  questions_answered: number;
  correct_count: number;
  last_updated_at: string;
}

export interface ChildObjectiveSummaryRow {
  id: string;
  child_id: string;
  objective_id: string;
  subject_code: SubjectCode;
  mastery_status: MasteryStatus;
  attempts_count: number;
  recent_attempts_count: number;
  recent_correct_count: number;
  last_attempted_at: string | null;
  last_updated_at: string;
}

export interface TutorSessionRow {
  id: string;
  child_id: string;
  lesson_id: string;
  pseudonymous_session_id: string;
  provider: AIProviderId;
  model: string;
  prompt_version: string;
  started_at: string;
}

export interface TutorMessageRow {
  id: string;
  session_id: string;
  role: TutorMessageRole;
  content: string | null;
  content_purged_at: string | null;
  flagged: boolean;
  flag_reason: string | null;
  tokens_in: number;
  tokens_out: number;
  latency_ms: number;
  cost_estimate: number;
  created_at: string;
}

export interface TutorFlagRow {
  id: string;
  session_id: string;
  message_id: string | null;
  child_id: string;
  source: TutorFlagSource;
  reason: string;
  created_at: string;
}

export interface UsageCostRow {
  id: string;
  date: string;
  provider: AIProviderId;
  task: AITaskType;
  requests: number;
  tokens: number;
  cost: number;
  updated_at: string;
}

export interface TutorResponseCacheRow {
  cache_key: string;
  lesson_id: string;
  mode: TutorPresetMode;
  hint_level: number;
  question_id: string | null;
  prompt_version: string;
  reply_text: string;
  provider: string;
  model: string;
  created_at: string;
}

// Supabase client Database interface
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Database = any;
