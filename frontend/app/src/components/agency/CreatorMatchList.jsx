"use client";

import { useState } from "react";
import { Award, CheckCircle2, Loader2, Send } from "lucide-react";

import StateBadge from "@/components/shared/StateBadge";

export function isBriefSent(item) {
  const data = item.assignment_data || {};

  return (
    data.creator_selected === true &&
    typeof data.brief_sent_at === "string" &&
    data.brief_sent_at.trim().length > 0
  );
}

function getMatchScore(item) {
  const score = item.assignment_data?.match_score;

  return typeof score === "number" && Number.isFinite(score)
    ? score
    : null;
}

function parseFee(value) {
  const text = String(value ?? "").trim();

  if (!/^\d+$/.test(text)) {
    throw new Error(
      "Completează onorariul în EUR întregi. Valoarea 0 este permisă."
    );
  }

  const fee = Number(text);

  if (!Number.isSafeInteger(fee)) {
    throw new Error("Onorariul introdus nu este valid.");
  }

  return fee;
}

export default function CreatorMatchList({
  deliverables = [],
  creatorsById = {},
  onUpdateAssignment,
  onSendBrief,
  updatingId = null,
  sendingId = null,
}) {
  const [feeById, setFeeById] = useState({});
  const [errorById, setErrorById] = useState({});

  const busy = updatingId !== null || sendingId !== null;

  const rankedDeliverables = [...deliverables].sort(
    (first, second) =>
      (getMatchScore(second) ?? -1) -
        (getMatchScore(first) ?? -1) ||
      first.id.localeCompare(second.id)
  );

  function setItemError(id, message) {
    setErrorById((previous) => ({
      ...previous,
      [id]: message,
    }));
  }

  function getFeeInput(item) {
    return (
      feeById[item.id] ??
      (item.assignment_data?.fee_eur == null
        ? ""
        : String(item.assignment_data.fee_eur))
    );
  }

  async function handleSend(item) {
    if (busy || isBriefSent(item) || !onSendBrief) return;

    setItemError(item.id, "");

    try {
      const fee_eur = parseFee(getFeeInput(item));
      await onSendBrief(item.id, { fee_eur });
    } catch (error) {
      setItemError(
        item.id,
        error.message || "Brief-ul nu a putut fi trimis."
      );
    }
  }

  async function handlePublishModeChange(item, nextMode) {
    if (busy || isBriefSent(item) || !onUpdateAssignment) return;

    if (item.assignment_data?.publish_mode === nextMode) return;

    setItemError(item.id, "");

    try {
      await onUpdateAssignment(item.id, {
        publish_mode: nextMode,
      });
    } catch (error) {
      setItemError(
        item.id,
        error.message || "Modul de publicare nu a putut fi salvat."
      );
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
      <h2 className="text-lg font-semibold text-white">
        Clasamentul creatorilor recomandați de AI
      </h2>

      <p className="mt-1 text-sm text-slate-400">
        Verifică scorul și motivele potrivirii, confirmă onorariul
        și trimite brief-ul video creatorilor acceptați.
      </p>

      {rankedDeliverables.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
          Nu există creatori recomandați pentru această campanie.
        </p>
      ) : (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {rankedDeliverables.map((item, index) => {
            const assignment = item.assignment_data || {};
            const sent = isBriefSent(item);
            const score = getMatchScore(item);
            const approval = item.approval_data;

            const source =
              typeof assignment.creator_is_oauth_live === "boolean"
                ? assignment.creator_is_oauth_live
                : creatorsById[item.creator_id]?.is_oauth_live;

            const sourceLabel =
              source === true
                ? "Cont conectat"
                : source === false
                ? "Creator demo"
                : "Sursă neconfirmată";

            const publishMode =
              assignment.publish_mode || "festival_page";

            return (
              <article
                key={item.id}
                className="flex flex-col rounded-xl border border-slate-800 bg-slate-950/70 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      Poziția {index + 1}
                    </p>
                    <h3 className="mt-1 font-semibold text-white">
                      {item.creator_name}
                    </h3>
                    <p className="text-sm text-indigo-300">
                      {item.creator_handle}
                    </p>

                    <span
                      className={`mt-2 inline-flex rounded-full border px-2 py-0.5 text-xs ${
                        source === true
                          ? "border-emerald-500/30 text-emerald-300"
                          : source === false
                          ? "border-amber-500/30 text-amber-300"
                          : "border-slate-700 text-slate-400"
                      }`}
                    >
                      {sourceLabel}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/15 px-3 py-1.5 text-sm font-bold text-indigo-300">
                    <Award className="h-4 w-4" />
                    {score === null ? "Scor indisponibil" : `${score}/100`}
                  </span>
                </div>

                <div className="mt-4 flex-1">
                  <h4 className="text-xs font-semibold uppercase text-slate-400">
                    De ce este potrivit
                  </h4>
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">
                    {assignment.match_reason ||
                      "Motivarea AI nu este disponibilă."}
                  </p>
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
                  <p className="text-xs text-slate-400">
                    Format: {assignment.format || "Reel"}
                  </p>

                  <div>
                    <p className="mb-2 text-xs font-semibold text-slate-400">
                      Publicare
                    </p>

                    <div className="flex flex-wrap gap-2">
                      {[
                        ["festival_page", "Pagina brandului"],
                        ["creator_collab", "Colaborare creator"],
                      ].map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          disabled={busy || sent || !onUpdateAssignment}
                          onClick={() =>
                            handlePublishModeChange(item, value)
                          }
                          className={`rounded-lg border px-3 py-1.5 text-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${
                            publishMode === value
                              ? "border-indigo-500 bg-indigo-500/15 text-indigo-200"
                              : "border-slate-700 text-slate-400 hover:text-white"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`creator-fee-${item.id}`}
                      className="mb-2 block text-xs font-semibold text-slate-400"
                    >
                      Onorariu confirmat — EUR
                    </label>

                    <input
                      id={`creator-fee-${item.id}`}
                      type="number"
                      min="0"
                      step="1"
                      value={getFeeInput(item)}
                      disabled={busy || sent}
                      placeholder="Completează onorariul"
                      onChange={(event) => {
                        const value = event.target.value;

                        setFeeById((previous) => ({
                          ...previous,
                          [item.id]: value,
                        }));

                        setItemError(item.id, "");
                      }}
                      className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-60"
                    />
                  </div>

                  {errorById[item.id] ? (
                    <p
                      role="alert"
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
                    >
                      {errorById[item.id]}
                    </p>
                  ) : null}

                  <button
                    type="button"
                    disabled={busy || sent || !onSendBrief}
                    onClick={() => handleSend(item)}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition disabled:cursor-not-allowed ${
                      sent
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50"
                    }`}
                  >
                    {sendingId === item.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : sent ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}

                    {sendingId === item.id
                      ? "Se trimite brief-ul..."
                      : sent
                      ? "Creator acceptat · Brief trimis"
                      : "Acceptă creator și trimite brief video"}
                  </button>

                  {sent ? (
                    <div className="space-y-2 text-xs text-slate-400">
                      <p>
                        Trimis:{" "}
                        {new Date(
                          assignment.brief_sent_at
                        ).toLocaleString("ro-RO", {
                          timeZone: "Europe/Bucharest",
                        })}
                      </p>
                      <StateBadge value={item.state} />
                    </div>
                  ) : null}

                  {updatingId === item.id ? (
                    <p
                      role="status"
                      className="flex items-center gap-2 text-xs text-slate-400"
                    >
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Se salvează modul de publicare...
                    </p>
                  ) : null}

                  {item.audit_result ? (
                    <p className="text-xs text-slate-400">
                      Audit video AI:{" "}
                      <strong
                        className={
                          item.audit_result.approved_for_brand
                            ? "text-emerald-300"
                            : "text-amber-300"
                        }
                      >
                        {item.audit_result.compliance_score ?? "—"}/100
                        {" · "}
                        {item.audit_result.approved_for_brand
                          ? "Acceptat de AI"
                          : "Necesită modificări"}
                      </strong>
                    </p>
                  ) : null}

                  {approval?.reviewed_by === "brand" &&
                  approval.brand_status ? (
                    <StateBadge
                      value={
                        approval.brand_status === "APPROVED"
                          ? "BRAND_APPROVED"
                          : "BRAND_REJECTED"
                      }
                    />
                  ) : null}

                  {approval?.review_comment ? (
                    <div className="rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs text-slate-300">
                      <p className="font-semibold">
                        Feedback{" "}
                        {approval.reviewed_by === "brand"
                          ? "Brand"
                          : approval.reviewed_by === "agency"
                          ? "Agenție"
                          : "înregistrat"}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap">
                        {approval.review_comment}
                      </p>
                    </div>
                  ) : null}

                  {approval?.approval_hash ? (
                    <p className="break-all font-mono text-[10px] text-slate-500">
                      SHA-256: {approval.approval_hash}
                    </p>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}