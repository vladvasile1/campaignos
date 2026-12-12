"use client";

import Link from "next/link";
import { ArrowLeft, UserCheck } from "lucide-react";
import RoleSwitcher from "@/components/shared/RoleSwitcher";

export default function CreatorDashboardPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <RoleSwitcher />
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
            <UserCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-white">Dashboard Creator</h1>
          <p className="mt-2 text-sm text-slate-400">
            Ecranul Creator (Instagram OAuth Sandbox, vizualizare Creator Brief &amp; Upload Draft
            pentru Audit Multimodal) urmează să fie construit în pasul următor.
          </p>
          <Link
            href="/dashboard/agency"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            <ArrowLeft className="h-4 w-4" />
            Înapoi la Dashboard Agenție
          </Link>
        </div>
      </main>
    </div>
  );
}
