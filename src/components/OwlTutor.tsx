"use client";
import { useRef, useState } from "react";
import Mascot from "@/components/Mascot";
import { SpeakerButton } from "@/components/design";
import styles from "./OwlTutor.module.css";

export default function OwlTutor({lessonId}:{lessonId:string}) {
  const busyRef = useRef(false);
  const [busy,setBusy] = useState(false);
  const [answer,setAnswer] = useState<{reply:string;source:string;generated:boolean}|null>(null);
  const [error,setError] = useState("");
  async function ask(mode:"explain_simply"|"example") {
    if(busyRef.current) return;
    busyRef.current=true;setBusy(true);setError("");setAnswer(null);
    try {
      const res=await fetch("/api/child/tutor",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({lessonId,mode})});
      const data=await res.json();
      if(!res.ok) {setError(data.error||"Owl help is unavailable.");return;}
      setAnswer(data);
    } catch {setError("Owl help is unavailable. Try again later.");}
    finally {busyRef.current=false;setBusy(false);}
  }
  return <section className={styles.panel} aria-label="Owl lesson help">
    <div className={styles.intro}><Mascot variant="owl" className={styles.owl} sizes="100px"/><div><h2>Ask Owl</h2><p>Choose a way to learn this idea.</p></div></div>
    <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void ask("explain_simply")}>Explain simply</button><button type="button" disabled={busy} onClick={()=>void ask("example")}>Show an example</button></div>
    <div aria-live="polite">{busy&&<p>Getting lesson help…</p>}{error&&<p role="alert">{error}</p>}{answer&&<div className={styles.answer}><p>{answer.reply}</p><small>{answer.generated?"AI lesson help":"Lesson help"} · Source: {answer.source}</small><SpeakerButton label="Read Owl's explanation aloud" textToRead={answer.reply}/></div>}</div>
  </section>;
}
