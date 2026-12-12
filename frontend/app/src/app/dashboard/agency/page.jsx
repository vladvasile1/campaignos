"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from "lucide-react";

import RoleSwitcher from "@/components/shared/RoleSwitcher";
import BriefDualSummary from "@/components/agency/BriefDualSummary";
import CreatorMatchList, {
  isBriefSent,
} from "@/components/agency/CreatorMatchList";

import {
  getCampaignBySlug,
  getCampaigns,
  getCreators,
  getHealth,
  resetDemo,
  sendCreatorBrief,
  updateDeliverableAssignment,
} from "@/lib/api";

function formatMoney(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }

  return `${value.toLocaleString("ro-RO")} EUR`;
}

function AgencyBriefModal({ title, onClose, children }) {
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
      aria-labelledby="agency-brief-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 m-auto max-h-[90vh] w-[95vw] max-w-7xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-0 text-slate-100 shadow-2xl backdrop:bg-black/75"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-800 bg-slate-950 px-5 py-4">
        <h2
          id="agency-brief-modal-title"
          className="min-w-0 break-words text-lg font-semibold text-white"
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

export default function AgencyDashboardPage() {
  const [health, setHealth] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [creatorsById, setCreatorsById] = useState({});
  const [selectedSlug, setSelectedSlug] = useState("");
  const [campaignDetail, setCampaignDetail] = useState(null);
  const [isBriefModalOpen, setIsBriefModalOpen] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [sendingId, setSendingId] = useState(null);

  const [pageError, setPageError] = useState("");
  const [successBanner, setSuccessBanner] = useState("");

  const busy =
    isInitialLoading ||
    isLoadingDetail ||
    isResetting ||
    updatingId !== null ||
    sendingId !== null;

  const bootstrapDashboard = useCallback(async () => {
    setIsInitialLoading(true);
    setPageError("");

    try {
      const [healthResponse, campaignsResponse, creatorsResponse] =
        await Promise.all([
          getHealth().catch(() => null),
          getCampaigns(),
          getCreators().catch(() => null),
        ]);

      const list = campaignsResponse?.campaigns || [];

      setHealth(healthResponse);
      setCampaigns(list);

      if (creatorsResponse) {
        setCreatorsById(
          Object.fromEntries(
            (creatorsResponse.creators || []).map((creator) => [
              creator.id,
              creator,
            ])
          )
        );
      }

      return list;
    } catch (error) {
      setPageError(
        error.message || "Nu s-a putut încărca lista briefurilor."
      );

      return null;
    } finally {
      setIsInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    bootstrapDashboard();
  }, [bootstrapDashboard]);

  const fetchCampaignDetail = useCallback(async (slug) => {
    if (!slug) return;

    setSelectedSlug(slug);
    setCampaignDetail(null);
    setIsLoadingDetail(true);
    setPageError("");
    setSuccessBanner("");

    try {
      const detail = await getCampaignBySlug(slug);
      setCampaignDetail(detail);
    } catch (error) {
      setPageError(
        error.message || "Nu s-au putut încărca detaliile brief-ului."
      );
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  function handleSelectBrief(slug) {
  if (busy) return;

  setIsBriefModalOpen(true);
  void fetchCampaignDetail(slug);
}

  async function handleRefresh() {
    if (busy) return;

    const list = await bootstrapDashboard();
    if (!list) return;

    if (selectedSlug && list.some((item) => item.slug === selectedSlug)) {
      await fetchCampaignDetail(selectedSlug);
    } else {
      setSelectedSlug("");
      setCampaignDetail(null);
    }
  }

  function applyUpdatedDeliverable(updated) {
    setCampaignDetail((previous) => {
      if (
        !previous ||
        previous.campaign.id !== updated.campaign_id
      ) {
        return previous;
      }

      return {
        ...previous,
        deliverables: (previous.deliverables || []).map((item) =>
          item.id === updated.id ? updated : item
        ),
      };
    });
  }

  async function handleUpdateAssignment(deliverable_id, payload) {
    setUpdatingId(deliverable_id);
    setSuccessBanner("");

    try {
      const updated = await updateDeliverableAssignment(
        deliverable_id,
        payload
      );

      applyUpdatedDeliverable(updated);
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleSendBrief(deliverable_id, payload) {
    setSendingId(deliverable_id);
    setSuccessBanner("");

    try {
      const updated = await sendCreatorBrief(
        deliverable_id,
        payload
      );

      if (!isBriefSent(updated)) {
        throw new Error(
          "Backendul nu a confirmat trimiterea. Reîncarcă brief-ul pentru verificare."
        );
      }

      applyUpdatedDeliverable(updated);

      setSuccessBanner(
        `Creatorul ${updated.creator_name} (${updated.creator_handle}) a fost acceptat. Brief-ul video este disponibil în spațiul lui.`
      );
    } finally {
      setSendingId(null);
    }
  }

  async function handleResetDemo() {
    if (busy) return;

    setIsResetting(true);
    setSuccessBanner("");
    setPageError("");

    try {
      await resetDemo();

      setSelectedSlug("");
      setCampaignDetail(null);

      await bootstrapDashboard();

      setSuccessBanner(
        "Baza de date a fost resetată la scenariul demo."
      );
    } catch (error) {
      setPageError(
        error.message || "Nu s-a putut reseta scenariul demo."
      );
    } finally {
      setIsResetting(false);
    }
  }

  const deliverables = campaignDetail?.deliverables || [];
  const sentCount = deliverables.filter(isBriefSent).length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <RoleSwitcher
        health={health}
        onResetDemo={handleResetDemo}
        resetting={isResetting}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-400">
              <Briefcase className="h-4 w-4" />
              Spațiul agenției
            </p>

            <h1 className="mt-2 text-2xl font-bold text-white">
              Briefuri primite și selecția creatorilor
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              Selectează un brief, verifică recomandările AI și
              trimite instrucțiunile video creatorilor acceptați.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                isInitialLoading || isLoadingDetail ? "animate-spin" : ""
              }`}
            />
            Actualizează
          </button>
        </header>

        {pageError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {pageError}
          </div>
        ) : null}

        {successBanner ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            {successBanner}
          </div>
        ) : null}

        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
            <h2 className="font-semibold text-white">
              Briefuri primite de la Brand
            </h2>
            <span className="text-sm text-slate-400">
              {campaigns.length}
            </span>
          </div>

          {isInitialLoading ? (
            <p
              role="status"
              className="flex items-center justify-center gap-2 p-8 text-sm text-slate-400"
            >
              <Loader2 className="h-4 w-4 animate-spin" />
              Se încarcă briefurile...
            </p>
          ) : campaigns.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-400">
              Briefurile trimise din pagina Brand vor apărea aici.
            </p>
          ) : (
            <div className="divide-y divide-slate-800">
              {campaigns.map((item) => (
                <article
                  key={item.id}
                  className={`flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
                    selectedSlug === item.slug
                      ? "bg-indigo-500/5"
                      : ""
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase text-indigo-300">
                      {item.brand_name}
                    </p>
                    <h3 className="mt-1 font-semibold text-white">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-xs text-slate-400">
                      Buget: {formatMoney(item.budget_eur)}
                      {" · "}
                      Termen: {item.deadline_date || "—"}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={selectedSlug === item.slug}
                    onClick={() => handleSelectBrief(item.slug)}
                    className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Selectează brief
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        {isBriefModalOpen ? (
  <AgencyBriefModal
    title={
      campaigns.find((item) => item.slug === selectedSlug)?.title ||
      "Detalii brief"
    }
    onClose={() => setIsBriefModalOpen(false)}
  >
    {successBanner ? (
      <div
        role="status"
        className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200"
      >
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        {successBanner}
      </div>
    ) : null}

    {isLoadingDetail ? (
      <div
        role="status"
        className="flex items-center justify-center gap-3 py-12 text-sm text-slate-400"
      >
        <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
        Se încarcă brief-ul și recomandările AI...
      </div>
    ) : campaignDetail?.campaign ? (
      <>
            <BriefDualSummary
              key={campaignDetail.campaign.id}
              campaign={campaignDetail.campaign}
            />

            <p className="text-sm text-slate-400">
              {deliverables.length} creatori recomandați
              {" · "}
              {sentCount} creatori acceptați cu brief trimis
            </p>

            <CreatorMatchList
              key={campaignDetail.campaign.id}
              deliverables={deliverables}
              creatorsById={creatorsById}
              onUpdateAssignment={handleUpdateAssignment}
              onSendBrief={handleSendBrief}
              updatingId={updatingId}
              sendingId={sendingId}
            />
                    </>
        ) : (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {pageError || "Detaliile brief-ului nu sunt disponibile."}
          </div>
        )}
      </AgencyBriefModal>
    ) : null}
      </main>
    </div>
  );
}