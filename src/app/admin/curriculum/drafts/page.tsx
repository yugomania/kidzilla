"use client";

import React,{useCallback,useEffect,useState} from "react";
import {Button, Card, FeedbackBanner, StatusBadge} from "@/components/design";
import type {CurriculumDraftRecord,CurriculumDraftSummary,PublicationTopic} from "@/modules/curriculum-publication";
import {parsePrivateDraftPack,compatibleImportTopic,MAX_PRIVATE_DRAFT_PACK_BYTES,type ImportableLesson} from "@/modules/curriculum-draft-import";
import {MAX_PASSWORD_LENGTH} from "@/modules/identity";

const template=JSON.stringify({title:"",shortExplanation:"",orderIndex:1,objectives:[],questions:[],videos:[]},null,2);
const field="w-full min-h-[48px] p-3 bg-paper text-ink font-body text-body border-2 border-ink rounded-sm focus-ring";

export default function DraftPublicationPage(){
  const [drafts,setDrafts]=useState<CurriculumDraftSummary[]>([]);
  const [topics,setTopics]=useState<PublicationTopic[]>([]);
  const [selected,setSelected]=useState<CurriculumDraftRecord|null>(null);
  const [key,setKey]=useState("");
  const [version,setVersion]=useState("1");
  const [topicId,setTopicId]=useState("");
  const [editor,setEditor]=useState(template);
  const [issues,setIssues]=useState<string[]>([]);
  const [password,setPassword]=useState("");
  const [note,setNote]=useState("");
  const [educator,setEducator]=useState(false);
  const [media,setMedia]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [unavailable,setUnavailable]=useState(false);
  const [importLessons,setImportLessons]=useState<ImportableLesson[]>([]);
  const [importKey,setImportKey]=useState("");
  const [importScope,setImportScope]=useState<Pick<ImportableLesson,"grade"|"subject">|null>(null);
  const importable=!selected&&!key&&editor===template;
  const importSelection=importLessons.find(l=>l.key===importKey);
  const visibleTopics=importScope?topics.filter(t=>compatibleImportTopic(importScope,t)):topics;
  const endpoint="/api/admin/curriculum/drafts";
  const loadList=useCallback(async()=>{
    const response=await fetch(endpoint,{cache:"no-store"});
    if(!response.ok)throw new Error("Draft list unavailable.");
    const data=await response.json();
    setDrafts(data.drafts);setTopics(data.topics);
  },[]);

  useEffect(()=>{
    loadList().catch(()=>{setUnavailable(true);setError("Draft list unavailable. Please try again.");});
  },[loadList]);
  function clearDecision(){setPassword("");setNote("");setEducator(false);setMedia(false);setConfirmed(false);}
  function applyDraft(draft:CurriculumDraftRecord,newIssues:string[]){
    setImportLessons([]);setImportKey("");setImportScope(null);setSelected(draft);setKey(draft.content_key);setVersion(String(draft.version));setTopicId(draft.topic_id);
    setEditor(JSON.stringify(draft.payload,null,2));setIssues(newIssues);clearDecision();
  }
  function newDraft(){setImportLessons([]);setImportKey("");setImportScope(null);setSelected(null);setKey("");setVersion("1");setTopicId("");setEditor(template);setIssues([]);setError("");setNotice("");clearDecision();}
  async function selectDraft(draftId:string){
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch(endpoint+"?id="+encodeURIComponent(draftId),{cache:"no-store"});
      if(!response.ok)throw new Error("Draft unavailable.");
      const data=await response.json();applyDraft(data.draft,data.issues);
    }catch{setError("Could not load this draft.");}finally{setBusy(false);}
  }
  async function readPack(file:File|undefined){
    setImportLessons([]);setImportKey("");setError("");setNotice("");
    if(!file)return;
    if(!importable||file.size>MAX_PRIVATE_DRAFT_PACK_BYTES){setError("Choose a new empty draft and a JSON file under 512 KB.");return;}
    setBusy(true);
    try{setImportLessons(parsePrivateDraftPack(await file.text()));}
    catch{setError("Could not read an unpublished educator-review JSON pack.");}
    finally{setBusy(false);}
  }
  function loadImportedLesson(){
    if(!importable||!importSelection)return;
    if(drafts.some(d=>d.content_key===importSelection.key)){
      setError("This content key already exists. Open its existing draft or use the explicit new-version workflow.");return;
    }
    setImportScope({grade:importSelection.grade,subject:importSelection.subject});
    setKey(importSelection.key);setVersion("1");setTopicId("");setEditor(JSON.stringify(importSelection.payload,null,2));
    setImportLessons([]);setImportKey("");setIssues([]);clearDecision();setError("");
    setNotice("Lesson loaded into the editor only. Choose its matching topic and save explicitly. No material has been uploaded or published.");
  }
  const immutable=selected?.status==="published"||selected?.status==="retired";
  const dirty=!selected||editor.trim()!==JSON.stringify(selected.payload,null,2).trim()||topicId!==selected.topic_id;
  async function send(action:"save"|"review"|"publish"|"retire"){
    if(busy)return;
    if(action!=="save"&&(!selected||dirty)){setError("Save the exact current revision before continuing.");return;}
    let request:object;
    if(action==="save"){
      if(importScope&&!visibleTopics.some(t=>t.id===topicId)){setError("Choose a topic in the imported lesson’s grade and subject.");return;}
      let payload:unknown;
      try{payload=JSON.parse(editor);}catch{setError("Fix the JSON formatting before saving.");return;}
      request={action,id:selected?.id??null,expectedRevision:selected?.revision??0,contentKey:key,version:Number(version),topicId,payload};
    }else request={action,id:selected!.id,expectedRevision:selected!.revision,password,note,educatorReviewed:educator,mediaReviewed:media,confirm:confirmed};
    setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(request)});
      const result=await response.json().catch(()=>({}));
      if(!response.ok){
        if(Array.isArray(result.issues))setIssues(result.issues);
        setError(result.error||"The publication action failed. Please retry.");return;
      }
      if(result.draft)applyDraft(result.draft,result.issues??[]);
      else if(selected)await selectDraft(selected.id);
      await loadList();
      setNotice(action==="save"?"Draft saved. Nothing was published.":action==="review"?"Exact revision reviewed. Publishing is still separate.":action==="publish"?"Reviewed version published.": "Version retired; historical learning records retained.");
    }catch{setError("Publication service unavailable. Please reload before retrying.");}
    finally{setPassword("");setConfirmed(false);setBusy(false);}
  }

  return (
    <main className="p-4 md:p-7 space-y-5 min-w-0 max-w-5xl">
      <header className="space-y-2">
        <h1 className="font-heading text-h1 text-deep-purple">Draft &amp; Publish Curriculum</h1>
        <p className="font-body text-body text-ink-soft">Save unfinished material privately, review the exact revision, then explicitly publish. Published content is immutable; retirement preserves history.</p>
      </header>
      {error&&<FeedbackBanner variant="try_again" message={error}/>}
      {notice&&<FeedbackBanner variant="correct" message={notice}/>}
      {unavailable&&<Button variant="secondary" onClick={()=>loadList().then(()=>{setUnavailable(false);setError("");}).catch(()=>setError("Still unavailable."))}>Try Again</Button>}
      <Card variant="paper" isParentMode className="space-y-3">
        <h2 className="font-heading text-h2">Drafts</h2>
        <label htmlFor="publication-draft-select" className="font-body text-body font-bold">Open an existing draft or version</label>
        <select id="publication-draft-select" className={field} value={selected?.id??""} disabled={busy} onChange={e=>e.target.value?void selectDraft(e.target.value):newDraft()}>
          <option value="">New draft</option>
          {drafts.map(d=><option key={d.id} value={d.id}>{d.content_key} · v{d.version} r{d.revision} · {d.status}</option>)}
        </select>
        <Button variant="secondary" onClick={newDraft} disabled={busy}>New Draft</Button>
        {selected&&<StatusBadge tone={selected.status==="published"?"success":"warning"}>{selected.status} · v{selected.version}, revision {selected.revision}</StatusBadge>}
      </Card>
      {importable&&<Card variant="paper" isParentMode className="space-y-3">
        <h2 className="font-heading text-h2">Load a private educator draft pack</h2>
        <p className="font-body text-body text-ink-soft">Choose a local draft-only JSON file. It stays in this browser until you explicitly save one selected lesson. Review and publication remain separate; no video or review approval is imported.</p>
        <label htmlFor="private-draft-file" className="font-body text-body font-bold">Private draft pack (.json)</label>
        <input id="private-draft-file" type="file" accept=".json,application/json" disabled={busy||unavailable} className={field} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";void readPack(f);}}/>
        {importLessons.length>0&&<>
          <label htmlFor="private-draft-lesson" className="font-body text-body font-bold">Choose one draft lesson</label>
          <select id="private-draft-lesson" className={field} value={importKey} disabled={busy} onChange={e=>setImportKey(e.target.value)}>
            <option value="">Select a lesson</option>
            {importLessons.map(l=><option key={l.key} value={l.key}>{l.grade} · {l.subject} · {l.title}</option>)}
          </select>
          <Button variant="secondary" onClick={loadImportedLesson} disabled={busy||!importSelection}>Load Lesson Into New Draft</Button>
          <Button variant="secondary" onClick={()=>{setImportLessons([]);setImportKey("");}}>Clear Local Pack</Button>
        </>}
      </Card>}
      <Card variant="paper" isParentMode className="space-y-3">
        <h2 className="font-heading text-h2">Lesson payload</h2>
        <p className="font-body text-body text-ink-soft">Keep real answer keys private. Drafts can be incomplete, but review requires at least five practice and five assignment questions, objectives, and two human-reviewed videos.</p>
        <label htmlFor="publication-key" className="font-body text-body font-bold">Stable content key</label>
        <input id="publication-key" className={field} value={key} disabled={busy||Boolean(selected)} placeholder="grade-1-math-counting" onChange={e=>setKey(e.target.value)}/>
        <label htmlFor="publication-version" className="font-body text-body font-bold">Version number</label>
        <input id="publication-version" type="number" min={1} max={1000} className={field} value={version} disabled={busy||Boolean(selected)} onChange={e=>setVersion(e.target.value)}/>
        {importScope&&<p className="font-body text-body text-ink-soft">Use a matching {importScope.grade} · {importScope.subject} topic; check lesson order and prerequisites before saving. Imported pack version is not a published lesson version.</p>}
        <label htmlFor="publication-topic" className="font-body text-body font-bold">Curriculum topic</label>
        <select id="publication-topic" className={field} value={topicId} disabled={busy||immutable} onChange={e=>setTopicId(e.target.value)}>
          <option value="">Choose topic</option>
          {visibleTopics.map(t=><option key={t.id} value={t.id}>{t.grade} · {t.subject} · {t.title}</option>)}
        </select>
        <label htmlFor="publication-json" className="font-body text-body font-bold">Lesson draft JSON</label>
        <textarea id="publication-json" value={editor} onChange={e=>setEditor(e.target.value)} disabled={busy||immutable} spellCheck={false} className={field+" min-h-[360px] font-mono text-base resize-y"} />
        {!immutable&&<Button variant="primary" disabled={busy||unavailable||!topicId||!key} onClick={()=>void send("save")}>Save Draft Revision</Button>}
        {issues.length>0&&<div role="status" className="space-y-2"><h3 className="font-heading text-h2">Review blockers</h3><ul className="list-disc pl-6 font-body text-body space-y-1">{issues.map((issue,i)=><li key={i}>{issue}</li>)}</ul></div>}
      </Card>
      {selected&&selected.status!=="retired"&&<Card variant="paper" isParentMode className="space-y-4">
        <h2 className="font-heading text-h2">Review and publication controls</h2>
        {dirty&&!immutable&&<p className="text-body font-body text-ink-soft">Save the edited revision before review.</p>}
        {selected.status==="draft"&&<>
          <label className="flex gap-3 min-h-[48px] items-start font-body text-body"><input type="checkbox" checked={educator} onChange={e=>setEducator(e.target.checked)} className="w-6 h-6 accent-ink"/><span>I confirm educator curriculum, grading and accessibility review.</span></label>
          <label className="flex gap-3 min-h-[48px] items-start font-body text-body"><input type="checkbox" checked={media} onChange={e=>setMedia(e.target.checked)} className="w-6 h-6 accent-ink"/><span>I confirm actual primary and backup video playback and safety review.</span></label>
        </>}
        {(selected.status==="draft"||selected.status==="published")&&<>
          <label htmlFor="publication-note" className="font-body text-body font-bold">{selected.status==="published"?"Retirement reason":"Review evidence and notes"}</label>
          <textarea id="publication-note" className={field} rows={3} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} />
        </>}
        {(selected.status==="reviewed"||selected.status==="published")&&<label className="flex items-start gap-3 min-h-[48px] font-body text-body"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="w-6 h-6 accent-ink"/><span>{selected.status==="reviewed"?"I explicitly confirm publishing this exact reviewed revision.":"I explicitly confirm retirement. No lesson history will be deleted."}</span></label>}
        <label htmlFor="publication-password" className="font-body text-body font-bold">Admin account password</label>
        <input id="publication-password" type="password" className={field} autoComplete="off" maxLength={MAX_PASSWORD_LENGTH} disabled={busy} value={password} onChange={e=>setPassword(e.target.value)} />
        {selected.status==="draft"&&<Button variant="primary" disabled={busy||dirty||issues.length>0||!educator||!media||note.trim().length<8||!password} onClick={()=>void send("review")}>Approve Exact Revision</Button>}
        {selected.status==="reviewed"&&<Button variant="primary" disabled={busy||dirty||!confirmed||!password} onClick={()=>void send("publish")}>Publish Reviewed Version</Button>}
        {selected.status==="published"&&<Button variant="secondary" disabled={busy||!confirmed||note.trim().length<8||!password} onClick={()=>void send("retire")}>Retire Published Version</Button>}
      </Card>}
    </main>
  );
}
