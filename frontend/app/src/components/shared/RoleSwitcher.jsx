"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Sparkles, UserCheck, RotateCcw, BadgeCheck } from "lucide-react";

export default function RoleSwitcher({ health, onResetDemo, resetting = false }) {
  const pathname = usePathname();
  const isAgency = pathname?.startsWith("/dashboard/agency") || pathname === "/";
  const isCreator = pathname?.startsWith("/dashboard/creator");
  const isBrand = pathname?.startsWith("/dashboard/brand");

  const geminiReady = Boolean(health?.providers?.gemini_configured);
  const openaiReady = Boolean(health?.providers?.openai_configured);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/20">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-white">CampaignOS</span>
              <span className="rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-300 ring-1 ring-indigo-500/30">
                MVP
              </span>
            </div>
            <p className="text-xs text-slate-400">Campaign &amp; Talent Operating System</p>
          </div>
        </div>

        {/* Role Switcher (Agency vs Creator — no login) */}
        <nav
          aria-label="Comutator Rol"
          className="inline-flex items-center rounded-xl border border-slate-800 bg-slate-900/90 p-1"
        >
          <Link
            href="/dashboard/agency"
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
              isAgency
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Building2 className="h-4 w-4" />
            Agenție
          </Link>
          <Link
            href="/dashboard/creator"
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
              isCreator
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <UserCheck className="h-4 w-4" />
            Creator
          </Link>
          <Link
            href="/dashboard/brand"
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
              isBrand
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <BadgeCheck className="h-4 w-4" />
            Brand
          </Link>
        </nav>

        {/* Provider Status + Demo Reset */}
        <div className="flex items-center gap-2.5">
          {health ? (
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-xs text-slate-300 md:flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  geminiReady || openaiReady ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <span>
                AI:{" "}
                {geminiReady && openaiReady
                  ? "Gemini + OpenAI"
                  : geminiReady
                  ? "Gemini"
                  : openaiReady
                  ? "OpenAI"
                  : "Fallback"}
              </span>
            </div>
          ) : null}

          {onResetDemo ? (
            <button
              type="button"
              onClick={onResetDemo}
              disabled={resetting}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              title="Resetează baza de date la scenariul demo curat"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`} />
              Reset Demo
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
