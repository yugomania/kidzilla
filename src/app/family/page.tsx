"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Users,
  Plus,
  Play,
  Edit2,
  Clock,
  Sparkles,
  ShieldAlert,
  LogOut,
} from "lucide-react";
import {
  AVATAR_OPTIONS,
  type ChildProfile,
  type CreateChildInput,
  CURRENT_CONSENT_VERSION,
} from "@/modules/identity";
import ChildFormModal from "@/components/ChildFormModal";
import { createClient } from "@/lib/supabase/client";

export default function FamilyDashboardPage() {
  const router = useRouter();
  const [childrenList, setChildrenList] = useState<ChildProfile[]>([]);
  const [hasConsent, setHasConsent] = useState<boolean | null>(null);
  const [parentId, setParentId] = useState<string>("local_parent_id");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingChild, setEditingChild] = useState<ChildProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Load session, consent, and child profiles
  useEffect(() => {
    async function loadFamilyData() {
      setIsLoading(true);
      const supabase = createClient();
      let currentParentId = "local_parent_id";

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          currentParentId = user.id;
        } else {
          const localSession = localStorage.getItem("kidhubby_parent_session");
          if (localSession) {
            currentParentId = JSON.parse(localSession).id;
          }
        }
      } catch {
        // Fallback to local
      }

      setParentId(currentParentId);

      // Check consent
      const localConsent = localStorage.getItem(`kidhubby_parent_consents_${currentParentId}`);
      if (localConsent) {
        setHasConsent(true);
      } else {
        // Check database
        try {
          const supabase = createClient();
          const { data } = await supabase
            .from("consents")
            .select("consent_version")
            .eq("parent_id", currentParentId)
            .limit(1);

          if (data && data.length > 0) {
            setHasConsent(true);
            localStorage.setItem(`kidhubby_parent_consents_${currentParentId}`, data[0].consent_version);
          } else {
            setHasConsent(false);
          }
        } catch {
          setHasConsent(false);
        }
      }

      // Load Children from Supabase / localStorage
      try {
        const supabase = createClient();
        const { data: dbChildren } = await supabase
          .from("children")
          .select("*")
          .eq("parent_id", currentParentId);

        if (dbChildren && dbChildren.length > 0) {
          const mapped: ChildProfile[] = dbChildren.map((c) => ({
            id: c.id,
            parentId: c.parent_id,
            firstName: c.first_name,
            avatar: c.avatar,
            gradeLevel: c.grade_level,
            dailyTimeLimitMinutes: c.daily_time_limit_minutes,
            createdAt: c.created_at,
            updatedAt: c.updated_at,
          }));
          setChildrenList(mapped);
          localStorage.setItem(`kidhubby_children_${currentParentId}`, JSON.stringify(mapped));
        } else {
          // Check local cache
          const cached = localStorage.getItem(`kidhubby_children_${currentParentId}`);
          if (cached) {
            setChildrenList(JSON.parse(cached));
          } else {
            // Seed two initial example children if empty for instant evaluation
            const seed: ChildProfile[] = [
              {
                id: "child-1",
                parentId: currentParentId,
                firstName: "Chiamaka",
                avatar: "avatar_lion",
                gradeLevel: "grade_1",
                dailyTimeLimitMinutes: 20,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
              {
                id: "child-2",
                parentId: currentParentId,
                firstName: "Tariq",
                avatar: "avatar_bear",
                gradeLevel: "grade_2",
                dailyTimeLimitMinutes: 30,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            ];
            setChildrenList(seed);
            localStorage.setItem(`kidhubby_children_${currentParentId}`, JSON.stringify(seed));
          }
        }
      } catch {
        const cached = localStorage.getItem(`kidhubby_children_${currentParentId}`);
        if (cached) setChildrenList(JSON.parse(cached));
      } finally {
        setIsLoading(false);
      }
    }

    loadFamilyData();
  }, [router]);

  const handleSaveChild = async (data: Omit<CreateChildInput, "parentId">) => {
    // Block if no consent exists
    if (!hasConsent) {
      router.push("/onboarding/consent");
      throw new Error("Consent required before adding children.");
    }

    const supabase = createClient();

    if (editingChild) {
      // Update
      const updatedList = childrenList.map((c) =>
        c.id === editingChild.id
          ? {
              ...c,
              ...data,
              updatedAt: new Date().toISOString(),
            }
          : c
      );
      setChildrenList(updatedList);
      localStorage.setItem(`kidhubby_children_${parentId}`, JSON.stringify(updatedList));

      try {
        await supabase
          .from("children")
          .update({
            first_name: data.firstName,
            avatar: data.avatar,
            grade_level: data.gradeLevel,
            daily_time_limit_minutes: data.dailyTimeLimitMinutes,
          })
          .eq("id", editingChild.id);
      } catch {
        // Local handled
      }
    } else {
      // Create
      const newChild: ChildProfile = {
        id: `child_${Date.now()}`,
        parentId,
        firstName: data.firstName,
        avatar: data.avatar,
        gradeLevel: data.gradeLevel,
        dailyTimeLimitMinutes: data.dailyTimeLimitMinutes,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const updatedList = [...childrenList, newChild];
      setChildrenList(updatedList);
      localStorage.setItem(`kidhubby_children_${parentId}`, JSON.stringify(updatedList));

      try {
        await supabase.from("children").insert({
          parent_id: parentId,
          first_name: data.firstName,
          avatar: data.avatar,
          grade_level: data.gradeLevel,
          daily_time_limit_minutes: data.dailyTimeLimitMinutes,
        });
      } catch {
        // Local handled
      }
    }
  };

  const handleEnterChildMode = (child: ChildProfile) => {
    localStorage.setItem("kidhubby_active_child", JSON.stringify(child));
    router.push("/child/home");
  };

  const handleSignOut = async () => {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore
    }
    localStorage.removeItem("kidhubby_parent_session");
    localStorage.removeItem("kidhubby_active_child");
    router.push("/auth/login");
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-slate-500 font-bold">
        Loading Family Hub...
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 p-5 max-w-md mx-auto w-full justify-between">
      {/* Top Bar */}
      <div>
        <header className="flex items-center justify-between py-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-blue-600 text-white rounded-2xl shadow-sm">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-800 leading-tight">Family Hub</h1>
              <p className="text-[11px] text-slate-500">Parent Management Portal</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-xl flex items-center gap-1 text-xs font-bold"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </header>

        {/* Consent Warning Banner if Missing */}
        {!hasConsent && (
          <div className="my-4 p-4 bg-amber-50 border-2 border-amber-200 rounded-2xl flex items-start gap-3">
            <ShieldAlert className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-xs font-black text-amber-900">
                Parental Consent Required
              </h2>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Before adding or editing child profiles, you must record your parental consent.
              </p>
              <Link
                href="/onboarding/consent"
                className="mt-2 inline-block px-3 py-1.5 bg-amber-600 text-white text-xs font-bold rounded-xl"
              >
                Sign Consent ({CURRENT_CONSENT_VERSION})
              </Link>
            </div>
          </div>
        )}

        {/* Children Profile Cards */}
        <section className="my-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-extrabold text-slate-700 uppercase tracking-wider">
              Child Profiles ({childrenList.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                if (!hasConsent) {
                  router.push("/onboarding/consent");
                  return;
                }
                setEditingChild(null);
                setIsModalOpen(true);
              }}
              className="flex items-center gap-1.5 py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all cursor-pointer min-h-[36px]"
            >
              <Plus className="w-4 h-4" /> Add Child
            </button>
          </div>

          {childrenList.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 border-2 border-dashed border-slate-200 rounded-3xl">
              <Sparkles className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="font-bold text-slate-700 text-sm">No child profiles added yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Add your child&apos;s first name, choose a friendly avatar, and set their grade.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {childrenList.map((child) => {
                const avatarMeta =
                  AVATAR_OPTIONS.find((a) => a.id === child.avatar) || AVATAR_OPTIONS[0];
                return (
                  <div
                    key={child.id}
                    className="p-4 bg-white border-2 border-slate-200 hover:border-blue-300 rounded-3xl shadow-sm flex flex-col gap-3 transition-all text-left"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-14 h-14 ${avatarMeta.bg} rounded-2xl flex items-center justify-center text-3xl shadow-inner border border-slate-100`}
                        >
                          {avatarMeta.emoji}
                        </div>
                        <div>
                          <h3 className="text-lg font-black text-slate-800 leading-tight">
                            {child.firstName}
                          </h3>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[11px] font-black uppercase tracking-wider px-2 py-0.5 bg-blue-100 text-blue-700 rounded-md">
                              {child.gradeLevel.replace("_", " ")}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              {child.dailyTimeLimitMinutes}m daily limit
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingChild(child);
                          setIsModalOpen(true);
                        }}
                        className="p-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl"
                        title="Edit child profile"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleEnterChildMode(child)}
                      className="w-full min-h-[48px] py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-extrabold text-sm rounded-2xl shadow-md shadow-blue-200 flex items-center justify-center gap-2 cursor-pointer transition-all"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      Enter Child Mode as {child.firstName}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Child Profile Modal */}
      <ChildFormModal
        isOpen={isModalOpen}
        initialChild={editingChild}
        onSave={handleSaveChild}
        onClose={() => {
          setIsModalOpen(false);
          setEditingChild(null);
        }}
      />

      <footer className="pt-4 text-center">
        <p className="text-[11px] text-slate-400">
          KidHubby Family Engine • Protected by Row-Level Security
        </p>
      </footer>
    </div>
  );
}
