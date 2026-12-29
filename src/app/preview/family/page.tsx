"use client";

import React, { useState } from "react";
import styles from "@/app/onboarding/onboarding.module.css";
import ChildFormModal from "@/components/ChildFormModal";
import ParentGateModal from "@/components/ParentGateModal";
import { ButtonLink, AVATAR_PALETTE_OPTIONS, Button, Card, FeedbackBanner } from "@/components/design";
import { LockIcon, PlayIcon, PlusIcon } from "@/components/icons";
import type { ChildProfile } from "@/modules/identity";
import { PREVIEW_CHILDREN, PREVIEW_PARENT } from "../fixtures";

export default function PreviewFamilyPage() {
  const [childrenList, setChildrenList] = useState<ChildProfile[]>(PREVIEW_CHILDREN);
  const [consented, setConsented] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingChild, setEditingChild] = useState<ChildProfile | null>(null);
  const [isGateOpen, setIsGateOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className={styles.shell}>
      <div className="w-full max-w-[1100px] mx-auto p-4 sm:p-6 space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-heading text-h1 text-ink">Family Hub & Consent Preview</h1>
            <p className="font-body text-body text-ink-soft">
              Parent account: {PREVIEW_PARENT.email} · Synthetic data only
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/preview/parent-dashboard" variant="secondary">Parent Dashboard</ButtonLink>
            <Button
              variant="secondary"
              icon={<LockIcon size={18} />}
              onClick={() => setIsGateOpen(true)}
            >
              Test Parent Gate
            </Button>
          </div>
        </header>

        {notice && <FeedbackBanner variant="correct" message={notice} />}

        <Card variant="paper" isParentMode className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-h2 text-ink">Parental Consent Status</h2>
              <p className="font-body text-body text-ink-soft">
                Version <code>{PREVIEW_PARENT.consentVersion}</code> (placeholder until pilot legal review)
              </p>
            </div>
            <Button variant={consented ? "secondary" : "primary"} onClick={() => setConsented(!consented)}>
              {consented ? "Simulate Unconsented State" : "Grant Preview Consent"}
            </Button>
          </div>
          {!consented && (
            <FeedbackBanner
              variant="try_again"
              message="Child creation is blocked until verifiable parental consent is recorded."
            />
          )}
        </Card>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-h2 text-ink">Learners ({childrenList.length})</h2>
            <Button
              variant="primary"
              disabled={!consented}
              icon={<PlusIcon size={20} />}
              onClick={() => {
                setEditingChild(null);
                setIsModalOpen(true);
              }}
            >
              Add Child Profile
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {childrenList.map((child) => {
              const avatarOpt =
                AVATAR_PALETTE_OPTIONS.find((a) => a.id === child.avatar) ?? AVATAR_PALETTE_OPTIONS[0];
              return (
                <Card key={child.id} variant="paper" isParentMode className="space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-md bg-sun-tint border-2 border-ink flex items-center justify-center shrink-0">
                      {avatarOpt.svg(true)}
                    </div>
                    <div>
                      <h3 className="font-heading text-h2 text-ink">{child.firstName}</h3>
                      <p className="font-body text-caption text-ink-soft">
                        School: {child.gradeLevel.replace("_", " ")} · Limit: {child.dailyTimeLimitMinutes} min/day
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-caption font-heading">
                    <span className="px-2.5 py-1 rounded-full bg-coral-tint border-2 border-ink">
                      Maths: {child.mathLevel.replace("_", " ")}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-teal-tint border-2 border-ink">
                      English: {child.englishLevel.replace("_", " ")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <ButtonLink
                      href="/preview/child-home"
                      variant="primary"
                      icon={<PlayIcon size={18} />}
                      className={["flex-1", "w-full"].filter(Boolean).join(" ")}
                    >
                      Enter Child Mode
                    </ButtonLink>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setEditingChild(child);
                        setIsModalOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>

        <ChildFormModal
          isOpen={isModalOpen}
          initialChild={editingChild}
          onClose={() => setIsModalOpen(false)}
          onSave={(data) => {
            if (editingChild) {
              setChildrenList((prev) =>
                prev.map((c) => (c.id === editingChild.id ? { ...c, ...data } : c))
              );
              setNotice(`Updated preview profile for ${data.firstName}.`);
            } else {
              setChildrenList((prev) => [
                ...prev,
                {
                  ...data,
                  id: `preview-child-${Date.now()}`,
                  parentId: PREVIEW_PARENT.id,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ]);
              setNotice(`Added preview profile for ${data.firstName} (local state only).`);
            }
          }}
        />

        <ParentGateModal
          isOpen={isGateOpen}
          previewOnly
          onCancel={() => setIsGateOpen(false)}
          onSuccess={() => {
            setIsGateOpen(false);
            setNotice("Parent gate unlocked successfully.");
          }}
        />
      </div>
    </div>
  );
}
