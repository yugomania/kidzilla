"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ParentDashboardView from "@/components/ParentDashboardView";
import { createClient,completeRestrictedLearnerHandoff } from "@/lib/supabase/client";
import {
  fetchParentDashboardData,
  type DashboardChildData,
} from "@/modules/analytics";
import {
  assertConsentGranted,
  checkParentCurrentConsent,
  type CreateChildInput,
} from "@/modules/identity";
import type { GradeLevel, SubjectCode } from "@/types/database.types";

function formatGrade(level: GradeLevel): string {
  return level.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function ParentDashboardPage() {
  const router = useRouter();
  const [parentId, setParentId] = useState<string | null>(null);
  const [parentEmail, setParentEmail] = useState<string>("");
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [hasConsent, setHasConsent] = useState<boolean>(false);
  const [consentVersion, setConsentVersion] = useState<string | null>(null);
  const [parentTimezone, setParentTimezone] = useState<string>("Africa/Lagos");
  const [childrenData, setChildrenData] = useState<DashboardChildData[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dashboardUnavailable, setDashboardUnavailable] = useState(false);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setDashboardUnavailable(false);
    setErrorMsg(null);
    try {
      const supabase = createClient();

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setParentId(user.id);
      setParentEmail(user.email ?? "");

      const [{ data: parentRow }, consentEval, dashboard] = await Promise.all([
        supabase.from("parents").select("role").eq("id", user.id).maybeSingle(),
        checkParentCurrentConsent(supabase, user.id),
        fetchParentDashboardData({
          supabase,
          parentId: user.id,
        }),
      ]);

      setIsAdmin(parentRow?.role === "admin");
      setHasConsent(consentEval.hasCurrentConsent);
      setConsentVersion(consentEval.latestRecordedVersion);
      setParentTimezone(dashboard.parentTimezone);
      setChildrenData(dashboard.children);

      setSelectedChildId((prev) => {
        if (dashboard.children.length === 0) return "";
        return dashboard.children.some((c) => c.childId === prev)
          ? prev
          : dashboard.children[0].childId;
      });
    } catch {
      setDashboardUnavailable(true);
      setErrorMsg("Unable to load your dashboard right now. Your saved progress has not been reset. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleSaveChild = async (
    editingChildId: string | null,
    data: Omit<CreateChildInput, "parentId"> & {
      englishLevel: GradeLevel;
      mathLevel: GradeLevel;
    }
  ) => {
    assertConsentGranted(hasConsent);

    if (!parentId) {
      router.replace("/auth/login");
      return;
    }

    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const supabase = createClient();
      let targetChildId = editingChildId;

      if (editingChildId) {
        const { error: updateErr } = await supabase
          .from("children")
          .update({
            first_name: data.firstName,
            avatar: data.avatar,
            grade_level: data.gradeLevel,
            daily_time_limit_minutes: data.dailyTimeLimitMinutes,
          })
          .eq("id", editingChildId)
          .eq("parent_id", parentId);

        if (updateErr) {
          throw new Error(updateErr.message);
        }
      } else {
        const { data: insertedChild, error: insertErr } = await supabase
          .from("children")
          .insert({
            parent_id: parentId,
            first_name: data.firstName,
            avatar: data.avatar,
            grade_level: data.gradeLevel,
            daily_time_limit_minutes: data.dailyTimeLimitMinutes,
          })
          .select("id")
          .single();

        if (insertErr || !insertedChild) {
          throw new Error(insertErr?.message ?? "Could not create child profile.");
        }

        targetChildId = insertedChild.id as string;
      }

      if (targetChildId) {
        const { error: levelsErr } = await supabase.from("child_subject_levels").upsert(
          [
            {
              child_id: targetChildId,
              subject_code: "english",
              working_level: data.englishLevel,
              source: "parent",
            },
            {
              child_id: targetChildId,
              subject_code: "mathematics",
              working_level: data.mathLevel,
              source: "parent",
            },
          ],
          { onConflict: "child_id,subject_code" }
        );

        if (levelsErr) {
          throw new Error(levelsErr.message);
        }
      }

      setNoticeMsg(
        editingChildId
          ? `Updated ${data.firstName}'s profile.`
          : `Added ${data.firstName}'s profile.`
      );
      await loadDashboard();
    } finally {
      setIsWorking(false);
    }
  };

  const handleEnterChildMode = async (childId: string) => {
    setIsWorking(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/family/enter-child-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ childId }),
      });
      if (!res.ok) {
        setErrorMsg("Could not enter Child Mode. Please try again.");
        return;
      }
      const entered=await res.json().catch(()=>null);
      if(entered?.restricted===true){await completeRestrictedLearnerHandoff("/child/home");return;}
      router.push("/child/home");
    } catch {
      setErrorMsg("Unable to enter Child Mode right now.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleOpenLessonForChild = async (childId: string, lessonId: string) => {
    setIsWorking(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/family/enter-child-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ childId }),
      });
      if (!res.ok) {
        setErrorMsg("Could not switch into Child Mode for practice.");
        return;
      }
      const entered=await res.json().catch(()=>null);
      if(entered?.restricted===true){await completeRestrictedLearnerHandoff(`/child/lesson/${lessonId}`);return;}
      router.push(`/child/lesson/${lessonId}`);
    } catch {
      setErrorMsg("Unable to open lesson right now.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleProposalAction = async (proposalId: string, action: "accept" | "dismiss") => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/family/proposals/${encodeURIComponent(proposalId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to update proposal.");
      } else {
        setNoticeMsg(
          action === "accept"
            ? `Working level updated to ${formatGrade(json.workingLevel)} (assessment).`
            : "Proposal dismissed. We will not suggest this same change again for 14 days."
        );
        await loadDashboard();
      }
    } catch {
      setErrorMsg("Unable to process proposal.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleManualWorkingLevel = async (
    childId: string,
    subjectCode: SubjectCode,
    workingLevel: GradeLevel
  ) => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/family/working-level", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ childId, subjectCode, workingLevel }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to update working level.");
      } else {
        setNoticeMsg(
          `Updated ${subjectCode === "mathematics" ? "Mathematics" : "English"} working level to ${formatGrade(
            workingLevel
          )}.`
        );
        await loadDashboard();
      }
    } catch {
      setErrorMsg("Unable to save working level.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleSaveSettings = async (payload: {
    timezone: string;
    childId?: string;
    dailyTimeLimitMinutes?: number;
  }) => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const body: {
        timezone: string;
        childLimits?: Array<{ childId: string; dailyTimeLimitMinutes: number }>;
      } = { timezone: payload.timezone };

      if (payload.childId && typeof payload.dailyTimeLimitMinutes === "number") {
        body.childLimits = [
          {
            childId: payload.childId,
            dailyTimeLimitMinutes: payload.dailyTimeLimitMinutes,
          },
        ];
      }

      const res = await fetch("/api/family/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to update settings.");
      } else {
        setNoticeMsg(json.projectionsRebuilt ? "Settings saved and daily summaries updated for your time zone." : "Settings saved.");
        await loadDashboard();
      }
    } catch {
      setErrorMsg("Unable to save settings.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleDeleteChild = async (childId: string, confirmName: string, password: string): Promise<{ ok: boolean; error?: string }> => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/family/children/${encodeURIComponent(childId)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmName, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        return { ok: false, error: json.error ?? "Could not delete child profile." };
      }
      setNoticeMsg("Child profile and learning data permanently deleted.");
      setSelectedChildId("");
      await loadDashboard();
      return { ok: true };
    } catch {
      return { ok: false, error: "Failed to delete child profile." };
    } finally {
      setIsWorking(false);
    }
  };

  const handleAdminRebuildProjections = async () => {
    setIsWorking(true);
    setNoticeMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/projections/rebuild", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to rebuild summaries.");
      } else {
        setNoticeMsg(
          `Rebuilt summaries for ${json.childrenProcessed} child(ren) (${json.dailyRowsUpserted} daily, ${json.objectiveRowsUpserted} objective).`
        );
        await loadDashboard();
      }
    } catch {
      setErrorMsg("Unable to trigger projection rebuild.");
    } finally {
      setIsWorking(false);
    }
  };

  const handleLogout = async () => {
    setIsWorking(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.replace("/auth/login");
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div data-public-site>
      <ParentDashboardView
        parentEmail={parentEmail}
        parentTimezone={parentTimezone}
        isAdmin={isAdmin}
        hasConsent={hasConsent}
        consentVersion={consentVersion}
        childrenData={childrenData}
        selectedChildId={selectedChildId}
        onSelectChild={setSelectedChildId}
        isLoading={isLoading}
        dashboardUnavailable={dashboardUnavailable}
        isWorking={isWorking}
        noticeMsg={noticeMsg}
        errorMsg={errorMsg}
        onRetry={() => void loadDashboard()}
        onSaveChild={handleSaveChild}
        onEnterChildMode={handleEnterChildMode}
        onOpenLessonForChild={handleOpenLessonForChild}
        onProposalAction={handleProposalAction}
        onManualWorkingLevel={handleManualWorkingLevel}
        onSaveSettings={handleSaveSettings}
        onDeleteChild={handleDeleteChild}
        onAdminRebuildProjections={handleAdminRebuildProjections}
        onLogout={handleLogout}
      />
    </div>
  );
}
