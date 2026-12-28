import "server-only";
import {createHash,randomBytes} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";

export const LEARNER_SESSION_COOKIE="kidzilla_learner_session";
export const LEARNER_SESSION_MAX_AGE_SECONDS=7200;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
export function createLearnerToken():string{return randomBytes(32).toString("base64url");}
export function learnerTokenHash(token:unknown):string|null{
  if(typeof token!=="string"||!TOKEN.test(token))return null;
  // Canonical encoding confirms exactly 256 bits; aliases that decode to the
  // same bytes are rejected instead of introducing alternate token spellings.
  const bytes=Buffer.from(token,"base64url");
  if(bytes.length!==32||bytes.toString("base64url")!==token)return null;
  return createHash("sha256").update(bytes).digest("hex");
}
export function learnerCookieOptions(maxAge=LEARNER_SESSION_MAX_AGE_SECONDS,nodeEnv=process.env.NODE_ENV){
  return {httpOnly:true,secure:nodeEnv==="production",sameSite:"strict" as const,path:"/",maxAge:Number.isFinite(maxAge)?Math.min(LEARNER_SESSION_MAX_AGE_SECONDS,Math.max(0,Math.floor(maxAge))):0};
}
export interface ResolvedLearnerCredential{parentId:string;childId:string;expiresAt:string}
/** Server credential foundation only; no production route invokes issue yet. */
export async function issueLearnerCredential(supabase:SupabaseClient,input:{parentId:string;childId:string;verifiedAuthSessionId:string}):Promise<{token:string;expiresAt:string}|null>{
  const token=createLearnerToken();
  try{
    const {data,error}=await supabase.rpc("issue_learner_credential",{p_parent_id:input.parentId,p_child_id:input.childId,
      p_auth_session_id:input.verifiedAuthSessionId,p_token_hash:learnerTokenHash(token)});
    if(error||typeof data!=="string"||!Number.isFinite(Date.parse(data))||Date.parse(data)<=Date.now())return null;
    return {token,expiresAt:data};
  }catch{return null;}
}
export async function resolveLearnerCredential(supabase:SupabaseClient,token:unknown):Promise<ResolvedLearnerCredential|null>{
  const hash=learnerTokenHash(token);if(!hash)return null;
  try{
    const {data,error}=await supabase.rpc("resolve_learner_credential",{p_token_hash:hash});
    if(error||!Array.isArray(data)||data.length!==1)return null;
    const row=data[0];
    if(typeof row.out_parent_id!=="string"||typeof row.out_child_id!=="string"||typeof row.out_expires_at!=="string"||
      !Number.isFinite(Date.parse(row.out_expires_at))||Date.parse(row.out_expires_at)<=Date.now())return null;
    return {parentId:row.out_parent_id,childId:row.out_child_id,expiresAt:row.out_expires_at};
  }catch{return null;}
}
export async function revokeLearnerCredential(supabase:SupabaseClient,token:unknown):Promise<boolean>{
  const hash=learnerTokenHash(token);if(!hash)return false;
  try{const {data,error}=await supabase.rpc("revoke_learner_credential",{p_token_hash:hash});return !error&&data===true;}catch{return false;}
}
