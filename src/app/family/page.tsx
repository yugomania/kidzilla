"use client";

import styles from "@/app/onboarding/onboarding.module.css";
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AVATAR_PALETTE_OPTIONS,
  Button,
  Card,
  FeedbackBanner,
} from "@/components/design";
import { LockIcon, PlayIcon, PlusIcon } from "@/components/icons";
import ChildFormModal from "@/components/ChildFormModal";
import {
  assertConsentGranted,
  checkParentCurrentConsent,
  CURRENT_CONSENT_VERSION,
  defaultWorkingLevels,
  type ChildProfile,
  type CreateChildInput,
} from "@/modules/identity";
import { createClient } from "@/lib/supabase/client";
import type { GradeLevel } from "@/types/database.types";

function formatGradeLabel(grade: GradeLevel): string {
  return grade.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function FamilyDashboardPage() {
  const router = useRouter();
  const [parentId, setParentId] = useState<string | null>(null);
  const [parentEmail, setParentEmail] = useState<string>("");
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [hasConsent, setHasConsent] = useState<boolean>(false);
  const [childrenList, setChildrenList] = useState<ChildProfile[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingChild, setEditingChild] = useState<ChildProfile | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadFamilyData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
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

    // Ensure parent profile row exists and read role
    await supabase.from("parents").upsert(
      {
        id: user.id,
        email: user.email ?? "",
        role: "parent",
      },
      { onConflict: "id", ignoreDuplicates: true }
    );

    const { data: parentProfile } = await supabase
      .from("parents")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    setIsAdmin(parentProfile?.role === "admin");

    // Check current-version consent status in Postgres
    const consentEval = await checkParentCurrentConsent(supabase, user.id);
    setHasConsent(consentEval.hasCurrentConsent);

    // Fetch children belonging to this parent (RLS-enforced)
    const { data: childRows, error: childErr } = await supabase
      .from("children")
      .select("*")
      .eq("parent_id", user.id)
      .order("created_at", { ascending: true });

    if (childErr) {
      setErrorMsg(childErr.message);
      setIsLoading(false);
      return;
    }

    const childIds = (childRows ?? []).map((c) => c.id as string);
    const workingLevelsByChild = new Map<
      string,
      { english?: GradeLevel; mathematics?: GradeLevel }
    >();

    if (childIds.length > 0) {
      const { data: subjectLevelRows } = await supabase
        .from("child_subject_levels")
        .select("child_id, subject_code, working_level")
        .in("child_id", childIds);

      for (const row of subjectLevelRows ?? []) {
        const current = workingLevelsByChild.get(row.child_id as string) ?? {};
        if (row.subject_code === "english") {
          current.english = row.working_level as GradeLevel;
        } else if (row.subject_code === "mathematics") {
          current.mathematics = row.working_level as GradeLevel;
        }
        workingLevelsByChild.set(row.child_id as string, current);
      }
    }

    const mapped: ChildProfile[] = (childRows ?? []).map((c) => {
      const schoolGrade = c.grade_level as GradeLevel;
      const defaults = defaultWorkingLevels(schoolGrade);
      const storedLevels = workingLevelsByChild.get(c.id as string);

      return {
        id: c.id as string,
        parentId: c.parent_id as string,
        firstName: c.first_name as string,
        avatar: c.avatar as string,
        gradeLevel: schoolGrade,
        englishLevel: storedLevels?.english ?? defaults.english,
        mathLevel: storedLevels?.mathematics ?? defaults.mathematics,
        dailyTimeLimitMinutes: c.daily_time_limit_minutes as number,
        createdAt: c.created_at as string,
        updatedAt: c.updated_at as string,
      };
    });

    setChildrenList(mapped);
    setIsLoading(false);
  }, [router]);

  useEffect(() => {
    loadFamilyData();
  }, [loadFamilyData]);

  const handleSaveChild = async (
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

    const supabase = createClient();
    let targetChildId = editingChild?.id;

    if (editingChild) {
      const { error: updateErr } = await supabase
        .from("children")
        .update({
          first_name: data.firstName,
          avatar: data.avatar,
          grade_level: data.gradeLevel,
          daily_time_limit_minutes: data.dailyTimeLimitMinutes,
        })
        .eq("id", editingChild.id)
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

    await loadFamilyData();
  };

  const handleEnterChildMode = async (child: ChildProfile) => {
    setErrorMsg(null);
    const res = await fetch("/api/family/enter-child-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ childId: child.id }),
    });
    if (!res.ok) {
      setErrorMsg("Could not enter Child Mode. Please try again.");
      return;
    }
    router.push("/child/home");
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/auth/login");
  };

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 bg-cream font-heading text-h2 text-ink">
        Loading Family Hub...
      </div>
    );
  }

  return (
    <div className={styles.shell} data-public-site>
      <div className={styles.content}>
        {/* Top Bar */}
        <header className={styles.header}>
          <div>
            <p className={styles.step}>Kidzilla · Family Hub</p>
            <h1 className="font-heading text-h1 text-ink">Choose a learner</h1>
            <p className="font-body text-caption text-ink-soft">{parentEmail}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard">
              <Button type="button" variant="primary">
                Parent Dashboard
              </Button>
            </Link>
            {isAdmin && (
              <>
                <Link href="/admin/curriculum">
                  <Button type="button" variant="secondary">Admin Curriculum</Button>
                </Link>
                <Link href="/admin/content">
                  <Button type="button" variant="secondary">
                    Admin Content Queue
                  </Button>
                </Link>
                <Link href="/admin/questions">
                  <Button type="button" variant="secondary">
                    Admin Questions
                  </Button>
                </Link>
                <Link href="/admin/tutor">
                  <Button type="button" variant="secondary">
                    Admin Tutor Monitor
                  </Button>
                </Link>
              </>
            )}
            <Button type="button" variant="secondary" onClick={handleSignOut}>
              Log Out
            </Button>
          </div>
        </header>

        {errorMsg && <FeedbackBanner variant="try_again" message={errorMsg} />}

        {/* Consent Gate Banner */}
        {!hasConsent && (
          <Card variant="sun-tint" isParentMode className="space-y-3">
            <div className="flex items-center gap-3">
              <LockIcon size={24} className="text-ink shrink-0" />
              <h2 className="font-heading text-h2 text-ink">Parental Consent Required</h2>
            </div>
            <p className="font-body text-body text-ink">
              Adding children is locked until you accept the parental consent form (
              {CURRENT_CONSENT_VERSION}).
            </p>
            <Link href="/onboarding/consent" className="block">
              <Button type="button" variant="primary" size="main" className={styles.action}>
                Review &amp; Accept Consent
              </Button>
            </Link>
          </Card>
        )}

        {/* Children Section */}
        <section aria-label="Child profiles" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-heading text-h2 text-ink">
              Children ({childrenList.length})
            </h2>

            <Button
              type="button"
              variant="primary"
              disabled={!hasConsent}
              onClick={() => {
                if (!hasConsent) {
                  router.push("/onboarding/consent");
                  return;
                }
                setEditingChild(null);
                setIsModalOpen(true);
              }}
              icon={<PlusIcon size={20} />}
            >
              Add Child
            </Button>
          </div>

          {childrenList.length === 0 ? (
            <Card variant="paper" isParentMode className={styles.card}>
              <h3 className="font-heading text-h2 text-ink">No child profiles yet</h3>
              <p className="font-body text-body text-ink-soft">
                {hasConsent
                  ? "Tap Add Child to create a profile with an avatar, school grade, and per-subject working levels."
                  : "Complete the parental consent step first to unlock child profile creation."}
              </p>
            </Card>
          ) : (
            <div className={styles.grid}>
              {childrenList.map((child) => {
                const avatarOption =
                  AVATAR_PALETTE_OPTIONS.find((a) => a.id === child.avatar) ||
                  AVATAR_PALETTE_OPTIONS[0];

                return (
                  <Card key={child.id} variant="paper" isParentMode className={styles.card}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-14 h-14 bg-sun-tint rounded-md border-2 border-ink flex items-center justify-center shrink-0">
                          {avatarOption.svg(false)}
                        </div>
                        <div className="space-y-1">
                          <h3 className="font-heading text-h2 text-ink leading-tight">
                            {child.firstName}
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            <span className="px-2.5 py-0.5 bg-sun-tint border-2 border-ink rounded-full font-heading text-caption text-ink">
                              School: {formatGradeLabel(child.gradeLevel)}
                            </span>
                            <span className="px-2.5 py-0.5 bg-teal-tint border-2 border-ink rounded-full font-heading text-caption text-ink">
                              English: {formatGradeLabel(child.englishLevel)}
                            </span>
                            <span className="px-2.5 py-0.5 bg-coral-tint border-2 border-ink rounded-full font-heading text-caption text-ink">
                              Maths: {formatGradeLabel(child.mathLevel)}
                            </span>
                          </div>
                          <p className="font-body text-caption text-ink-soft">
                            Daily time limit: {child.dailyTimeLimitMinutes} minutes
                          </p>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setEditingChild(child);
                          setIsModalOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                    </div>

                    <Button
                      type="button"
                      variant="primary"
                      size="main"
                      onClick={() => handleEnterChildMode(child)}
                      icon={<PlayIcon size={20} />}
                      className="w-full"
                    >
                      Start learning as {child.firstName}
                    </Button>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <ChildFormModal
        isOpen={isModalOpen}
        initialChild={editingChild}
        onSave={handleSaveChild}
        onClose={() => {
          setIsModalOpen(false);
          setEditingChild(null);
        }}
      />

      <footer className="pt-6 pb-2 text-center">
        <p className="font-body text-caption text-ink-soft">
          Kidzilla Family Hub • Protected by Row-Level Security
        </p>
      </footer>
    </div>
  );
}
