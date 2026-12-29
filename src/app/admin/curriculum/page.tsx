"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminCurriculumView from "@/components/AdminCurriculumView";
import type { CurriculumReadiness } from "@/modules/curriculum";

export default function AdminCurriculumPage() {
  const router = useRouter();
  const [data, setData] = useState<CurriculumReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError(null); setData(null);
    try {
      const response = await fetch("/api/admin/curriculum", { cache: "no-store" });
      if (response.status === 401) { router.replace("/auth/login"); return; }
      if (response.status === 403) { router.replace("/family"); return; }
      if (!response.ok) throw new Error("Unable to read curriculum.");
      setData(await response.json() as CurriculumReadiness);
    } catch { setError("The report could not be loaded. Check your connection and try again."); }
    finally { setLoading(false); }
  }, [router]);
  useEffect(() => { void load(); }, [load]);

  return <AdminCurriculumView data={data} loading={loading} error={error} onReload={() => void load()}
    contentHref={lesson => `/admin/content?lesson=${encodeURIComponent(lesson.id)}`}
    questionsHref={lesson => `/admin/questions?lesson=${encodeURIComponent(lesson.id)}`}
  />;
}
