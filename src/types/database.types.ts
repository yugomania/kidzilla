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

export type Database = {
  public: {
    Tables: {
      parents: {
        Row: {
          id: string;
          email: string;
          role: ParentRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          role?: ParentRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          role?: ParentRole;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      consents: {
        Row: {
          id: string;
          parent_id: string;
          consent_version: string;
          agreed_at: string;
          ip_address: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          parent_id: string;
          consent_version: string;
          agreed_at?: string;
          ip_address?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          parent_id?: string;
          consent_version?: string;
          agreed_at?: string;
          ip_address?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      children: {
        Row: {
          id: string;
          parent_id: string;
          first_name: string;
          avatar: string;
          grade_level: GradeLevel;
          daily_time_limit_minutes: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          parent_id: string;
          first_name: string;
          avatar?: string;
          grade_level: GradeLevel;
          daily_time_limit_minutes?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          parent_id?: string;
          first_name?: string;
          avatar?: string;
          grade_level?: GradeLevel;
          daily_time_limit_minutes?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      levels: {
        Row: {
          id: string;
          code: GradeLevel;
          name: string;
          target_age_range: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          code: GradeLevel;
          name: string;
          target_age_range: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          code?: GradeLevel;
          name?: string;
          target_age_range?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      subjects: {
        Row: {
          id: string;
          level_id: string;
          code: SubjectCode;
          name: string;
          icon: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          level_id: string;
          code: SubjectCode;
          name: string;
          icon?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          level_id?: string;
          code?: SubjectCode;
          name?: string;
          icon?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      strands: {
        Row: {
          id: string;
          subject_id: string;
          title: string;
          order_index: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          subject_id: string;
          title: string;
          order_index?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          subject_id?: string;
          title?: string;
          order_index?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      topics: {
        Row: {
          id: string;
          strand_id: string;
          title: string;
          description: string | null;
          order_index: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          strand_id: string;
          title: string;
          description?: string | null;
          order_index?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          strand_id?: string;
          title?: string;
          description?: string | null;
          order_index?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      lessons: {
        Row: {
          id: string;
          topic_id: string;
          title: string;
          short_explanation: string;
          order_index: number;
          is_sample: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          topic_id: string;
          title: string;
          short_explanation: string;
          order_index?: number;
          is_sample?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          topic_id?: string;
          title?: string;
          short_explanation?: string;
          order_index?: number;
          is_sample?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      objectives: {
        Row: {
          id: string;
          lesson_id: string;
          description: string;
          order_index: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          lesson_id: string;
          description: string;
          order_index?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          lesson_id?: string;
          description?: string;
          order_index?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      lesson_resources: {
        Row: {
          id: string;
          lesson_id: string;
          primary_youtube_id: string;
          fallback_youtube_id: string | null;
          duration_seconds: number;
          status: ResourceStatus;
          approved_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          lesson_id: string;
          primary_youtube_id: string;
          fallback_youtube_id?: string | null;
          duration_seconds: number;
          status?: ResourceStatus;
          approved_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          lesson_id?: string;
          primary_youtube_id?: string;
          fallback_youtube_id?: string | null;
          duration_seconds?: number;
          status?: ResourceStatus;
          approved_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
    };
    Enums: {
      grade_level: GradeLevel;
      subject_code: SubjectCode;
      resource_status: ResourceStatus;
      parent_role: ParentRole;
    };
    CompositeTypes: Record<string, never>;
  };
};
