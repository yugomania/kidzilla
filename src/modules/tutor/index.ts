// Module: tutor
// Public interface for the AI Tutor Gateway and provider-agnostic AI scoring

export interface TutorMessageRequest {
  childId: string;
  lessonId: string;
  objectiveIds: string[];
  userQuery: string;
  contextText: string;
  gradeLevel: string;
}

export interface TutorMessageResponse {
  reply: string;
  suggestedFollowUps?: string[];
  tokensUsed?: number;
  modelUsed: string;
}

export interface TutorGatewayClient {
  sendHintRequest(req: TutorMessageRequest): Promise<TutorMessageResponse>;
}

export interface VideoScoringRequest {
  lessonTitle: string;
  lessonExplanation: string;
  objectiveDescriptions: string[];
  videoTitle: string;
  channelTitle: string;
  durationSeconds: number;
}

export interface VideoScoringResult {
  relevanceScore: number;
  ageFitScore: number;
  scoringStatus: "unscored" | "scored";
  provider: string;
  modelUsed: string;
}

export interface VideoScoringProvider {
  readonly providerName: string;
  scoreVideo(req: VideoScoringRequest): Promise<VideoScoringResult>;
}

/**
 * Stub scoring provider used until an AI provider key is configured in Milestone 5.
 * Returns neutral scores clearly marked "unscored".
 */
export class StubVideoScoringProvider implements VideoScoringProvider {
  readonly providerName = "stub";

  async scoreVideo(): Promise<VideoScoringResult> {
    return {
      relevanceScore: 0.5,
      ageFitScore: 0.5,
      scoringStatus: "unscored",
      provider: this.providerName,
      modelUsed: "stub-unscored",
    };
  }
}

const defaultVideoScoringProvider = new StubVideoScoringProvider();

/**
 * Provider-agnostic entry point for scoring content candidates.
 * All AI scoring calls in the app must route through this Tutor Gateway boundary.
 */
export async function scoreVideoCandidate(
  req: VideoScoringRequest,
  provider: VideoScoringProvider = defaultVideoScoringProvider
): Promise<VideoScoringResult> {
  return provider.scoreVideo(req);
}

export const TUTOR_MODULE = "tutor";
