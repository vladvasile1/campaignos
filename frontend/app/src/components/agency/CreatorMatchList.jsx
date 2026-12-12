"use client";

import { useState } from "react";
import { Users, Award, ShieldCheck, Loader2, DollarSign } from "lucide-react";
import StateBadge from "@/components/shared/StateBadge";

export default function CreatorMatchList({
  deliverables = [],
  onUpdateAssignment,
  updatingId = null,
}) {
  const [localError, setLocalError] = useState("");

  const handlePublishModeChange = async (deliverable, nextMode) => {
    if (!onUpdateAssignment) return;
    if (deliverable.assignment_data?.publish_mode === nextMode) return;
    setLocalError("");
    try {
      await onUpdateAssignment(deliverable.id, {
        publish_mode: nextMode,
        format: deliverable.assignment_data?.format || "Reel",
        fee_eur: deliverable.assignment_data?.fee_eur ?? 2500,
      });
    } catch (err) {
      setLocalError(err.message || "Nu s-a putut actualiza publish_mode.");
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-400">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">
              Creatori Selectați &amp; Livrabile ({deliverables.length})
            </h3>
            <p className="text-xs text-slate-400">
              Selecție în 2 etape (filtru metrici + ranking semantic) cu selector{" "}
              <code className="text-slate-300">publish_mode</code>
            </p>
          </div>
        </div>
      </div>

      {localError ? (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {localError}
        </div>
      ) : null}

      {deliverables.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-8 text-center text-sm text-slate-400">
          Nu există livrabile asociate încă pentru această campanie.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {deliverables.map((item) => {
            const assignment = item.assignment_data || {};
            const isUpdating = updatingId === item.id;
            const publishMode = assignment.publish_mode || "festival_page";

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4 transition hover:border-slate-700"
              >
                <div>
                  {/* Top row */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-white">{item.creator_name}</h4>
                        <span className="text-xs font-medium text-indigo-300">
                          {item.creator_handle}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
                          {Number(assignment.fee_eur || 0).toLocaleString("ro-RO")} EUR
                        </span>
                        <span>•</span>
                        <span>{assignment.format || "Reel"}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/15 px-2.5 py-1 text-xs font-bold text-indigo-300 ring-1 ring-indigo-500/30">
                        <Award className="h-3.5 w-3.5" />
                        {assignment.match_score ?? 0}/100
                      </span>
                      <StateBadge value={item.state} />
                    </div>
                  </div>

                  {/* Match Reason */}
                  <p className="mt-3 text-xs leading-relaxed text-slate-300">
                    {assignment.match_reason || "Selectat pe baza criteriilor de campanie."}
                  </p>

                  {/* Audit / Approval badges if present */}
                  {item.audit_result ? (
                    <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs">
                      <span className="text-slate-400">Scor Audit AI:</span>
                      <span
                        className={`font-bold ${
                          item.audit_result.approved_for_brand
                            ? "text-emerald-400"
                            : "text-amber-300"
                        }`}
                      >
                        {item.audit_result.compliance_score}/100
                      </span>
                    </div>
                  ) : null}

                  {item.approval_data?.approval_hash ? (
                    <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-mono text-[11px] text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">SHA-256: {item.approval_data.approval_hash}</span>
                    </div>
                  ) : null}
                </div>

                {/* Publish Mode Selector */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    publish_mode
                  </span>

                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1">
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handlePublishModeChange(item, "festival_page")}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        publishMode === "festival_page"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      festival_page
                    </button>
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handlePublishModeChange(item, "creator_collab")}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        publishMode === "creator_collab"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      creator_collab
                    </button>
                    {isUpdating ? <Loader2 className="ml-1 h-3.5 w-3.5 animate-spin text-indigo-400" /> : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
