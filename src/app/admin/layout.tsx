import React from "react";
import AdminNav from "@/components/AdminNav";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen w-full bg-cream text-ink flex flex-col lg:flex-row">
      <AdminNav />
      <div className="flex-1 min-w-0 w-full max-w-[1440px] mx-auto">{children}</div>
    </div>
  );
}
