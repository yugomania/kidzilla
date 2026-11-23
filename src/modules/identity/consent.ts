export const CURRENT_CONSENT_VERSION = "v1.0-pilot";

export interface ConsentRecord {
  id: string;
  parentId: string;
  consentVersion: string;
  agreedAt: string;
  ipAddress?: string | null;
}

export interface ConsentCheckResult {
  hasConsented: boolean;
  consentVersion?: string;
  agreedAt?: string;
}
