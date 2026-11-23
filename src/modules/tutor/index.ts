// Module: tutor
// Public interface for the AI Tutor Gateway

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

export const TUTOR_MODULE = "tutor";
