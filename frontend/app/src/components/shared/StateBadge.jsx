"use client";

const STATUS_STYLES = {
  // Campaign statuses
  DRAFT: "bg-slate-800 text-slate-300 border-slate-700",
  MATCHING: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  ACTIVE: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  COMPLETED: "bg-sky-500/15 text-sky-300 border-sky-500/30",

  // Deliverable states
  BRIEFED: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  DRAFT_UPLOADED: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  AGENCY_REVIEW: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  APPROVED: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  PUBLISHED: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",

  // Audit finding statuses
  PASS: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  WARN: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  FAIL: "bg-rose-500/15 text-rose-300 border-rose-500/30",

  // Brand review statuses
  BRAND_APPROVED: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  BRAND_REJECTED: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  BRAND_PENDING: "bg-sky-500/15 text-sky-300 border-sky-500/30",
};

const LABELS = {
  DRAFT: "Draft",
  MATCHING: "Matching",
  ACTIVE: "Active",
  COMPLETED: "Completed",
  BRIEFED: "Briefed",
  DRAFT_UPLOADED: "Draft Uploaded",
  AGENCY_REVIEW: "Agency Review",
  APPROVED: "Approved",
  PUBLISHED: "Published",
  PASS: "PASS",
  WARN: "WARN",
  FAIL: "FAIL",
  BRAND_APPROVED: "Acceptat de Brand",
  BRAND_REJECTED: "Respins de Brand",
  BRAND_PENDING: "Așteaptă Brand",
};

export default function StateBadge({ value, className = "" }) {
  const key = String(value || "DRAFT").toUpperCase();
  const style = STATUS_STYLES[key] || STATUS_STYLES.DRAFT;
  const label = LABELS[key] || key;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${style} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {label}
    </span>
  );
}
