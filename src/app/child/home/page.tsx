"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Lock,
  Clock,
  Sparkles,
  Calculator,
  BookOpen,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import {
  AVATAR_OPTIONS,
  type ChildProfile,
} from "@/modules/identity";
import ParentGateModal from "@/components/ParentGateModal";

export default function ChildHomePage() {
  const router = useRouter();
  const [activeChild, setActiveChild] = useState<ChildProfile | null>(null);
  const [isGateOpen, setIsGateOpen] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("kidhubby_active_child");
    if (stored) {
      try {
        setActiveChild(JSON.parse(stored));
      } catch {
        router.push("/family");
      }
    } else {
      router.push("/family");
    }
  }, [router]);

  if (!activeChild) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-slate-500 font-bold">
        Loading Child Home...
      </div>
    );
  }

  const avatarMeta =
    AVATAR_OPTIONS.find((a) => a.id === activeChild.avatar) || AVATAR_OPTIONS[0];

  const handleExitSuccess = () => {
    setIsGateOpen(false);
    localStorage.removeItem("kidhubby_active_child");
    router.push("/family");
  };

  return (
    <div className="flex flex-col flex-1 p-5 max-w-md mx-auto w-full justify-between bg-gradient-to-b from-sky-50 via-white to-amber-50 min-h-screen text-center">
      {/* Child Header Banner */}
      <div>
        <header className="flex items-center justify-between pt-2 pb-4">
          <div className="flex items-center gap-3 text-left">
            <div
              className={`w-14 h-14 ${avatarMeta.bg} rounded-3xl flex items-center justify-center text-3xl shadow-md border-2 border-white ring-2 ring-blue-200`}
            >
              {avatarMeta.emoji}
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black text-blue-600 uppercase tracking-wider">
                  Hi there,
                </span>
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <h1 className="text-2xl font-black text-slate-800 leading-tight">
                {activeChild.firstName}!
              </h1>
            </div>
          </div>

          {/* Grown-Ups Gate Exit Button */}
          <button
            type="button"
            onClick={() => setIsGateOpen(true)}
            className="flex items-center gap-1.5 py-2 px-3 bg-white hover:bg-slate-50 border-2 border-slate-200 text-slate-700 text-xs font-extrabold rounded-2xl shadow-sm transition-all min-h-[44px] cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-slate-500" />
            <span>Parents</span>
          </button>
        </header>

        {/* Daily Time & Level Badge */}
        <div className="flex items-center justify-between bg-white/80 backdrop-blur-sm border-2 border-slate-200/80 rounded-2xl px-4 py-2.5 my-3 shadow-sm text-left">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black px-2.5 py-1 bg-amber-400 text-slate-900 rounded-xl shadow-xs">
              {activeChild.gradeLevel.replace("_", " ").toUpperCase()}
            </span>
            <span className="text-xs font-bold text-slate-600">Daily Adventure</span>
          </div>
          <div className="flex items-center gap-1 text-xs font-bold text-slate-500">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            <span>{activeChild.dailyTimeLimitMinutes}m limit</span>
          </div>
        </div>

        {/* Subject Selection Tiles */}
        <section className="my-6 space-y-4">
          <h2 className="text-sm font-black text-slate-600 uppercase tracking-widest text-left">
            Pick Today&apos;s Quest
          </h2>

          {/* Mathematics Subject Card */}
          <Link
            href="/child/subject/mathematics"
            className="w-full bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 active:scale-98 text-white rounded-3xl p-5 shadow-xl shadow-blue-200 transition-all text-left flex flex-col justify-between min-h-[120px] relative overflow-hidden group block cursor-pointer"
          >
            <div className="flex items-start justify-between">
              <div className="p-3 bg-white/20 rounded-2xl backdrop-blur-xs">
                <Calculator className="w-8 h-8 text-white" />
              </div>
              <span className="text-[11px] font-black uppercase tracking-wider px-2.5 py-1 bg-white/25 rounded-full text-white">
                Math
              </span>
            </div>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <h3 className="text-xl font-black">Mathematics</h3>
                <p className="text-xs text-blue-100 font-medium">Numbers, counting & fun puzzles</p>
              </div>
              <div className="p-2.5 bg-white text-blue-600 rounded-2xl group-hover:translate-x-1 transition-transform">
                <ArrowRight className="w-5 h-5 font-bold" />
              </div>
            </div>
          </Link>

          {/* English Subject Card */}
          <Link
            href="/child/subject/english"
            className="w-full bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 active:scale-98 text-white rounded-3xl p-5 shadow-xl shadow-emerald-200 transition-all text-left flex flex-col justify-between min-h-[120px] relative overflow-hidden group block cursor-pointer"
          >
            <div className="flex items-start justify-between">
              <div className="p-3 bg-white/20 rounded-2xl backdrop-blur-xs">
                <BookOpen className="w-8 h-8 text-white" />
              </div>
              <span className="text-[11px] font-black uppercase tracking-wider px-2.5 py-1 bg-white/25 rounded-full text-white">
                Reading
              </span>
            </div>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <h3 className="text-xl font-black">English</h3>
                <p className="text-xs text-emerald-100 font-medium">Phonics, sight words & stories</p>
              </div>
              <div className="p-2.5 bg-white text-emerald-600 rounded-2xl group-hover:translate-x-1 transition-transform">
                <ArrowRight className="w-5 h-5 font-bold" />
              </div>
            </div>
          </Link>
        </section>

        {/* Milestone 2 Scope Banner */}
        <div className="p-4 bg-white/90 border border-slate-200 rounded-2xl text-xs text-slate-500 font-medium text-left flex items-start gap-2.5">
          <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <p>
            <strong>Milestone 2 Complete:</strong> Lesson player active. Tap a subject above to start a complete teaching loop with vetted video, practice, and assignment.
          </p>
        </div>
      </div>

      {/* Parent Gate Modal for Exiting */}
      <ParentGateModal
        isOpen={isGateOpen}
        onSuccess={handleExitSuccess}
        onCancel={() => setIsGateOpen(false)}
        title="Exit to Grown-Up Area"
      />

      <footer className="pb-3 text-center">
        <p className="text-[11px] text-slate-400">
          KidHubby Walled Garden • Safe & Grounded
        </p>
      </footer>
    </div>
  );
}
