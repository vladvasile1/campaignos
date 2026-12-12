"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  FolderKanban,
  Loader2,
  PlusCircle,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import RoleSwitcher from "@/components/shared/RoleSwitcher";
import StateBadge from "@/components/shared/StateBadge";
import BriefUploadForm from "@/components/agency/BriefUploadForm";
import BriefDualSummary from "@/components/agency/BriefDualSummary";
import CreatorMatchList from "@/components/agency/CreatorMatchList";
import {
  getCampaignBySlug,
  getCampaigns,
  getHealth,
  loadDemoBrief,
  parseBrief,
  resetDemo,
  updateDeliverableAssignment,
} from "@/lib/api";

export default function AgencyDashboardPage() {
  const [health, setHealth] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [campaignDetail, setCampaignDetail] = useState(null);

  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [updatingDeliverableId, setUpdatingDeliverableId] = useState(null);

  const [parseError, setParseError] = useState("");
  const [pageError, setPageError] = useState("");
  const [successBanner, setSuccessBanner] = useState("");

  const fetchCampaignDetail = useCallback(async (slug) => {
    if (!slug) {
      setCampaignDetail(null);
      return;
    }
    setIsLoadingDetail(true);
    setPageError("");
    try {
      const detail = await getCampaignBySlug(slug);
      setCampaignDetail(detail);
      setSelectedSlug(slug);
    } catch (err) {
      setPageError(err.message || "Nu s-au putut încărca detaliile campaniei.");
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  const bootstrapDashboard = useCallback(async () => {
    setIsInitialLoading(true);
    setPageError("");
    try {
      const [healthRes, campaignsRes] = await Promise.all([
        getHealth().catch(() => null),
        getCampaigns(),
      ]);
      setHealth(healthRes);
      const list = campaignsRes?.campaigns || [];
      setCampaigns(list);
      if (list.length > 0) {
        await fetchCampaignDetail(list[0].slug);
      } else {
        setCampaignDetail(null);
      }
    } catch (err) {
      setPageError(
        err.message ||
          "Nu s-a putut contacta backend-ul FastAPI. Verifică dacă serverul rulează pe portul 8000."
      );
    } finally {
      setIsInitialLoading(false);
    }
  }, [fetchCampaignDetail]);

  useEffect(() => {
    bootstrapDashboard();
  }, [bootstrapDashboard]);

  const handleParseBrief = async ({ brief_text, brief_file, deadline_date }) => {
    setIsParsing(true);
    setParseError("");
    setSuccessBanner("");
    try {
      const detail = await parseBrief({ brief_text, brief_file, deadline_date });
      setCampaignDetail(detail);
      setSelectedSlug(detail.campaign.slug);

      const refreshed = await getCampaigns().catch(() => null);
      if (refreshed?.campaigns) {
        setCampaigns(refreshed.campaigns);
      } else {
        setCampaigns((prev) => [
          {
            id: detail.campaign.id,
            slug: detail.campaign.slug,
            brand_name: detail.campaign.brand_name,
            title: detail.campaign.title,
            status: detail.campaign.status,
            budget_eur: detail.campaign.budget_eur,
            deadline_date: detail.campaign.deadline_date,
            created_at: detail.campaign.created_at,
          },
          ...prev.filter((c) => c.slug !== detail.campaign.slug),
        ]);
      }

      setSuccessBanner(
        `Brief parsat cu succes! Campania "${detail.campaign.title}" a fost creată cu ${detail.deliverables.length} creatori selectați.`
      );
    } catch (err) {
      setParseError(err.message || "Eroare la parsarea brief-ului.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleLoadDemoBrief = async () => {
    setIsLoadingDemo(true);
    setParseError("");
    setSuccessBanner("");
    try {
      const detail = await loadDemoBrief();
      setCampaignDetail(detail);
      setSelectedSlug(detail.campaign.slug);

      const refreshed = await getCampaigns().catch(() => null);
      if (refreshed?.campaigns) {
        setCampaigns(refreshed.campaigns);
      }

      setSuccessBanner(
        `Scenariul demo "${detail.campaign.title}" a fost încărcat instant.`
      );
    } catch (err) {
      setParseError(err.message || "Nu s-a putut încărca campania demo.");
    } finally {
      setIsLoadingDemo(false);
    }
  };

  const handleUpdateAssignment = async (deliverable_id, payload) => {
    setUpdatingDeliverableId(deliverable_id);
    try {
      const updated = await updateDeliverableAssignment(deliverable_id, payload);
      setCampaignDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          deliverables: prev.deliverables.map((d) => (d.id === deliverable_id ? updated : d)),
        };
      });
    } finally {
      setUpdatingDeliverableId(null);
    }
  };

  const handleResetDemo = async () => {
    setIsResetting(true);
    setSuccessBanner("");
    setPageError("");
    try {
      await resetDemo();
      await bootstrapDashboard();
      setSuccessBanner("Baza de date a fost resetată la scenariul demo curat.");
    } catch (err) {
      setPageError(err.message || "Nu s-a putut reseta baza de date demo.");
    } finally {
      setIsResetting(false);
    }
  };

  const deliverables = campaignDetail?.deliverables || [];
  const totalAllocatedBudget = deliverables.reduce(
    (sum, item) => sum + Number(item.assignment_data?.fee_eur || 0),
    0
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <RoleSwitcher
        health={health}
        onResetDemo={handleResetDemo}
        resetting={isResetting}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Top Heading + Campaign Selector */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
              <Briefcase className="h-3.5 w-3.5" />
              Dashboard Agenție
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
              Brief Parser &amp; Campaign Command Center
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
              <FolderKanban className="h-4 w-4 text-indigo-400" />
              <label htmlFor="campaign-selector" className="sr-only">
                Selectează campania
              </label>
              <select
                id="campaign-selector"
                value={selectedSlug}
                onChange={(e) => fetchCampaignDetail(e.target.value)}
                disabled={campaigns.length === 0 || isLoadingDetail}
                className="bg-transparent text-sm font-medium text-slate-100 outline-none"
              >
                {campaigns.length === 0 ? (
                  <option value="" className="bg-slate-900 text-slate-400">
                    Nicio campanie încă
                  </option>
                ) : (
                  campaigns.map((cmp) => (
                    <option key={cmp.slug} value={cmp.slug} className="bg-slate-900 text-slate-100">
                      {cmp.brand_name} — {cmp.title}
                    </option>
                  ))
                )}
              </select>
            </div>

            <button
              type="button"
              onClick={bootstrapDashboard}
              disabled={isInitialLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
              title="Reîncarcă lista de campanii"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isInitialLoading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Banners */}
        {successBanner ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{successBanner}</span>
          </div>
        ) : null}

        {pageError ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{pageError}</span>
          </div>
        ) : null}

        {/* Brief Upload & AI Parser Execution */}
        <BriefUploadForm
          onParseBrief={handleParseBrief}
          onLoadDemoBrief={handleLoadDemoBrief}
          isParsing={isParsing}
          isLoadingDemo={isLoadingDemo}
          error={parseError}
        />

        {/* Quick KPI Strip for Selected Campaign */}
        {campaignDetail?.campaign ? (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="text-xs text-slate-400">Campanii în DB</div>
              <div className="mt-1 text-2xl font-bold text-white">{campaigns.length}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="text-xs text-slate-400">Creatori Selectați</div>
              <div className="mt-1 text-2xl font-bold text-indigo-400">{deliverables.length}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="text-xs text-slate-400">Buget Alocat / Total</div>
              <div className="mt-1 text-xl font-bold text-emerald-400">
                {totalAllocatedBudget.toLocaleString("ro-RO")} /{" "}
                {Number(campaignDetail.campaign.budget_eur || 0).toLocaleString("ro-RO")} €
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="text-xs text-slate-400">Status Campanie</div>
              <div className="mt-2">
                <StateBadge value={campaignDetail.campaign.status} />
              </div>
            </div>
          </div>
        ) : null}

        {/* Campaign Dual Summary + Matched Creators */}
        {isInitialLoading || isLoadingDetail ? (
          <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/50 py-16 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
            Se încarcă datele campaniei...
          </div>
        ) : campaignDetail?.campaign ? (
          <>
            <BriefDualSummary campaign={campaignDetail.campaign} />
            <CreatorMatchList
              deliverables={deliverables}
              onUpdateAssignment={handleUpdateAssignment}
              updatingId={updatingDeliverableId}
            />
          </>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-14 text-center">
            <PlusCircle className="h-8 w-8 text-slate-500" />
            <h3 className="mt-3 text-base font-semibold text-white">
              Încarcă primul brief pentru a genera cele 2 rezumate
            </h3>
            <p className="mt-1 max-w-md text-sm text-slate-400">
              Folosește formularul de mai sus pentru a încărca un fișier <code>.pdf</code> /{" "}
              <code>.txt</code> sau text brut și a rula agentul <code>brief_parser.py</code>.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
