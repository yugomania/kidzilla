import Link from "next/link";
import { Sparkles, BookOpen, Award, ShieldCheck, Play, Users } from "lucide-react";

export default function HomePage() {
  return (
    <div className="flex flex-col flex-1 p-6 text-center justify-between">
      {/* Top Header */}
      <header className="flex flex-col items-center pt-4">
        <div className="w-20 h-20 bg-blue-600 rounded-3xl flex items-center justify-center shadow-lg shadow-blue-200 mb-4 transform hover:scale-105 transition-transform">
          <Sparkles className="w-10 h-10 text-yellow-300 animate-pulse" />
        </div>
        <h1 className="text-3xl font-extrabold text-slate-800 tracking-tight">
          KidHubby
        </h1>
        <p className="text-sm font-medium text-slate-500 mt-1 max-w-xs">
          Daily guided tutoring for children aged 5 to 8 (Grades 1 to 3)
        </p>
      </header>

      {/* Main Feature Cards */}
      <section className="my-6 space-y-4">
        <div className="bg-blue-50 border-2 border-blue-200 rounded-2xl p-4 text-left flex items-start gap-3">
          <div className="p-2.5 bg-blue-600 text-white rounded-xl">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-bold text-slate-800 text-base">Complete Teaching Loop</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Approved video → AI explanation → Practice questions → Assignment.
            </p>
          </div>
        </div>

        <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-4 text-left flex items-start gap-3">
          <div className="p-2.5 bg-amber-500 text-white rounded-xl">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-bold text-slate-800 text-base">Safe & Child-First</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Parent-managed profiles, verifiable consent, no ads, parent gate protection.
            </p>
          </div>
        </div>

        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-4 text-left flex items-start gap-3">
          <div className="p-2.5 bg-emerald-600 text-white rounded-xl">
            <Award className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-bold text-slate-800 text-base">Measurable Progress</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Track mastery, points, stars, and weekly learning milestones.
            </p>
          </div>
        </div>
      </section>

      {/* Bottom CTA Buttons */}
      <footer className="pb-4 space-y-3">
        <Link
          href="/auth/signup"
          className="w-full min-h-[56px] py-4 px-6 bg-blue-600 hover:bg-blue-700 active:scale-98 text-white text-lg font-bold rounded-2xl shadow-lg shadow-blue-300 flex items-center justify-center gap-3 transition-all cursor-pointer"
        >
          <Play className="w-6 h-6 fill-white" />
          Get Started as a Parent
        </Link>

        <Link
          href="/family"
          className="w-full min-h-[48px] py-3 px-6 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold rounded-2xl border border-slate-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          <Users className="w-4 h-4 text-slate-500" />
          Go to Family Hub
        </Link>

        <p className="text-xs text-slate-400">
          Milestone 2 Part B • Parent Onboarding, Consent & Child Mode Active
        </p>
      </footer>
    </div>
  );
}
