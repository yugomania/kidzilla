// Browser-only private draft loader. It never uploads or trusts approval fields.
export const MAX_TUTOR_BANK_PACK_BYTES=256_000;
export function loadMatchingTutorDraft(raw:string,match:{contentKey:string;sourceHash:string;mode:"explain_simply"|"example"}):string|null{
  if(new TextEncoder().encode(raw).length>MAX_TUTOR_BANK_PACK_BYTES||!match.contentKey||!/^[a-f0-9]{64}$/.test(match.sourceHash))return null;
  try{
    const pack=JSON.parse(raw);
    if(pack?.format!=="kidzilla-private-owl-drafts-v1"||pack?.status!=="unreviewed_drafts_only"||
      !Array.isArray(pack.responses)||pack.responses.length<1||pack.responses.length>120)return null;
    const rows=pack.responses.filter((r:unknown)=>{
      if(!r||typeof r!=="object"||Array.isArray(r))return false;
      const v=r as Record<string,unknown>;
      return v.lessonKey===match.contentKey&&v.mode===match.mode;
    });
    if(rows.length!==1)return null;
    const r=rows[0];
    if(r.sourceHash!==match.sourceHash||r.educatorReview!=="pending"||typeof r.draftReply!=="string"||
      !r.draftReply.trim()||r.draftReply.length>600)return null;
    return r.draftReply.trim();
  }catch{return null;}
}
