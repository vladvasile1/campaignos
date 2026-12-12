"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { get_creator_assignments } from "@/lib/api";

export function isSentDeliverable(deliverable) {
  const data = deliverable?.assignment_data || {};

  return (
    data.creator_selected === true &&
    typeof data.brief_sent_at === "string" &&
    data.brief_sent_at.trim().length > 0
  );
}

function getCreatorBriefState(deliverable) {
  const approval = deliverable?.approval_data;

  if (approval?.brand_status === "REJECTED") {
    return approval.reviewed_by === "brand"
      ? "BRAND_REJECTED"
      : "CHANGES_REQUESTED";
  }

  if (deliverable?.state === "PUBLISHED") {
    return "PUBLISHED";
  }

  if (
    approval?.reviewed_by === "brand" &&
    approval.brand_status === "APPROVED"
  ) {
    return "BRAND_APPROVED";
  }

  if (deliverable?.audit_result?.approved_for_brand === true) {
    return "BRAND_PENDING";
  }

  if (deliverable?.audit_result) {
    return "AI_CHANGES";
  }

  return "BRIEF_RECEIVED";
}

export function CreatorBriefStatus({ deliverable }) {
  const statuses = {
    BRIEF_RECEIVED: {
      label: "Brief primit",
      style: "border-sky-500/30 bg-sky-500/10 text-sky-300",
    },
    AI_CHANGES: {
      label: "Modificări cerute de AI",
      style: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
    BRAND_PENDING: {
      label: "În așteptarea Brandului",
      style: "border-violet-500/30 bg-violet-500/10 text-violet-300",
    },
    BRAND_APPROVED: {
      label: "Acceptat de Brand",
      style:
        "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    },
    BRAND_REJECTED: {
      label: "Respins de Brand",
      style: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    },
    CHANGES_REQUESTED: {
      label: "Modificări solicitate",
      style: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
    PUBLISHED: {
      label: "Postat",
      style: "border-cyan-500/30 bg-cyan-500/10 text-cyan-300",
    },
  };

  const current = statuses[getCreatorBriefState(deliverable)];

  return (
    <span
      className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${current.style}`}
    >
      {current.label}
    </span>
  );
}

export default function CreatorBriefList({
  creator_id,
  reload_key = 0,
}) {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadAssignments() {
      setLoading(true);
      setError("");
      setAssignments([]);

      try {
        const response = await get_creator_assignments(creator_id, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (!Array.isArray(response.assignments)) {
          throw new Error("Răspunsul pentru lista briefurilor nu este valid.");
        }

        setAssignments(
          response.assignments.filter(
            (item) =>
              item.deliverable?.creator_id === creator_id &&
              isSentDeliverable(item.deliverable)
          )
        );
      } catch (requestError) {
        if (
          controller.signal.aborted ||
          requestError.name === "AbortError"
        ) {
          return;
        }

        setError(
          requestError.message || "Briefurile nu au putut fi încărcate."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    if (creator_id) {
      loadAssignments();
    } else {
      setLoading(false);
    }

    return () => controller.abort();
  }, [creator_id, reload_key]);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
      <header className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
        <h2 className="text-lg font-semibold text-white">
          Briefuri primite de la Agenție
        </h2>

        {!loading && !error ? (
          <span className="text-sm text-slate-400">
            {assignments.length}
          </span>
        ) : null}
      </header>

      {loading ? (
        <p role="status" className="p-8 text-sm text-slate-400">
          Se încarcă briefurile...
        </p>
      ) : error ? (
        <p role="alert" className="p-6 text-sm text-rose-300">
          {error}
        </p>
      ) : assignments.length === 0 ? (
        <p className="p-8 text-center text-sm text-slate-400">
          Agenția nu a trimis încă un brief acestui creator.
        </p>
      ) : (
        <div className="divide-y divide-slate-800">
          {assignments.map(({ campaign, deliverable }) => (
            <article
              key={deliverable.id}
              className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase text-violet-300">
                  {campaign.brand_name}
                </p>

                <h3 className="mt-1 font-semibold text-white">
                  {campaign.title}
                </h3>

                <p className="mt-2 text-xs text-slate-400">
                  Termen: {campaign.deadline_date || "—"}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <CreatorBriefStatus deliverable={deliverable} />

                <Link
                  href={{
                    pathname:
                      `/dashboard/creator/briefs/${encodeURIComponent(
                        deliverable.id
                      )}`,
                    query: { creator_id },
                  }}
                  className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-500"
                >
                  Selectează
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}