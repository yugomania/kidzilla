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

export interface ParentRow {
  id: string;
  email: string;
  role: ParentRole;
  created_at: string;
  updated_at: string;
}

export interface ConsentRow {
  id: string;
  parent_id: string;
  consent_version: string;
  agreed_at: string;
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
  approved_at: string | null;
  created_at: string;
}

// Supabase client Database interface
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Database = any;
