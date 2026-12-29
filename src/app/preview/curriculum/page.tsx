"use client";

import { useState } from "react";
import AdminCurriculumView from "@/components/AdminCurriculumView";
import AdminNav from "@/components/AdminNav";
import { Button, StatusBadge } from "@/components/design";
import { PREVIEW_CURRICULUM_READINESS, PREVIEW_EMPTY_CURRICULUM } from "./fixtures";

type PreviewMode = "populated" | "empty" | "loading" | "error";
const modes: Array<{ id: PreviewMode; label: string }> = [
  { id: "populated", label: "Populated" }, { id: "empty", label: "Empty Curriculum" },
  { id: "loading", label: "Loading" }, { id: "error", label: "Network Error" },
];

export default function PreviewCurriculumPage() {
  const [mode, setMode] = useState<PreviewMode>("populated");
  return <div className="min-h-screen w-full bg-cream text-ink flex flex-col lg:flex-row">
    <AdminNav isPreview />
    <div className="flex-1 min-w-0 w-full max-w-[1440px] mx-auto">
      <AdminCurriculumView
    data={mode === "empty" ? PREVIEW_EMPTY_CURRICULUM : mode === "populated" ? PREVIEW_CURRICULUM_READINESS : null}
    loading={mode === "loading"}
    error={mode === "error" ? "Synthetic temporary failure. Use Try Again to recover." : null}
    onReload={() => setMode("populated")}
    contentHref={() => "/preview/admin?tab=content"}
    questionsHref={() => "/preview/admin?tab=questions"}
    previewControls={<div className="bg-paper border-2 border-lavender-border rounded-md p-3 flex flex-col gap-3">
      <div className="flex flex-wrap gap-2 items-center"><StatusBadge tone="warning">Development Preview</StatusBadge>
        <span className="font-body text-caption text-ink-soft">Synthetic curriculum only · no admin API or database access</span></div>
      <div role="group" aria-label="Curriculum preview states" className="flex flex-wrap gap-2">
        {modes.map(item => <Button key={item.id} variant={mode === item.id ? "primary" : "secondary"}
          aria-pressed={mode === item.id} type="button" onClick={() => setMode(item.id)}>{item.label}</Button>)}
      </div>
    </div>}
      />
    </div>
  </div>;
}
