import type { SupabaseClient } from "@supabase/supabase-js";

export const CURRENT_CONSENT_VERSION = "placeholder-0.1";
export const CONSENT_REVIEW_PENDING_DISPLAY = "review-pending";

/** Placeholder copy is never accepted against a non-loopback runtime.
 * This is a second application guard; the database policy is authoritative.
 */
export function consentVersionAllowedForEndpoint(url:string|undefined,version=CURRENT_CONSENT_VERSION):boolean {
  if(!version.toLowerCase().startsWith("placeholder"))return Boolean(version.trim());
  try {
    const parsed=new URL(url??"");
    return ["http:","https:"].includes(parsed.protocol)&&["127.0.0.1","localhost","[::1]"].includes(parsed.hostname)
      &&!parsed.username&&!parsed.password&&!parsed.search&&!parsed.hash;
  }catch{return false;}
}
export async function consentRuntimeApproved(supabase:SupabaseClient):Promise<boolean>{
  try{
    const {data,error}=await supabase.rpc("consent_runtime_is_approved");
    return !error&&data===true;
  }catch{return false;}
}
export type ConsentDenialReason = "missing" | "outdated" | "revoked" | "review_pending";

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

export interface ConsentRowInput {
  consent_version?: string | null;
  consentVersion?: string | null;
  agreed_at?: string | null;
  agreedAt?: string | null;
  revoked_at?: string | null;
  revokedAt?: string | null;
  superseded_at?: string | null;
  supersededAt?: string | null;
  status?: string | null;
}

export interface ConsentEvaluation {
  hasCurrentConsent: boolean;
  status: "valid" | ConsentDenialReason;
  requiredVersion: string;
  latestRecordedVersion: string | null;
  agreedAt?: string;
}

/**
 * Pure evaluator determining whether a parent holds active, non-revoked consent
 * matching the required consent version (defaults to CURRENT_CONSENT_VERSION).
 */
export function evaluateParentalConsent(
  records: ReadonlyArray<ConsentRowInput>,
  requiredVersion: string = CURRENT_CONSENT_VERSION
): ConsentEvaluation {
  if (!records || records.length === 0) {
    return {
      hasCurrentConsent: false,
      status: "missing",
      requiredVersion,
      latestRecordedVersion: null,
    };
  }

  const normalized = records.map((row) => ({
    version: (row.consent_version ?? row.consentVersion ?? "").trim() || null,
    agreedAt: (row.agreed_at ?? row.agreedAt ?? undefined) || undefined,
    revoked: Boolean(row.revoked_at || row.revokedAt || row.status === "revoked"),
    superseded: Boolean(row.superseded_at || row.supersededAt),
  }));

  const latestRecordedVersion = normalized[0]?.version ?? null;

  const validCurrent = normalized.find(
    (row) => !row.revoked && !row.superseded && row.version === requiredVersion
  );
  if (validCurrent) {
    return {
      hasCurrentConsent: true,
      status: "valid",
      requiredVersion,
      latestRecordedVersion: requiredVersion,
      agreedAt: validCurrent.agreedAt,
    };
  }

  const revokedCurrent = normalized.some(
    (row) => row.revoked && row.version === requiredVersion
  );
  const allRevoked = normalized.every((row) => row.revoked);

  if (revokedCurrent || allRevoked) {
    return {
      hasCurrentConsent: false,
      status: "revoked",
      requiredVersion,
      latestRecordedVersion,
    };
  }

  return {
    hasCurrentConsent: false,
    status: "outdated",
    requiredVersion,
    latestRecordedVersion,
  };
}

/**
 * Authoritative Supabase lookup checking whether a parent holds active consent
 * matching CURRENT_CONSENT_VERSION. Fails closed on query error.
 *
 * Schema note: the approved lifecycle migration retains revoked and superseded
 * consent records for history while granting access only through active current
 * consent. Read errors still fail closed.
 */
export async function checkParentCurrentConsent(
  supabase: SupabaseClient,
  parentId: string,
  requiredVersion: string = CURRENT_CONSENT_VERSION
): Promise<ConsentEvaluation> {
  if (!parentId) {
    return {
      hasCurrentConsent: false,
      status: "missing",
      requiredVersion,
      latestRecordedVersion: null,
    };
  }

  const { data, error } = await supabase
    .from("consents")
    .select("id, consent_version, agreed_at, revoked_at, superseded_at")
    .eq("parent_id", parentId)
    .order("agreed_at", { ascending: false });

  if (error) {
    return {
      hasCurrentConsent: false,
      status: "missing",
      requiredVersion,
      latestRecordedVersion: null,
    };
  }

  const evaluated=evaluateParentalConsent((data ?? []) as ConsentRowInput[], requiredVersion);
  if(evaluated.hasCurrentConsent&&!await consentRuntimeApproved(supabase))return {...evaluated,hasCurrentConsent:false,status:"review_pending"};
  return evaluated;
}
