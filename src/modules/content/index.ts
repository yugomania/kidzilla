// Module: content
// Public interface for content pipeline, video candidates, and approved resources

export type VideoCandidateStatus = "discovered" | "scored" | "approved" | "rejected" | "stale";

export interface VideoCandidate {
  id: string;
  youtubeId: string;
  lessonId: string;
  channelTitle: string;
  title: string;
  durationSeconds: number;
  madeForKids: boolean;
  status: VideoCandidateStatus;
  relevanceScore?: number;
  ageFitScore?: number;
  lastRefreshedAt: string;
}

export interface LessonResource {
  id: string;
  lessonId: string;
  primaryYoutubeId: string;
  fallbackYoutubeId?: string;
  durationSeconds: number;
  approvedAt: string;
}

export const CONTENT_MODULE = "content";
