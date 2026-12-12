"use client";

import { useState } from "react";
import {
  Target,
  Users,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Check,
  Eye,
  TrendingUp,
  FileText,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import StateBadge from "@/components/shared/StateBadge";

function CopyBox({ label, text }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-300 transition hover:border-slate-600 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              Copiat
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copiază
            </>
          )}
        </button>
      </div>
      <p className="whitespace-pre-wrap text-sm text-slate-200">{text || "—"}</p>
    </div>
  );
}

export default function BriefDualSummary({ campaign }) {
  const [showRawBrief, setShowRawBrief] = useState(false);

  if (!campaign) return null;

  const agency_brief = campaign.agency_brief || {};
  const creator_brief = campaign.creator_brief || {};

  return (
    <section className="space-y-5">
      {/* Campaign Metadata Header */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-lg bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-500/30">
                {campaign.brand_name}
              </span>
              <StateBadge value={campaign.status} />
              <span className="text-xs text-slate-500">slug: {campaign.slug}</span>
            </div>
            <h2 className="mt-2 text-xl font-bold text-white">{campaign.title}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Buget Creatori</div>
              <div className="text-base font-bold text-emerald-400">
                {Number(campaign.budget_eur || 0).toLocaleString("ro-RO")} EUR
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Deadline</div>
              <div className="text-base font-bold text-white">{campaign.deadline_date || "—"}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Dual Summary Side-by-Side */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* 1. AGENCY BRIEF */}
        <article className="flex flex-col rounded-2xl border border-indigo-500/25 bg-slate-900/70 p-6">
          <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                <Target className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Agency Brief</h3>
                <p className="text-xs text-slate-400">
                  Strategie internă &amp; criterii de matching în 2 etape
                </p>
              </div>
            </div>
            <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
              agency_brief
            </span>
          </div>

          {/* Stage 1 Deterministic Thresholds */}
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Eye className="h-3.5 w-3.5 text-indigo-400" />
                Prag min. views
              </div>
              <div className="mt-1 text-lg font-bold text-white">
                {Number(agency_brief.min_avg_views || 0).toLocaleString("ro-RO")}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                Prag min. ER
              </div>
              <div className="mt-1 text-lg font-bold text-white">
                {Number(agency_brief.min_engagement_rate || 0).toFixed(1)}%
              </div>
            </div>
          </div>

          <div className="space-y-4 text-sm">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Rezumat Strategic
              </div>
              <p className="mt-1 leading-relaxed text-slate-200">
                {agency_brief.strategic_summary || "—"}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                  <Users className="h-3.5 w-3.5 text-sky-400" />
                  Audiență Țintă
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-200">
                  {agency_brief.target_audience || "—"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                  <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                  Vibe Dorit
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-200">
                  {agency_brief.desired_vibe || "—"}
                </p>
              </div>
            </div>

            {/* Target Keywords */}
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Cuvinte Cheie Matching Semantic
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(agency_brief.target_keywords || []).map((kw) => (
                  <span
                    key={kw}
                    className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-300"
                  >
                    #{kw}
                  </span>
                ))}
              </div>
            </div>

            {/* Objectives */}
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Obiective Campanie
              </div>
              <ul className="space-y-1.5">
                {(agency_brief.objectives || []).map((obj, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-slate-200">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Brand Safety */}
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <ShieldAlert className="h-4 w-4" />
                Brand Safety &amp; Excluderi
              </div>
              <p className="mt-1 text-xs leading-relaxed text-amber-100/90">
                {agency_brief.brand_safety_notes || "Fără restricții suplimentare."}
              </p>
            </div>
          </div>
        </article>

        {/* 2. CREATOR BRIEF */}
        <article className="flex flex-col rounded-2xl border border-emerald-500/25 bg-slate-900/70 p-6">
          <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <ClipboardCheck className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Creator Brief</h3>
                <p className="text-xs text-slate-400">
                  Trimis creatorilor &amp; folosit de auditorul multimodal AI
                </p>
              </div>
            </div>
            <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
              creator_brief
            </span>
          </div>

          <div className="space-y-4 text-sm">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Rezumat Execuție
              </div>
              <p className="mt-1 leading-relaxed text-slate-200">
                {creator_brief.execution_summary || "—"}
              </p>
            </div>

            {/* 5 Points Checklist */}
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Brief în 5 Pași (Checklist Filmare)
              </div>
              <ol className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                {(creator_brief.brief_5_points || []).map((pt, idx) => (
                  <li key={idx} className="text-slate-200">
                    {pt}
                  </li>
                ))}
              </ol>
            </div>

            {/* Mandatory Compliance Rules */}
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Reguli Obligatorii pentru Audit AI (PASS / WARN / FAIL)
              </div>
              <ul className="space-y-1.5">
                {(creator_brief.mandatory_rules || []).map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-xs text-slate-200"
                  >
                    <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
                      {idx + 1}
                    </span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Templates */}
            <div className="space-y-2.5">
              <CopyBox label="Template Descriere (Caption)" text={creator_brief.caption_template} />
              <CopyBox
                label="Template Comentariu Fixat (Pinned Comment)"
                text={creator_brief.pinned_comment_template}
              />
            </div>
          </div>
        </article>
      </div>

      {/* Collapsible Raw Brief */}
      {campaign.raw_brief_text ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50">
          <button
            type="button"
            onClick={() => setShowRawBrief((prev) => !prev)}
            className="flex w-full items-center justify-between px-5 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-400 transition hover:text-slate-200"
          >
            <span className="inline-flex items-center gap-2">
              <FileText className="h-4 w-4 text-slate-500" />
              Vezi textul brut al brief-ului (raw_brief_text)
            </span>
            {showRawBrief ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showRawBrief ? (
            <pre className="max-h-72 overflow-auto border-t border-slate-800 bg-slate-950/80 p-5 font-mono text-xs leading-relaxed text-slate-300">
              {campaign.raw_brief_text}
            </pre>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
