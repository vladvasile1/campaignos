"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";

import {
  auditDeliverable,
  get_creator_assignments,
  getMediaUrl,
  submitLiveLink,
} from "@/lib/api";

import RoleSwitcher from "@/components/shared/RoleSwitcher";
import DraftUploadForm from "@/components/creator/DraftUploadForm";
import AuditScoreCard from "@/components/creator/AuditScoreCard";
import {
  CreatorBriefStatus,
  isSentDeliverable,
} from "@/components/creator/CreatorBriefList";

function BriefItems({ title, items = [] }) {
  return (
    <div>
      <h3 className="font-semibold text-white">{title}</h3>

      {items.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {items.map((item, index) => (
            <li
              key={index}
              className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-sm leading-relaxed text-slate-200"
            >
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-slate-500">
          Nu există instrucțiuni suplimentare.
        </p>
      )}
    </div>
  );
}

function CreatorBriefDetails() {
  const params = useParams();
  const searchParams = useSearchParams();

  const deliverable_id =
    typeof params.deliverable_id === "string"
      ? params.deliverable_id
      : "";

  const creator_id = searchParams.get("creator_id") || "";

  const [assignment, setAssignment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [liveUrl, setLiveUrl] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadAssignment() {
      setLoading(true);
      setLoadError("");
      setActionError("");
      setNotice("");
      setAssignment(null);

      try {
        if (!creator_id || !deliverable_id) {
          throw new Error(
            "Selectează un brief din pagina Creatorului."
          );
        }

        const response = await get_creator_assignments(creator_id, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (!Array.isArray(response.assignments)) {
          throw new Error("Lista briefurilor nu a putut fi citită.");
        }

        const found = response.assignments.find(
          (item) =>
            item.deliverable?.id === deliverable_id &&
            item.deliverable?.creator_id === creator_id &&
            isSentDeliverable(item.deliverable)
        );

        if (!found) {
          throw new Error(
            "Brief-ul nu a fost trimis acestui creator sau nu mai este disponibil."
          );
        }

        setAssignment(found);
        setLiveUrl(found.deliverable.submission_data?.live_url || "");
      } catch (error) {
        if (
          controller.signal.aborted ||
          error.name === "AbortError"
        ) {
          return;
        }

        setLoadError(
          error.message || "Brief-ul nu a putut fi încărcat."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadAssignment();

    return () => controller.abort();
  }, [creator_id, deliverable_id, reloadKey]);

  async function handleAuditSubmit(payload) {
    if (!assignment || working) return;

    const id = assignment.deliverable.id;

    setWorking(true);
    setActionError("");
    setNotice("");

    try {
      const response = await auditDeliverable(id, payload);

      setAssignment((previous) => {
        if (!previous || previous.deliverable.id !== id) {
          return previous;
        }

        return {
          ...previous,
          deliverable: {
            ...previous.deliverable,
            state: response.new_state,
            submission_data: response.submission_data,
            audit_result: response.audit_result,
            approval_data: null,
          },
        };
      });

      setNotice(
        response.audit_result?.approved_for_brand === true
          ? "Videoclipul a fost acceptat de AI și este disponibil Brandului pentru verificare."
          : "AI a cerut modificări. Consultă rezultatul și încarcă o versiune revizuită."
      );
    } catch (error) {
      setActionError(
        error.message || "Videoclipul nu a putut fi verificat."
      );
    } finally {
      setWorking(false);
    }
  }

  async function handleLiveSubmit(event) {
    event.preventDefault();

    if (!assignment || working) return;

    const value = liveUrl.trim();

    if (!value) {
      setActionError("Completează link-ul postării.");
      return;
    }

    const id = assignment.deliverable.id;

    setWorking(true);
    setActionError("");
    setNotice("");

    try {
      const response = await submitLiveLink(id, value);

      setAssignment((previous) => {
        if (!previous || previous.deliverable.id !== id) {
          return previous;
        }

        return {
          ...previous,
          deliverable: {
            ...previous.deliverable,
            state: response.new_state,
            submission_data: response.submission_data,
          },
        };
      });

      setLiveUrl(response.submission_data?.live_url || value);
      setNotice("Link-ul postării a fost salvat și verificat de AI.");
    } catch (error) {
      setActionError(
        error.message || "Link-ul postării nu a putut fi salvat."
      );
    } finally {
      setWorking(false);
    }
  }

  const campaign = assignment?.campaign;
  const deliverable = assignment?.deliverable;
  const brief = campaign?.creator_brief || {};
  const data = deliverable?.assignment_data || {};
  const submission = deliverable?.submission_data || {};
  const approval = deliverable?.approval_data;

  const brandApproved =
    approval?.reviewed_by === "brand" &&
    approval.brand_status === "APPROVED";

  const changesRequested = approval?.brand_status === "REJECTED";

  const canUpload =
    Boolean(deliverable) &&
    deliverable.state !== "PUBLISHED" &&
    !brandApproved &&
    (
      deliverable.audit_result?.approved_for_brand !== true ||
      changesRequested
    );

  const fee =
    typeof data.fee_eur === "number"
      ? `${data.fee_eur.toLocaleString("ro-RO")} EUR`
      : "—";

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={{
            pathname: "/dashboard/creator",
            query: creator_id ? { creator_id } : {},
          }}
          className="text-sm font-medium text-violet-300 hover:text-violet-200"
        >
          ← Înapoi la briefuri
        </Link>

        <button
          type="button"
          disabled={loading || working}
          onClick={() => setReloadKey((value) => value + 1)}
          className="rounded-xl border border-slate-700 px-4 py-2 text-sm disabled:opacity-50"
        >
          Actualizează
        </button>
      </header>

      {loading ? (
        <p role="status" className="py-12 text-slate-400">
          Se încarcă brief-ul...
        </p>
      ) : loadError ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-rose-200"
        >
          {loadError}
        </p>
      ) : assignment ? (
        <>
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase text-violet-300">
                  {campaign.brand_name}
                </p>

                <h1 className="mt-2 text-2xl font-bold text-white">
                  {campaign.title}
                </h1>

                <p className="mt-2 text-sm text-slate-400">
                  {deliverable.creator_name} · {deliverable.creator_handle}
                </p>

                <p className="mt-2 text-sm text-slate-400">
                  Termen: {campaign.deadline_date || "—"}
                  {" · "}
                  Onorariu: {fee}
                  {" · "}
                  Format: {data.format || "Reel"}
                </p>
              </div>

              <CreatorBriefStatus deliverable={deliverable} />
            </div>
          </section>

          <section className="space-y-5 rounded-2xl border border-violet-500/25 bg-slate-900/70 p-6">
            <h2 className="text-lg font-semibold text-white">
              Brief video
            </h2>

            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
              {brief.execution_summary || "Rezumat indisponibil."}
            </p>

            <div className="grid gap-6 lg:grid-cols-2">
              <BriefItems
                title="Instrucțiuni de filmare"
                items={brief.brief_5_points}
              />
              <BriefItems
                title="Cerințe obligatorii"
                items={brief.mandatory_rules}
              />
            </div>

            <div className="grid gap-4 border-t border-slate-800 pt-5 md:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-400">
                  Descriere recomandată
                </h3>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {brief.caption_template || "—"}
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-400">
                  Comentariu fixat recomandat
                </h3>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {brief.pinned_comment_template || "—"}
                </p>
              </div>
            </div>
          </section>

          {actionError ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
            >
              {actionError}
            </p>
          ) : null}

          {notice ? (
            <p
              role="status"
              className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 text-sm text-violet-200"
            >
              {notice}
            </p>
          ) : null}

          {submission.draft_media_url &&
          !submission.draft_media_url.includes("demo_") ? (
            <section className="overflow-hidden rounded-2xl border border-slate-800 bg-black">
              <video
                src={getMediaUrl(submission.draft_media_url)}
                controls
                className="max-h-96 w-full object-contain"
              />
            </section>
          ) : null}

          <AuditScoreCard
            audit_result={deliverable.audit_result}
            approval_data={approval}
          />

          {canUpload ? (
            <DraftUploadForm
              deliverable={deliverable}
              creator_brief={brief}
              onAuditSubmit={handleAuditSubmit}
              isSubmitting={working}
            />
          ) : !brandApproved && deliverable.state !== "PUBLISHED" ? (
            <p className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-5 text-sm text-violet-200">
              Videoclipul a trecut verificarea AI și așteaptă decizia
              Brandului. Apasă „Actualizează” pentru a verifica răspunsul.
            </p>
          ) : null}

          {brandApproved ? (
            <form
              onSubmit={handleLiveSubmit}
              className="space-y-4 rounded-2xl border border-indigo-500/30 bg-slate-900/70 p-6"
            >
              <h2 className="text-lg font-semibold text-white">
                Publicare videoclip aprobat
              </h2>

              <p className="text-sm text-slate-400">
                Publică videoclipul aprobat pe YouTube Shorts și trimite
                link-ul public sau Unlisted.
              </p>

              <label className="block">
                <span className="text-sm text-slate-300">
                  Link postare
                </span>
                <input
                  type="url"
                  required
                  value={liveUrl}
                  disabled={working}
                  onChange={(event) => setLiveUrl(event.target.value)}
                  placeholder="https://www.youtube.com/shorts/..."
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white disabled:opacity-50"
                />
              </label>

              <button
                type="submit"
                disabled={working}
                className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {working
                  ? "Se verifică..."
                  : submission.live_url
                  ? "Actualizează link-ul live"
                  : "Trimite link-ul live"}
              </button>
            </form>
          ) : null}

          {submission.live_url ? (
            <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
              <a
                href={submission.live_url}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-sm text-indigo-300 underline"
              >
                Deschide postarea live ↗
              </a>

              {submission.live_audit_result ? (
                <div className="text-sm text-slate-300">
                  <p className="font-semibold">
                    Audit postare live:{" "}
                    {submission.live_audit_result.compliance_score ?? "—"}
                    /100
                  </p>
                  <p className="mt-2">
                    {submission.live_audit_result.summary}
                  </p>
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export default function CreatorBriefPage() {
  return (
    <>
      <RoleSwitcher />

      <main className="mx-auto min-h-[75vh] max-w-6xl px-5 py-10 text-slate-100">
        <Suspense
          fallback={
            <p role="status" className="text-slate-400">
              Se încarcă brief-ul...
            </p>
          }
        >
          <CreatorBriefDetails />
        </Suspense>
      </main>
    </>
  );
}