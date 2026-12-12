"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Award,
  BadgeCheck,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  ExternalLink,
  Eye,
  Film,
  FolderKanban,
  Link2,
  Loader2,
  MessageSquare,
  MessageSquareWarning,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import RoleSwitcher from "@/components/shared/RoleSwitcher";
import StateBadge from "@/components/shared/StateBadge";
import BriefUploadForm from "@/components/agency/BriefUploadForm";
import {
  approveDeliverable,
  getCampaignBySlug,
  getCampaigns,
  parseBrief,
  loadDemoBrief,
  getHealth,
  getLiveStats,
  getMediaUrl,
  resetDemo,
} from "@/lib/api";

function getBrandStatusKey(deliverable) {
  const brandStatus = deliverable?.approval_data?.brand_status;
  if (
    brandStatus === "APPROVED" ||
    deliverable?.state === "APPROVED" ||
    deliverable?.state === "PUBLISHED"
  ) {
    return "BRAND_APPROVED";
  }
  if (brandStatus === "REJECTED") {
    return "BRAND_REJECTED";
  }
  if (deliverable?.audit_result?.approved_for_brand) {
    return "BRAND_PENDING";
  }
  return null;
}

function formatMetricNumber(value, suffix = "") {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  return (
    new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 2 }).format(value) +
    suffix
  );
}

function formatPrivacyStatus(status) {
  const normalized = (status || "").toLowerCase();
  if (normalized === "unlisted") return "Unlisted (accesibil prin link)";
  if (normalized === "public") return "Public";
  if (normalized === "private") return "Privat";
  return status || "—";
}

function formatPublishMode(mode) {
  if (mode === "festival_page") return "Pagina Festival / Brand";
  if (mode === "creator_collab") return "Collab Creator";
  return mode || "—";
}
function getCampaignFlowStatus(detail) {
  if (!Array.isArray(detail?.deliverables)) {
    return "UNAVAILABLE";
  }

  const selected = detail.deliverables.filter((item) => {
    const data = item?.assignment_data || {};

    return (
      data.creator_selected === true &&
      typeof data.brief_sent_at === "string" &&
      data.brief_sent_at.trim().length > 0
    );
  });

  if (selected.length === 0) {
    return "SENT_AGENCY";
  }

  const approvedByBrand = (item) =>
    item.approval_data?.reviewed_by === "brand" &&
    item.approval_data.brand_status === "APPROVED";

  const rejectedByBrand = (item) =>
    item.approval_data?.reviewed_by === "brand" &&
    item.approval_data.brand_status === "REJECTED";

  const awaitingBrand = selected.some(
    (item) =>
      item.audit_result?.approved_for_brand === true &&
      !approvedByBrand(item) &&
      !rejectedByBrand(item) &&
      item.state !== "PUBLISHED"
  );

  if (awaitingBrand) {
    return "VIDEO_RECEIVED";
  }

  if (selected.some(rejectedByBrand)) {
    return "VIDEO_REJECTED";
  }

  if (selected.some((item) => item.state === "PUBLISHED")) {
    return "VIDEO_PUBLISHED";
  }

  if (selected.some(approvedByBrand)) {
    return "VIDEO_APPROVED";
  }

  return "CREATORS_SELECTED";
}

function CampaignFlowBadge({ status }) {
  const options = {
    SENT_AGENCY: {
      label: "Trimis agenție",
      style: "border-sky-500/30 bg-sky-500/10 text-sky-300",
    },
    CREATORS_SELECTED: {
      label: "Creatori selectați",
      style:
        "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    },
    VIDEO_RECEIVED: {
      label: "Videoclip primit pentru aprobare",
      style:
        "border-violet-500/30 bg-violet-500/10 text-violet-300",
    },
    VIDEO_APPROVED: {
      label: "Videoclip acceptat de Brand",
      style:
        "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    },
    VIDEO_REJECTED: {
      label: "Videoclip respins de Brand",
      style: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    },
    VIDEO_PUBLISHED: {
      label: "Videoclip postat",
      style: "border-cyan-500/30 bg-cyan-500/10 text-cyan-300",
    },
    UNAVAILABLE: {
      label: "Status indisponibil",
      style: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
  };

  const current = options[status] || {
    label: "Se verifică...",
    style: "border-slate-700 bg-slate-800/50 text-slate-400",
  };

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${current.style}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {current.label}
    </span>
  );
}

function CampaignDetailsModal({ title, onClose, children }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;

    dialog.showModal();
    document.body.style.overflow = "hidden";

    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;

      if (previouslyFocused?.isConnected) {
        previouslyFocused.focus?.();
      }
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="brand-campaign-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 m-auto max-h-[90vh] w-[95vw] max-w-6xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-0 text-slate-100 shadow-2xl backdrop:bg-black/75"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-950 px-5 py-4">
        <h2
          id="brand-campaign-modal-title"
          className="text-lg font-semibold text-white"
        >
          {title}
        </h2>

        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          Închide
        </button>
      </div>

      <div className="space-y-6 p-4 sm:p-6">
        {children}
      </div>
    </dialog>
  );
}

export default function BrandDashboardPage() {
  const [health, setHealth] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [campaignFlowBySlug, setCampaignFlowBySlug] = useState({});
  const [selectedSlug, setSelectedSlug] = useState("");
  
  const [campaignDetail, setCampaignDetail] = useState(null);
  const [isCampaignModalOpen, setIsCampaignModalOpen] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);
  const [parseError, setParseError] = useState("");

  const [feedbackByDeliverable, setFeedbackByDeliverable] = useState({});
  const [errorByDeliverable, setErrorByDeliverable] = useState({});
  const [submittingId, setSubmittingId] = useState(null);

  const [liveStatsVisibleByDeliverable, setLiveStatsVisibleByDeliverable] =
    useState({});
  const [liveStatsByDeliverable, setLiveStatsByDeliverable] = useState({});
  const [loadingLiveStatsId, setLoadingLiveStatsId] = useState(null);
  const [liveStatsErrorByDeliverable, setLiveStatsErrorByDeliverable] =
    useState({});

  const [pageError, setPageError] = useState("");
  const [successBanner, setSuccessBanner] = useState("");

 const fetchCampaignDetail = useCallback(async (slug) => {
  if (!slug) return;

  setSelectedSlug(slug);
  setCampaignDetail(null);
  setIsLoadingDetail(true);
  setPageError("");

  try {
    const detail = await getCampaignBySlug(slug);

setCampaignDetail(detail);

setCampaignFlowBySlug((previous) => ({
  ...previous,
  [slug]: getCampaignFlowStatus(detail),
}));
  } catch (error) {
    setPageError(
      error.message || "Nu s-au putut încărca detaliile campaniei."
    );
  } finally {
    setIsLoadingDetail(false);
  }
}, []);

function handleSelectCampaign(slug) {
  if (isLoadingDetail) return;

  setIsCampaignModalOpen(true);
  void fetchCampaignDetail(slug);
}
const bootstrapDashboard = useCallback(async () => {
  setIsInitialLoading(true);
  setPageError("");

  try {
    const [healthResponse, campaignsResponse] = await Promise.all([
      getHealth().catch(() => null),
      getCampaigns(),
    ]);

    const list = campaignsResponse?.campaigns || [];

    setHealth(healthResponse);
    setCampaigns(list);

    const results = await Promise.allSettled(
      list.map((item) => getCampaignBySlug(item.slug))
    );

    const flowEntries = results.map((result, index) => [
      list[index].slug,
      result.status === "fulfilled"
        ? getCampaignFlowStatus(result.value)
        : "UNAVAILABLE",
    ]);

    setCampaignFlowBySlug((previous) => ({
      ...previous,
      ...Object.fromEntries(flowEntries),
    }));
  } catch (error) {
    setPageError(
      error.message || "Nu s-a putut încărca lista campaniilor."
    );
  } finally {
    setIsInitialLoading(false);
  }
}, []);

useEffect(() => {
  bootstrapDashboard();
}, [bootstrapDashboard]);

  const handleResetDemo = async () => {
    setIsResetting(true);
    setSuccessBanner("");
    setPageError("");
    try {
      await resetDemo();
      setFeedbackByDeliverable({});
      setErrorByDeliverable({});
      await bootstrapDashboard();
      setSuccessBanner("Baza de date a fost resetată la scenariul demo curat.");
    } catch (err) {
      setPageError(err.message || "Nu s-a putut reseta baza de date demo.");
    } finally {
      setIsResetting(false);
    }
  };

  async function handleSubmitBrief(payload, useDemo = false) {
    if (isParsing || isLoadingDemo) return;

    setIsParsing(!useDemo);
    setIsLoadingDemo(useDemo);
    setParseError("");
    setSuccessBanner("");

    try {
      const detail = useDemo
        ? await loadDemoBrief()
        : await parseBrief(payload);

      const created = detail.campaign;

      setCampaignDetail(detail);
      setSelectedSlug(created.slug);
      setCampaignFlowBySlug((previous) => ({
  ...previous,
  [created.slug]: getCampaignFlowStatus(detail),
}));

      setCampaigns((previous) => [
        {
          id: created.id,
          slug: created.slug,
          brand_name: created.brand_name,
          title: created.title,
          status: created.status,
          budget_eur: created.budget_eur,
          deadline_date: created.deadline_date,
          created_at: created.created_at,
        },
        ...previous.filter(
          (item) => item.slug !== created.slug
        ),
      ]);

      setSuccessBanner(
        "Brief-ul „" + created.title +
        "” a fost procesat și este disponibil agenției."
      );
    } catch (error) {
      setParseError(
        error.message || "Brief-ul nu a putut fi trimis."
      );
    } finally {
      setIsParsing(false);
      setIsLoadingDemo(false);
    }
  }

  const handleBrandDecision = async (deliverable, action) => {
    const comment = (feedbackByDeliverable[deliverable.id] || "").trim();

    if (action === "request_changes" && !comment) {
      setErrorByDeliverable((prev) => ({
        ...prev,
        [deliverable.id]:
          "Te rog completează feedback-ul cu motivele respingerii și ce trebuie modificat.",
      }));
      return;
    }

    setSubmittingId(deliverable.id);
    setErrorByDeliverable((prev) => ({ ...prev, [deliverable.id]: "" }));
    setSuccessBanner("");

    try {
      const res = await approveDeliverable(deliverable.id, {
        action,
        actor_role: "brand",
        review_comment:
          comment ||
          (action === "approve"
            ? "Videoclip aprobat de Brand pentru publicare."
            : ""),
      });

      setCampaignDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          deliverables: (prev.deliverables || []).map((item) =>
            item.id === deliverable.id
              ? {
                  ...item,
                  state: res.new_state,
                  approval_data: res.approval_data,
                }
              : item
          ),
        };
      });

      if (action === "approve") {
        setSuccessBanner(
          `Videoclipul creatorului ${deliverable.creator_name} (${deliverable.creator_handle}) a fost ACCEPTAT de Brand și sigilat SHA-256.`
        );
      } else {
        setSuccessBanner(
          `Videoclipul creatorului ${deliverable.creator_name} (${deliverable.creator_handle}) a fost RESPINS cu feedback. Statusul și motivele sunt vizibile acum pe pagina Creatorului și a Agenției.`
        );
      }
    } catch (err) {
      setErrorByDeliverable((prev) => ({
        ...prev,
        [deliverable.id]:
          err.message || "Nu s-a putut salva decizia brandului.",
      }));
    } finally {
      setSubmittingId(null);
    }
  };

  const handleShowLiveStats = async (deliverable) => {
    setLoadingLiveStatsId(deliverable.id);
    setLiveStatsErrorByDeliverable((prev) => ({
      ...prev,
      [deliverable.id]: "",
    }));

    try {
      const res = await getLiveStats(deliverable.id);
      setLiveStatsByDeliverable((prev) => ({
        ...prev,
        [deliverable.id]: res.live_stats,
      }));
      setLiveStatsVisibleByDeliverable((prev) => ({
        ...prev,
        [deliverable.id]: true,
      }));
      setCampaignDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          deliverables: (prev.deliverables || []).map((item) =>
            item.id === deliverable.id
              ? {
                  ...item,
                  submission_data: {
                    ...(item.submission_data || {}),
                    live_stats: res.live_stats,
                  },
                }
              : item
          ),
        };
      });
    } catch (err) {
      setLiveStatsErrorByDeliverable((prev) => ({
        ...prev,
        [deliverable.id]:
          err.message || "Nu s-au putut prelua statisticile live de pe YouTube.",
      }));
    } finally {
      setLoadingLiveStatsId(null);
    }
  };

  const campaign = campaignDetail?.campaign || null;
  const deliverables = campaignDetail?.deliverables || [];

  const aiPassedDeliverables = useMemo(
    () =>
      deliverables.filter(
        (item) =>
          Boolean(item.audit_result?.approved_for_brand) ||
          Boolean(item.submission_data?.live_url)
      ),
    [deliverables]
  );

  const approvedCount = useMemo(
    () =>
      deliverables.filter(
        (item) => getBrandStatusKey(item) === "BRAND_APPROVED"
      ).length,
    [deliverables]
  );

  const rejectedCount = useMemo(
    () =>
      deliverables.filter(
        (item) => getBrandStatusKey(item) === "BRAND_REJECTED"
      ).length,
    [deliverables]
  );

  const agencyBrief = campaign?.agency_brief || {};
  const creatorBrief = campaign?.creator_brief || {};

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <RoleSwitcher
        health={health}
        onResetDemo={handleResetDemo}
        resetting={isResetting}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Heading + Campaign Selector */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <BadgeCheck className="h-3.5 w-3.5" />
              Portal Brand
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
              Campaniile brandului
            </h1>
            <p className="mt-1 text-sm text-slate-400">
            Trimite un brief către agenție și selectează o campanie
            din listă pentru a vedea detaliile.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            

            <button
              type="button"
              onClick={bootstrapDashboard}
              disabled={isInitialLoading || isLoadingDetail}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  isInitialLoading || isLoadingDetail ? "animate-spin" : ""
                }`}
              />
              Refresh
            </button>
          </div>
        </div>

        {/* Banners */}
        {successBanner ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>{successBanner}</span>
          </div>
        ) : null}

        {pageError ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{pageError}</span>
          </div>
        ) : null}

          <BriefUploadForm
          onParseBrief={(payload) => handleSubmitBrief(payload)}
          onLoadDemoBrief={() => handleSubmitBrief(null, true)}
          isParsing={isParsing}
          isLoadingDemo={isLoadingDemo}
          error={parseError}
        />

       <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
  <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
    <h2 className="text-lg font-semibold text-white">
      Campanii lansate
    </h2>

    <span className="text-sm text-slate-400">
      {campaigns.length} campanii
    </span>
  </div>

  {isInitialLoading ? (
    <div
      role="status"
      className="flex items-center justify-center gap-3 px-5 py-10 text-sm text-slate-400"
    >
      <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
      Se încarcă lista campaniilor...
    </div>
  ) : campaigns.length === 0 ? (
    <div className="px-5 py-10 text-center">
      <ClipboardList className="mx-auto h-8 w-8 text-slate-500" />

      <p className="mt-3 text-sm text-slate-400">
        Nu există campanii încă. Trimite primul brief
        folosind formularul de mai sus.
      </p>
    </div>
  ) : (
    <div className="divide-y divide-slate-800">
      {campaigns.map((item) => (
        <article
          key={item.id}
          className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-300">
              {item.brand_name}
            </p>

            <h3 className="mt-1 font-semibold text-white">
              {item.title}
            </h3>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isLoadingDetail || isParsing || isLoadingDemo}
              onClick={() => handleSelectCampaign(item.slug)}
              aria-haspopup="dialog"
              aria-label={`Selectează campania ${item.title}`}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Selectează campanie
            </button>

            <CampaignFlowBadge
  status={campaignFlowBySlug[item.slug]}
/>
          </div>
        </article>
      ))}
    </div>
  )}
</section>

{isCampaignModalOpen ? (
  <CampaignDetailsModal
    title={
      campaigns.find((item) => item.slug === selectedSlug)?.title ||
      "Detalii campanie"
    }
    onClose={() => setIsCampaignModalOpen(false)}
  >
    {successBanner ? (
      <div
        role="status"
        className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
      >
        {successBanner}
      </div>
    ) : null}

    {isLoadingDetail ? (
      <div
        role="status"
        className="flex items-center justify-center gap-3 py-12 text-sm text-slate-400"
      >
        <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
        Se încarcă detaliile campaniei...
      </div>
    ) : !campaign ? (
      <div
        role="alert"
        className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-4 text-sm text-rose-200"
      >
        {pageError || "Detaliile campaniei nu sunt disponibile."}
      </div>
    ) : (
      <>
            {/* 1. Brief Status & KPI Strip */}
            <section className="space-y-4">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="text-xs text-slate-400">Status Brief</div>
                  <div className="mt-2 flex items-center gap-2">
                    <CampaignFlowBadge />
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    {approvedCount} acceptate · {rejectedCount} respinse
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="text-xs text-slate-400">Creatori Aleși</div>
                  <div className="mt-1 text-2xl font-bold text-indigo-400">
                    {deliverables.length}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Selectați de agenție &amp; AI
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="text-xs text-slate-400">
                    Video-uri Trecute de Filtrul AI
                  </div>
                  <div className="mt-1 text-2xl font-bold text-emerald-400">
                    {aiPassedDeliverables.length}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Gata pentru review Brand
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="text-xs text-slate-400">
                    Buget &amp; Termen Limită
                  </div>
                  <div className="mt-1 text-xl font-bold text-white">
                    {Number(campaign.budget_eur || 0).toLocaleString("ro-RO")} €
                  </div>
                  <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-400">
                    <Calendar className="h-3.5 w-3.5 text-slate-500" />
                    Deadline: {campaign.deadline_date || "—"}
                  </p>
                </div>
              </div>

              {/* Brief Overview Card */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      {campaign.brand_name}
                    </p>
                    <h2 className="mt-1 text-lg font-bold text-white">
                      {campaign.title}
                    </h2>
                  </div>
                  <CampaignFlowBadge />
                </div>

                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Rezumat Strategic Brief
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-200">
                      {agencyBrief.strategic_summary ||
                        "Brief procesat și activat pentru selecția creatorilor."}
                    </p>
                    {agencyBrief.target_audience ? (
                      <p className="mt-2.5 text-xs text-slate-400">
                        <strong className="text-slate-300">Audiență:</strong>{" "}
                        {agencyBrief.target_audience}
                      </p>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Cerințe Obligatorii Verificate de AI
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                      {(creatorBrief.mandatory_rules || []).length > 0 ? (
                        creatorBrief.mandatory_rules.map((rule, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                            <span>{rule}</span>
                          </li>
                        ))
                      ) : (
                        <li className="text-slate-500">
                          Nu există reguli obligatorii definite.
                        </li>
                      )}
                    </ul>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Chosen Creators Section */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Creatori Aleși pentru Campanie ({deliverables.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Lista creatorilor selectați în urma filtrării de metrici și
                    a matching-ului semantic AI
                  </p>
                </div>
              </div>

              {deliverables.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center text-sm text-slate-400">
                  Niciun creator alocat încă acestei campanii.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {deliverables.map((item) => {
                    const assignment = item.assignment_data || {};
                    const brandStatusKey = getBrandStatusKey(item);
                    const passedAI = Boolean(
                      item.audit_result?.approved_for_brand
                    );

                    return (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-bold text-white">
                                {item.creator_name}
                              </h3>
                              <p className="text-xs font-medium text-indigo-300">
                                {item.creator_handle}
                              </p>
                            </div>
                            <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/15 px-2 py-0.5 text-xs font-bold text-indigo-300 ring-1 ring-indigo-500/30">
                              <Award className="h-3 w-3" />
                              {assignment.match_score ?? 0}/100
                            </span>
                          </div>

                          <p className="mt-2.5 text-xs leading-relaxed text-slate-400">
                            {assignment.match_reason ||
                              "Selectat pe baza potrivirii cu brieful campaniei."}
                          </p>

                          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <DollarSign className="h-3 w-3" />
                              {Number(assignment.fee_eur || 0).toLocaleString(
                                "ro-RO"
                              )}{" "}
                              EUR
                            </span>
                            <span>·</span>
                            <span>{assignment.format || "Reel"}</span>
                            <span>·</span>
                            <span>
                              {formatPublishMode(assignment.publish_mode)}
                            </span>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                          <StateBadge value={item.state} />

                          {brandStatusKey ? (
                            <StateBadge value={brandStatusKey} />
                          ) : item.audit_result ? (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                              Audit AI: {item.audit_result.compliance_score}/100
                              {passedAI ? "" : " (în refacere)"}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500">
                              Așteaptă draft video
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 3. AI-Passed Videos for Brand Approval / Rejection */}
            <section className="rounded-2xl border border-emerald-500/25 bg-slate-900/70 p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                    <Film className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Videoclipuri care au trecut filtrul AI (
                      {aiPassedDeliverables.length})
                    </h2>
                    <p className="text-xs text-slate-400">
                      Doar livrabilele validate de auditul multimodal Gemini (
                      <code className="text-slate-300">
                        approved_for_brand = true
                      </code>
                      ) ajung aici pentru aprobare finală sau respingere cu
                      feedback.
                    </p>
                  </div>
                </div>
              </div>

              {aiPassedDeliverables.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-10 text-center">
                  <Sparkles className="mx-auto h-7 w-7 text-slate-500" />
                  <h3 className="mt-3 text-sm font-semibold text-white">
                    Niciun videoclip nu a trecut încă filtrul AI
                  </h3>
                  <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-400">
                    Mergi în tab-ul <strong className="text-slate-200">Creator</strong>,
                    încarcă un draft video (sau folosește simularea rapidă
                    „Pass”) și rulează auditul AI. Videoclipurile aprobate de AI
                    vor apărea automat aici pentru decizia Brandului.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {aiPassedDeliverables.map((item) => {
                    const submission = item.submission_data || {};
                    const audit = item.audit_result || {};
                    const approval = item.approval_data || null;
                    const brandStatusKey = getBrandStatusKey(item);
                    const isBrandApproved = brandStatusKey === "BRAND_APPROVED";
                    const isBrandRejected = brandStatusKey === "BRAND_REJECTED";
                    const mediaSrc = getMediaUrl(submission.draft_media_url);
                    const isSubmitting = submittingId === item.id;
                    const feedbackValue =
                      feedbackByDeliverable[item.id] ?? "";
                    const itemError = errorByDeliverable[item.id] || "";

                    return (
                      <article
                        key={item.id}
                        className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5"
                      >
                        {/* Top Header */}
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-bold text-white">
                                {item.creator_name}
                              </h3>
                              <span className="text-xs font-medium text-indigo-300">
                                {item.creator_handle}
                              </span>
                              <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                                {item.id}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-400">
                              Format: {item.assignment_data?.format || "Reel"} ·{" "}
                              {formatPublishMode(
                                item.assignment_data?.publish_mode
                              )}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                              <Sparkles className="h-3.5 w-3.5" />
                              Audit AI: {audit.compliance_score ?? 0}/100
                            </span>
                            {brandStatusKey ? (
                              <StateBadge value={brandStatusKey} />
                            ) : null}
                            {submission.live_url ? (
                              <StateBadge value="PUBLISHED" />
                            ) : null}
                          </div>
                        </div>

                        {/* Content Grid: Video + Texts + AI Findings */}
                        <div className="mt-4 grid gap-5 lg:grid-cols-12">
                          {/* Video Preview */}
                          <div className="space-y-3 lg:col-span-5">
                            <div className="overflow-hidden rounded-xl border border-slate-800 bg-black">
                              {mediaSrc ? (
                                <video
                                  key={mediaSrc}
                                  controls
                                  preload="metadata"
                                  src={mediaSrc}
                                  className="aspect-video w-full bg-black object-contain"
                                >
                                  Browserul nu suportă redarea video.
                                </video>
                              ) : (
                                <div className="flex aspect-video items-center justify-center text-xs text-slate-500">
                                  Fără fișier video atașat
                                </div>
                              )}
                            </div>

                            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs">
                              <div>
                                <span className="font-semibold text-slate-400">
                                  Descriere (Caption):
                                </span>
                                <p className="mt-1 text-slate-200">
                                  {submission.caption_text || "—"}
                                </p>
                              </div>
                              <div className="border-t border-slate-800 pt-2">
                                <span className="font-semibold text-slate-400">
                                  Comentariu fixat (Pinned Comment):
                                </span>
                                <p className="mt-1 text-slate-200">
                                  {submission.pinned_comment_text || "—"}
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Right Side: AI Summary + Current Decision + Action Form */}
                          <div className="flex flex-col justify-between space-y-4 lg:col-span-7">
                            <div className="space-y-3">
                              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                                  Rezumat Filtru AI
                                </p>
                                <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                                  {audit.summary ||
                                    "Videoclipul respectă cerințele din brief."}
                                </p>

                                {Array.isArray(audit.findings) &&
                                audit.findings.length > 0 ? (
                                  <ul className="mt-3 space-y-1.5">
                                    {audit.findings.map((finding, idx) => (
                                      <li
                                        key={`${finding.rule}-${idx}`}
                                        className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-2.5 py-1.5 text-xs"
                                      >
                                        <StateBadge value={finding.status} />
                                        <span className="font-mono text-[11px] text-indigo-300">
                                          {finding.timestamp || "00:00"}
                                        </span>
                                        <span className="font-medium text-slate-200">
                                          {finding.rule}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                ) : null}
                              </div>

                              {/* Current Brand Decision Status */}
                              {isBrandApproved && approval ? (
                                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-4">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
                                      <ShieldCheck className="h-4 w-4" />
                                      Acceptat de Brand · Sigilat SHA-256
                                    </span>
                                    {approval.approved_at ? (
                                      <span className="text-xs text-emerald-200/70">
                                        {approval.approved_at}
                                      </span>
                                    ) : null}
                                  </div>
                                  {approval.review_comment ? (
                                    <p className="mt-2 text-sm text-slate-200">
                                      <strong className="text-emerald-200">
                                        Notă Brand:
                                      </strong>{" "}
                                      {approval.review_comment}
                                    </p>
                                  ) : null}
                                  {approval.approval_hash ? (
                                    <p className="mt-2 break-all rounded-lg border border-emerald-500/20 bg-slate-950/70 px-2.5 py-1.5 font-mono text-[11px] text-emerald-200">
                                      SHA-256: {approval.approval_hash}
                                    </p>
                                  ) : null}
                                </div>
                              ) : null}

                              {isBrandRejected && approval ? (
                                <div className="rounded-xl border border-rose-500/30 bg-rose-950/25 p-4">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose-300">
                                      <MessageSquareWarning className="h-4 w-4" />
                                      Respins de Brand · Necesită modificări
                                    </span>
                                    {approval.reviewed_at ? (
                                      <span className="text-xs text-rose-200/70">
                                        {approval.reviewed_at}
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="mt-2 text-sm text-rose-100">
                                    <strong className="text-rose-300">
                                      Motive / Ce trebuie modificat:
                                    </strong>{" "}
                                    {approval.review_comment}
                                  </p>
                                </div>
                              ) : null}
                            </div>

                            {/* Decision Controls */}
                            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                              <label
                                htmlFor={`brand-feedback-${item.id}`}
                                className="block text-xs font-semibold text-slate-300"
                              >
                                Feedback Brand (obligatoriu la respingere —
                                menționează exact ce trebuie modificat)
                              </label>
                              <textarea
                                id={`brand-feedback-${item.id}`}
                                rows={3}
                                value={feedbackValue}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFeedbackByDeliverable((prev) => ({
                                    ...prev,
                                    [item.id]: val,
                                  }));
                                  if (itemError) {
                                    setErrorByDeliverable((prev) => ({
                                      ...prev,
                                      [item.id]: "",
                                    }));
                                  }
                                }}
                                placeholder="Ex: Te rog să mărești vizibilitatea logo-ului în primele 3 secunde și să ajustezi tonul din final..."
                                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none focus:border-emerald-500"
                              />

                              {itemError ? (
                                <p className="mt-2 text-xs text-rose-300">
                                  {itemError}
                                </p>
                              ) : null}

                              <div className="mt-3 flex flex-wrap items-center gap-3">
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() =>
                                    handleBrandDecision(item, "approve")
                                  }
                                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isSubmitting ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="h-4 w-4" />
                                  )}
                                  Acceptă videoclipul
                                </button>

                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={() =>
                                    handleBrandDecision(item, "request_changes")
                                  }
                                  className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isSubmitting ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <XCircle className="h-4 w-4" />
                                  )}
                                  Respinge &amp; cere modificări
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Live Post Received from Creator: Link + Automatic AI Compliance Audit + Live Stats Button */}
                        {submission.live_url ? (
                          <div className="mt-5 space-y-4 rounded-2xl border border-indigo-500/35 bg-indigo-950/15 p-5">
                            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-indigo-500/20 pb-4">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300">
                                  <Link2 className="h-3.5 w-3.5" />
                                  Postare Live primită de la Creator (YouTube Shorts)
                                </div>
                                <a
                                  href={submission.live_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-1.5 inline-flex items-center gap-1.5 break-all text-sm font-semibold text-white underline decoration-indigo-400/60 underline-offset-4 hover:text-indigo-200"
                                >
                                  {submission.live_url}
                                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                                </a>
                                {submission.live_metadata ? (
                                  <p className="mt-1.5 text-xs text-slate-300">
                                    <strong className="text-white">
                                      {submission.live_metadata.title || "Fără titlu"}
                                    </strong>
                                    {submission.live_metadata.channel_title
                                      ? ` · Canal: ${submission.live_metadata.channel_title}`
                                      : ""}
                                    {submission.live_metadata.privacy_status
                                      ? ` · ${formatPrivacyStatus(
                                          submission.live_metadata.privacy_status
                                        )}`
                                      : ""}
                                  </p>
                                ) : null}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {submission.live_audit_result ? (
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                                      submission.live_audit_result
                                        .approved_for_brand
                                        ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                                        : "border-amber-500/35 bg-amber-500/15 text-amber-200"
                                    }`}
                                  >
                                    <Sparkles className="h-3.5 w-3.5" />
                                    Audit AI Live:{" "}
                                    {submission.live_audit_result
                                      .compliance_score ?? 0}
                                    /100
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            {/* Automatic Live AI Compliance Audit */}
                            {submission.live_audit_result ? (
                              <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                                    Verificare AI automată pe baza Brief-ului
                                  </p>
                                  <span className="text-[11px] text-slate-400">
                                    {submission.live_audit_result.video_analyzed
                                      ? "Analiză completă: Video + Audio + Metadate YouTube"
                                      : "Analiză pe Metadate + Descriere + Comentarii YouTube (video Unlisted)"}
                                  </span>
                                </div>

                                <p className="mt-2 text-sm leading-relaxed text-slate-200">
                                  {submission.live_audit_result.summary}
                                </p>

                                {Array.isArray(
                                  submission.live_audit_result.findings
                                ) &&
                                submission.live_audit_result.findings.length >
                                  0 ? (
                                  <ul className="mt-3 space-y-2">
                                    {submission.live_audit_result.findings.map(
                                      (finding, idx) => (
                                        <li
                                          key={`live-${finding.rule}-${idx}`}
                                          className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
                                        >
                                          <div className="flex flex-wrap items-center gap-2">
                                            <StateBadge value={finding.status} />
                                            <span className="font-mono text-[11px] text-indigo-300">
                                              {finding.timestamp || "metadata"}
                                            </span>
                                            <span className="font-semibold text-slate-200">
                                              {finding.rule}
                                            </span>
                                          </div>
                                          {finding.reason ? (
                                            <p className="mt-1.5 text-slate-400">
                                              {finding.reason}
                                            </p>
                                          ) : null}
                                        </li>
                                      )
                                    )}
                                  </ul>
                                ) : null}
                              </div>
                            ) : null}

                            {/* Live Statistics Zone with "Afișează statistici live" Button */}
                            <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                                    <BarChart3 className="h-3.5 w-3.5" />
                                    Statistici Live YouTube Shorts
                                  </p>
                                  <p className="mt-0.5 text-xs text-slate-400">
                                    Date preluate în timp real prin YouTube Data
                                    API v3
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  disabled={loadingLiveStatsId === item.id}
                                  onClick={() => handleShowLiveStats(item)}
                                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {loadingLiveStatsId === item.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <BarChart3 className="h-3.5 w-3.5" />
                                  )}
                                  {liveStatsVisibleByDeliverable[item.id]
                                    ? "Actualizează statistici live"
                                    : "Afișează statistici live"}
                                </button>
                              </div>

                              {liveStatsErrorByDeliverable[item.id] ? (
                                <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
                                  {liveStatsErrorByDeliverable[item.id]}
                                </p>
                              ) : null}

                              {liveStatsVisibleByDeliverable[item.id] ? (
                                (() => {
                                  const stats =
                                    liveStatsByDeliverable[item.id] ||
                                    submission.live_stats ||
                                    {};
                                  return (
                                    <div className="mt-4 space-y-3">
                                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                                          <div className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                            <Eye className="h-3.5 w-3.5 text-indigo-400" />
                                            Vizualizări
                                          </div>
                                          <div className="mt-1 text-lg font-bold text-white">
                                            {formatMetricNumber(stats.views)}
                                          </div>
                                        </div>

                                        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                                          <div className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                            <ThumbsUp className="h-3.5 w-3.5 text-emerald-400" />
                                            Like-uri
                                          </div>
                                          <div className="mt-1 text-lg font-bold text-white">
                                            {formatMetricNumber(stats.likes)}
                                          </div>
                                        </div>

                                        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                                          <div className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                            <MessageSquare className="h-3.5 w-3.5 text-violet-400" />
                                            Comentarii
                                          </div>
                                          <div className="mt-1 text-lg font-bold text-white">
                                            {formatMetricNumber(
                                              stats.comments_count
                                            )}
                                          </div>
                                        </div>

                                        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                                          <div className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                            <TrendingUp className="h-3.5 w-3.5 text-amber-400" />
                                            Engagement Rate
                                          </div>
                                          <div className="mt-1 text-lg font-bold text-emerald-300">
                                            {formatMetricNumber(
                                              stats.engagement_rate,
                                              "%"
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                                        <span>
                                          Publicat:{" "}
                                          <strong className="text-slate-300">
                                            {stats.published_at || "—"}
                                          </strong>
                                          {typeof stats.duration_seconds ===
                                          "number"
                                            ? ` · Durată: ${stats.duration_seconds}s`
                                            : ""}
                                          {" · "}
                                          {formatPrivacyStatus(
                                            stats.privacy_status
                                          )}
                                        </span>
                                        {stats.fetched_at ? (
                                          <span>
                                            Actualizat live: {stats.fetched_at}
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>
                                  );
                                })()
                              ) : null}
                            </div>
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              )}
                     </section>
          </>
        )}
      </CampaignDetailsModal>
    ) : null}
      </main>
    </div>
  );
}
