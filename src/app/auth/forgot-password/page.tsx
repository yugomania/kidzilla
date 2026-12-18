"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import styles from "../auth.module.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const { error: resetError } = await createClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin + "/auth/recovery",
      });
      if (resetError && (resetError.status === 429 || resetError.status === 0 || (resetError.status ?? 0) >= 500)) {
        setError("Unable to send a request right now. Please try again later.");
      } else { setSent(true); }
    } catch { setError("Unable to connect. Please try again."); }
    finally { setBusy(false); }
  }
  return (
    <main className={styles.panel}>
      <Link href="/auth/login" className="underline focus-ring">Back to parent login</Link>
      <h1 className="font-heading text-h1">Reset your password</h1>
      <div className={styles.formCard}>
        {sent ? <p role="status">If an account exists for that email, a reset link will arrive shortly. Open it in this browser and check your spam folder if needed.</p> :
          <form onSubmit={submit} className="space-y-4">
            <p>Enter the email address associated with your parent account.</p>
            <label htmlFor="recovery-email">Parent email</label>
            <input id="recovery-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} className={styles.field}/>
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={busy} className={styles.action + " min-h-[56px] font-heading"}>{busy ? "Sending..." : "Send reset link"}</button>
          </form>}
      </div>
    </main>
  );
}
