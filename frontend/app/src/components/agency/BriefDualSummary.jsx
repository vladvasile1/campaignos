"use client";

import { useState } from "react";
import {
  Check,
  Copy,
  FileText,
  Sparkles,
} from "lucide-react";

function CopyBox({ label, text }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");

  async function handleCopy() {
    if (!text) return;

    setCopyError("");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError("Textul nu a putut fi copiat automat.");
    }
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-slate-400">
          {label}
        </span>

        <button
          type="button"
          disabled={!text}
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs disabled:opacity-50"
        >
          {copied ? (
            <Check className="h-3 w-3" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
          {copied ? "Copiat" : "Copiază"}
        </button>
      </div>

      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-200">
        {text || "—"}
      </p>

      {copyError ? (
        <p className="mt-2 text-xs text-rose-300">{copyError}</p>
      ) : null}
    </div>
  );
}

function BriefList({ title, items = [] }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
        {title}
      </h4>

      {items.length > 0 ? (
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-200">
          {items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-500">Nespecificat.</p>
      )}
    </div>
  );
}

function formatThreshold(value, suffix = "") {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Nespecificat";
  }

  if (value === 0) return "Fără prag cerut";

  return `${value.toLocaleString("ro-RO")}${suffix}`;
}

export default function BriefDualSummary({ campaign }) {
  if (!campaign) return null;

  const agencyBrief = campaign.agency_brief || {};
  const creatorBrief = campaign.creator_brief || {};

  const budget =
    typeof campaign.budget_eur === "number"
      ? `${campaign.budget_eur.toLocaleString("ro-RO")} EUR`
      : "—";

  return (
    <section className="space-y-5">
      <header className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-300">
          {campaign.brand_name}
        </p>

        <h2 className="mt-2 text-xl font-bold text-white">
          {campaign.title}
        </h2>

        <p className="mt-2 text-sm text-slate-400">
          Buget: {budget}
          {" · "}
          Termen: {campaign.deadline_date || "—"}
        </p>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
            <FileText className="h-5 w-5 text-sky-400" />
            Brief original primit de la Brand
          </h3>

          <p className="mt-1 text-xs text-slate-400">
            Textul încărcat sau extras din fișierul trimis.
          </p>

          <div className="mt-4 max-h-[45rem] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm leading-relaxed text-slate-200">
            {campaign.raw_brief_text || "Textul original nu este disponibil."}
          </div>
        </article>

        <article className="space-y-5 rounded-2xl border border-indigo-500/25 bg-slate-900/70 p-5">
          <header>
            <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
              <Sparkles className="h-5 w-5 text-indigo-400" />
              Brief interpretat de AI
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Cerințe pentru selecția creatorilor și pregătirea videoclipului.
            </p>
          </header>

          <div>
            <h4 className="text-xs font-semibold uppercase text-slate-400">
              Rezumat strategic
            </h4>
            <p className="mt-2 text-sm leading-relaxed text-slate-200">
              {agencyBrief.strategic_summary || "Nespecificat."}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-950/60 p-3">
              <p className="text-xs text-slate-400">Audiență țintă</p>
              <p className="mt-1 text-sm">
                {agencyBrief.target_audience || "Nespecificată."}
              </p>
            </div>
            <div className="rounded-xl bg-slate-950/60 p-3">
              <p className="text-xs text-slate-400">Stil dorit</p>
              <p className="mt-1 text-sm">
                {agencyBrief.desired_vibe || "Nespecificat."}
              </p>
            </div>
            <div className="rounded-xl bg-slate-950/60 p-3">
              <p className="text-xs text-slate-400">Vizualizări medii minime</p>
              <p className="mt-1 text-sm">
                {formatThreshold(agencyBrief.min_avg_views)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-950/60 p-3">
              <p className="text-xs text-slate-400">Engagement minim</p>
              <p className="mt-1 text-sm">
                {formatThreshold(agencyBrief.min_engagement_rate, "%")}
              </p>
            </div>
          </div>

          <BriefList title="Obiective" items={agencyBrief.objectives} />
          <BriefList
            title="Cuvinte cheie"
            items={agencyBrief.target_keywords}
          />

          <div>
            <h4 className="text-xs font-semibold uppercase text-slate-400">
              Restricții și siguranța brandului
            </h4>
            <p className="mt-2 text-sm text-slate-200">
              {agencyBrief.brand_safety_notes || "Nespecificate."}
            </p>
          </div>

          <details className="rounded-xl border border-emerald-500/25 bg-slate-950/50 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-emerald-300">
              Brief video pregătit pentru creator
            </summary>

            <div className="mt-4 space-y-4">
              <p className="text-sm leading-relaxed text-slate-200">
                {creatorBrief.execution_summary || "Nedisponibil."}
              </p>

              <BriefList
                title="Instrucțiuni de filmare"
                items={creatorBrief.brief_5_points}
              />
              <BriefList
                title="Reguli obligatorii"
                items={creatorBrief.mandatory_rules}
              />

              <CopyBox
                label="Descriere videoclip"
                text={creatorBrief.caption_template}
              />
              <CopyBox
                label="Comentariu fixat"
                text={creatorBrief.pinned_comment_template}
              />
            </div>
          </details>
        </article>
      </div>
    </section>
  );
}