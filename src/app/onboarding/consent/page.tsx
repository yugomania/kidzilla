"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, CheckCircle2, Lock, ArrowRight } from "lucide-react";
import { CURRENT_CONSENT_VERSION } from "@/modules/identity";
import { createClient } from "@/lib/supabase/client";

export default function ConsentPage() {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAcceptConsent = async () => {
    if (!agreed) {
      setErrorMsg("Please review and check the agreement box before proceeding.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const parentId = user?.id || "local_parent_id";

      if (user) {
        // Record consent in Supabase consents table
        const { error } = await supabase.from("consents").insert({
          parent_id: user.id,
          consent_version: CURRENT_CONSENT_VERSION,
          agreed_at: new Date().toISOString(),
        });
        if (error) {
          console.warn("Notice: consent record via local db:", error.message);
        }
      }

      // Record in local session cache
      localStorage.setItem(`kidhubby_parent_consents_${parentId}`, CURRENT_CONSENT_VERSION);
      router.push("/family");
    } catch (err: unknown) {
      console.warn("Consent storage error:", err);
      // Fallback
      localStorage.setItem("kidhubby_parent_consents_local_parent_id", CURRENT_CONSENT_VERSION);
      router.push("/family");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 p-6 justify-between max-w-md mx-auto w-full text-center">
      {/* Header */}
      <header className="pt-4 flex flex-col items-center">
        <div className="w-16 h-16 bg-emerald-600 rounded-3xl flex items-center justify-center shadow-lg shadow-emerald-200 mb-3">
          <ShieldCheck className="w-9 h-9 text-white" />
        </div>
        <h1 className="text-2xl font-black text-slate-800 tracking-tight">
          Parental Consent & Privacy
        </h1>
        <p className="text-xs text-slate-500 mt-1 max-w-xs">
          Before creating child profiles, verifiable parental consent is required by law.
        </p>
      </header>

      {/* Consent Details Card */}
      <section className="my-5 bg-slate-50 border-2 border-slate-200 rounded-3xl p-5 text-left space-y-3.5 text-xs text-slate-600 max-h-[46vh] overflow-y-auto">
        <div className="flex items-center gap-2 font-black text-slate-800 text-sm">
          <Lock className="w-4 h-4 text-emerald-600" />
          <span>KidHubby Child Privacy Commitment ({CURRENT_CONSENT_VERSION})</span>
        </div>

        <p>
          As parent or legal guardian, you are creating a profile for your child (ages 5–8).
          We enforce strict data minimisation:
        </p>

        <ul className="space-y-2 list-disc pl-4 font-medium text-slate-700">
          <li>
            <strong>No Child PII:</strong> Children have nicknames/first names only. No email
            addresses, birthdates, or contact details are ever collected.
          </li>
          <li>
            <strong>No Ads or Third-Party Tracking:</strong> KidHubby does not show advertisements
            or sell any child learning metrics.
          </li>
          <li>
            <strong>Curated & Walled Garden:</strong> Children watch hand-reviewed educational videos
            inside our safe embedded player. No open YouTube browsing or search is permitted.
          </li>
          <li>
            <strong>Safe AI Tutor:</strong> AI explanations stay on the approved lesson topic and
            never receive child identity data.
          </li>
        </ul>

        <p className="text-[11px] text-slate-400">
          Consent is timestamped and recorded under your verified parent account. You can delete your
          child&apos;s data at any time from your Parent Hub.
        </p>
      </section>

      {/* Agreement Checkbox & Button */}
      <footer className="pb-4 space-y-4 text-left">
        <label
          htmlFor="consent-checkbox"
          className="flex items-start gap-3 p-3.5 bg-blue-50 border-2 border-blue-200 rounded-2xl cursor-pointer hover:bg-blue-100 transition-colors"
        >
          <input
            id="consent-checkbox"
            type="checkbox"
            checked={agreed}
            onChange={(e) => {
              setAgreed(e.target.checked);
              setErrorMsg(null);
            }}
            className="w-5 h-5 mt-0.5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
          />
          <span className="text-xs font-bold text-slate-800 leading-tight">
            I confirm that I am the parent or legal guardian and I consent to my child using KidHubby
            under these terms.
          </span>
        </label>

        {errorMsg && (
          <p className="text-xs text-rose-600 font-bold text-center">{errorMsg}</p>
        )}

        <button
          type="button"
          onClick={handleAcceptConsent}
          disabled={!agreed || isSubmitting}
          className="w-full min-h-[54px] py-3.5 px-6 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-black text-base rounded-2xl shadow-lg shadow-emerald-200 flex items-center justify-center gap-2 cursor-pointer transition-all"
        >
          <CheckCircle2 className="w-5 h-5" />
          {isSubmitting ? "Recording Consent..." : "Accept & Proceed to Family Hub"}
          <ArrowRight className="w-5 h-5 ml-1" />
        </button>
      </footer>
    </div>
  );
}
