export const CURRENT_CONSENT_VERSION = "placeholder-0.1";

export interface ConsentRecord {
  id: string;
  parentId: string;
  consentVersion: string;
  agreedAt: string;
}

export interface ConsentCheckResult {
  hasConsented: boolean;
  consentVersion?: string;
  agreedAt?: string;
}
