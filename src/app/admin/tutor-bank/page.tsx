"use client";
import {useEffect,useState} from "react";
import {loadMatchingTutorDraft,MAX_TUTOR_BANK_PACK_BYTES} from "@/modules/owl-bank-import";
import {Button,Card,FeedbackBanner} from "@/components/design";
type Mode="explain_simply"|"example";
type Lesson={id:string;title:string;publication_version:number;publication_content_key:string};
type Source={title:string;version:number;contentKey:string;sourceHash:string;grounding:{fingerprint:string;excerpts:{label:string;text:string}[]}};
type Answer={revision:number;reply:string;status:"draft"|"approved"|"revoked";review_note:string|null;revocation_note:string|null};
const endpoint="/api/admin/tutor-bank";
const field="w-full min-h-[48px] p-3 bg-paper text-ink font-body text-body border-2 border-ink rounded-sm focus-ring";
export default function TutorBankPage(){
  const [lessons,setLessons]=useState<Lesson[]>([]),[lessonId,setLessonId]=useState(""),[mode,setMode]=useState<Mode>("explain_simply");
  const [source,setSource]=useState<Source|null>(null),[answer,setAnswer]=useState<Answer|null>(null),[reply,setReply]=useState("");
  const [note,setNote]=useState(""),[password,setPassword]=useState(""),[confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  async function loadList(){
    setBusy(true);setError("");
    try{const response=await fetch(endpoint,{cache:"no-store"});if(!response.ok)throw Error();setLessons((await response.json()).lessons);}
    catch{setError("Published lessons unavailable. Try again.");}finally{setBusy(false);}
  }
  useEffect(()=>{void loadList();},[]);
  async function load(id:string,nextMode:Mode){
    setLessonId(id);setMode(nextMode);setSource(null);setAnswer(null);setReply("");setNote("");setPassword("");setConfirmed(false);setNotice("");setError("");
    if(!id)return;
    setBusy(true);
    try{
      const response=await fetch(endpoint+"?lessonId="+encodeURIComponent(id)+"&mode="+nextMode,{cache:"no-store"});
      if(!response.ok)throw Error();
      const result=await response.json();setSource(result.source);setAnswer(result.answer);setReply(result.answer?.reply??"");
    }catch{setError("Reviewed lesson source unavailable. Try again.");}finally{setBusy(false);}
  }
  const dirty=reply.trim()!==(answer?.reply??"");
  async function send(action:"save"|"approve"|"revoke"){
    if(!source||busy||(action!=="save"&&(dirty||!answer)))return;
    setBusy(true);setError("");setNotice("");
    try{
      const body={lessonId,mode,expectedRevision:answer?.revision??0,fingerprint:source.grounding.fingerprint,action,
        ...(action==="save"?{reply}:{password,note,confirm:confirmed,educatorReviewed:action==="approve"&&confirmed})};
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const result=await response.json().catch(()=>({}));
      if(!response.ok){setError(result.error??"Answer transition refused.");return;}
      const a=Array.isArray(result.answer)?result.answer[0]:result.answer;setAnswer(a);setReply(a.reply);
      setNote("");setConfirmed(false);
      setNotice(action==="save"?"New draft saved. It cannot be shown to children.":action==="approve"?"Exact answer revision approved. Runtime activation remains separate.":"Answer revoked. Children cannot retrieve it.");
    }catch{setError("Answer bank unavailable. Reload before retrying.");}finally{setPassword("");setBusy(false);}
  }
  const locked=answer?.status==="approved";
  async function readDraftFile(file:File|undefined){
    if(!file||!source||locked||busy)return;
    setError("");setNotice("");
    if(file.size>MAX_TUTOR_BANK_PACK_BYTES){setError("Draft pack is too large.");return;}
    try{
      const text=loadMatchingTutorDraft(await file.text(),{contentKey:source.contentKey,sourceHash:source.sourceHash,mode});
      if(!text){setError("No unique pending draft matches the exact published source and preset.");return;}
      setReply(text);setNotice("Draft loaded locally. Save explicitly, then review the exact revision. Nothing uploaded or approved.");
    }catch{setError("Could not read the private draft pack.");}
  }
  return <main className="p-4 md:p-7 space-y-5 min-w-0 max-w-4xl">
    <header className="space-y-2"><h1 className="font-heading text-h1 text-deep-purple">Owl Tutor Answer Bank</h1>
      <p className="font-body text-body text-ink-soft">Write or paste a locally drafted explanation. Review the exact source and answer before approval. No model is called by this page.</p></header>
    {error&&<FeedbackBanner variant="try_again" message={error}/>}
    {notice&&<FeedbackBanner variant="correct" message={notice}/>}
    <Card variant="paper" isParentMode className="space-y-3">
      <label htmlFor="bank-lesson" className="font-bold text-body">Published lesson</label>
      <select id="bank-lesson" className={field} value={lessonId} disabled={busy} onChange={e=>void load(e.target.value,mode)}>
        <option value="">Choose a published lesson</option>{lessons.map(l=><option key={l.id} value={l.id}>{l.title} (v{l.publication_version}, {l.publication_content_key})</option>)}
      </select>
      {!lessons.length&&!busy&&<p className="text-body">No published non-sample lessons. Publish reviewed curriculum first.</p>}
      <label htmlFor="bank-mode" className="font-bold text-body">Tutor preset</label>
      <select id="bank-mode" className={field} value={mode} disabled={busy||!lessonId} onChange={e=>void load(lessonId,e.target.value as Mode)}>
        <option value="explain_simply">Explain simply</option><option value="example">Show an example</option>
      </select>
      <Button variant="secondary" disabled={busy} onClick={()=>lessonId?void load(lessonId,mode):void loadList()}>Reload</Button>
    </Card>
    {source&&<Card variant="paper" isParentMode className="space-y-3">
      <h2 className="font-heading text-h2">Reviewed source: {source.title}</h2><p className="text-body">Lesson version {source.version}</p>
      <ul className="space-y-2">{source.grounding.excerpts.map((e,i)=><li key={i} className="text-body"><strong>{e.label}:</strong> {e.text}</li>)}</ul>
      <p className="text-body">Answer revision: {answer?.revision??0} · {answer?.status??"not drafted"}</p>
      {!locked&&<div className="space-y-2">
        <label htmlFor="bank-import" className="font-bold text-body">Private Owl draft pack (.json)</label>
        <input id="bank-import" type="file" accept=".json,application/json" className={field} disabled={busy} onChange={e=>void readDraftFile(e.target.files?.[0])}/>
      </div>}
      <label htmlFor="bank-reply" className="font-bold text-body">Answer (maximum 60 words)</label>
      <textarea id="bank-reply" className={field} rows={5} maxLength={600} value={reply} disabled={busy||locked} onChange={e=>setReply(e.target.value)}/>
      <p className="text-body">{reply.trim().split(/\s+/).filter(Boolean).length} words</p>
      {!locked&&<Button disabled={busy||!reply.trim()||(!dirty&&!!answer)} onClick={()=>void send("save")}>Save new draft</Button>}
      {answer&&<p className="text-body">{answer.review_note??""} {answer.revocation_note??""}</p>}
      {answer&&answer.status!=="revoked"&&!dirty&&<section className="border-t border-ink pt-3 space-y-3">
        <h3 className="font-heading text-h2">{locked?"Revoke approved answer":"Educator approval"}</h3>
        <label className="flex items-start gap-2 min-h-[48px] text-body">
          <input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="w-6 h-6 mt-1"/>
          {locked?"I confirm this answer must no longer be served.":"An educator reviewed this exact reply for accuracy, grounding, age-appropriate language, usefulness and safety."}
        </label>
        <label htmlFor="bank-note" className="font-bold text-body">Review or revocation reason</label>
        <input id="bank-note" className={field} value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/>
        <label htmlFor="bank-password" className="font-bold text-body">Admin password</label>
        <input id="bank-password" type="password" autoComplete="current-password" className={field} value={password} onChange={e=>setPassword(e.target.value)}/>
        <Button disabled={busy||!confirmed||note.trim().length<8||!password} onClick={()=>void send(locked?"revoke":"approve")}>{locked?"Revoke answer":"Approve exact revision"}</Button>
      </section>}
    </Card>}
  </main>;
}
