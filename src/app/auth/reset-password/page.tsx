"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { resetPassword } from "./actions";
import styles from "../auth.module.css";

export default function ResetPasswordPage() {
  const [password,setPassword] = useState("");
  const [confirmation,setConfirmation] = useState("");
  const [busy,setBusy] = useState(false);
  const [done,setDone] = useState(false);
  const [error,setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const result = await resetPassword(password,confirmation);
      if (result.error) setError(result.error);
      else {setDone(true);setPassword("");setConfirmation("");}
    } catch {setError("Unable to complete your request. Please try again.");}
    finally {setBusy(false);}
  }
  return <main className={styles.panel}>
    <h1 className="font-heading text-h1">Choose a new password</h1>
    <div className={styles.formCard}>
      {done ? <div role="status" className="space-y-4"><p>Your password has been updated.</p><Link href="/auth/login" className="underline focus-ring">Log in again</Link></div> :
      <form onSubmit={submit} className="space-y-4">
        <label htmlFor="new-password">New password (at least 8 characters)</label>
        <input id="new-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)} className={styles.field}/>
        <label htmlFor="confirm-password">Confirm new password</label>
        <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={confirmation} onChange={e=>setConfirmation(e.target.value)} className={styles.field}/>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy} className={styles.action+" min-h-[56px] font-heading"}>{busy?"Saving...":"Save new password"}</button>
      </form>}
    </div>
    <Link href="/auth/forgot-password" className="underline focus-ring">Request a new reset link</Link>
  </main>;
}
