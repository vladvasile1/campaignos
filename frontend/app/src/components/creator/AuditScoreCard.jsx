"use client";

import StateBadge from "@/components/shared/StateBadge";

export default function AuditScoreCard({ audit_result, approval_data }) {
  if (!audit_result && !approval_data) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-sm text-slate-400">
        Niciun audit multimodal rulat încă pentru acest livrabil. Încarcă un
        videoclip <code className="text-slate-300">.mp4</code> sau folosește
        simularea rapidă pentru a verifica automat toate checkpoint-urile din
        brief.
      </div>
    );
  }

  const score = Number(audit_result?.compliance_score ?? 0);
  const approved_for_brand = Boolean(audit_result?.approved_for_brand);
  const findings = Array.isArray(audit_result?.findings)
    ? audit_result.findings
    : [];

  const score_color =
    score >= 80
      ? "text-emerald-300"
      : score >= 60
      ? "text-amber-300"
      : "text-rose-300";

  const bar_color =
    score >= 80
      ? "bg-emerald-400"
      : score >= 60
      ? "bg-amber-400"
      : "bg-rose-400";

  return (
    <div className="space-y-5">
      {audit_result && (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                Rezultat Audit Multimodal AI (Gemini)
              </p>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
                {audit_result.summary ||
                  "Verificare completă pe video, audio, descriere și comentariu fixat."}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-xs text-slate-400">Scor conformitate</p>
                <p className={`text-3xl font-bold ${score_color}`}>
                  {score}
                  <span className="text-base font-normal text-slate-500">
                    /100
                  </span>
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  approved_for_brand
                    ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/15 text-rose-300"
                }`}
              >
                {approved_for_brand
                  ? "Acceptat de AI"
                  : "Necesită modificări"}
              </span>
            </div>
          </div>

          <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-500 ${bar_color}`}
              style={{ width: `${Math.max(0, Math.min(100, score))}%` }}
            />
          </div>

          <div className="mt-6 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Checkpoints verificate ({findings.length})
            </h4>

            {findings.length === 0 ? (
              <p className="text-sm text-slate-500">
                Nu există constatări detaliate.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {findings.map((finding, idx) => (
                  <li
                    key={`${finding.rule}-${idx}`}
                    className="rounded-xl border border-slate-800/90 bg-slate-900/70 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <StateBadge value={finding.status} />
                        <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-xs text-violet-300">
                          {finding.timestamp || "00:00"}
                        </span>
                        <span className="text-sm font-medium text-white">
                          {finding.rule}
                        </span>
                      </div>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      {finding.reason}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {approval_data && approval_data.brand_status === "REJECTED" && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-950/25 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-rose-300">
              {approval_data.reviewed_by === "brand"
  ? "Respins de Brand · Necesită modificări"
  : "Modificări solicitate de Agenție"}
            </p>
            {approval_data.reviewed_at && (
              <span className="text-xs text-rose-200/70">
                {approval_data.reviewed_at}
              </span>
            )}
          </div>
          {approval_data.review_comment && (
            <p className="mt-2 text-sm text-rose-100">
              <strong className="text-rose-300">Motive / Modificări cerute:</strong>{" "}
              {approval_data.review_comment}
            </p>
          )}
        </div>
      )}

      {approval_data && approval_data.brand_status === "APPROVED" && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-emerald-300">
              {approval_data.reviewed_by === "brand"
                ? "Acceptat final de Brand · Sigilat SHA-256"
                : "Aprobat de Agenție · Sigilat SHA-256"}
            </p>
            {approval_data.approved_at && (
              <span className="text-xs text-emerald-200/70">
                {approval_data.approved_at}
              </span>
            )}
          </div>
          {approval_data.review_comment && (
            <p className="mt-2 text-sm text-slate-200">
              {approval_data.review_comment}
            </p>
          )}
          {approval_data.approval_hash && (
            <p className="mt-3 break-all rounded-lg border border-emerald-500/20 bg-slate-950/70 px-3 py-2 font-mono text-xs text-emerald-200">
              SHA-256: {approval_data.approval_hash}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
