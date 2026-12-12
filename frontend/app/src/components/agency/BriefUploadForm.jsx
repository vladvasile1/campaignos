"use client";

import { useRef, useState } from "react";
import {
  FileText,
  UploadCloud,
  Sparkles,
  Calendar,
  X,
  Zap,
  Loader2,
  AlertCircle,
  ClipboardPaste,
} from "lucide-react";

const SAMPLE_BRIEF_TEXT = `BRIEF CAMPANIE SPONSOR — VOLTEDGE ENERGY × BEACH, PLEASE! 2026

Brand: VoltEdge Energy (@voltedge.ro)
Titlu Campanie: VoltEdge × Beach, Please! 2026 Activation
Buget total creatori: 15000 EUR
Deadline livrabile: 2026-12-20

1. Context & Obiective
VoltEdge Energy este partenerul oficial de energie al festivalului Beach, Please! 2026 (Costinești).
- Awareness masiv pe segmentul Gen Z (16-26 ani, România) înainte și în timpul festivalului.
- Asociere naturală a produsului VoltEdge Energy cu atmosfera de festival, muzica urbană și backstage.

2. Criterii de selecție creatori
- Audiență țintă: 16-26 ani, România, fani festivaluri de muzică urbană, trap, pop, nightlife.
- Vibe dorit: Energic, dinamic, autentic, direct-to-camera.
- Cuvinte cheie: festival, beach please, muzica, energie, nightlife.
- Praguri minime: minim 150.000 avg_views per Reel și minim 5.5% engagement_rate.
- Brand Safety: Fără creatori asociați cu branduri concurente de băuturi energizante (Red Bull, Monster, Hell).

3. Cerințe de execuție (1x Instagram Reel, 15-30s)
1. Doza VoltEdge Energy vizibilă clar în cadru minim 3 secunde (ideal în primele 5s).
2. Menționare verbală clară a brandului "VoltEdge" și a festivalului "Beach, Please!".
3. Marcaj legal obligatoriu: #ad sau Parteneriat Plătit în descriere.
4. Mențiune @voltedge.ro în comentariul fixat sau descriere.
5. Fără logo-uri sau doze concurente în cadru.`;

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function BriefUploadForm({
  onParseBrief,
  onLoadDemoBrief,
  isParsing = false,
  isLoadingDemo = false,
  error = "",
}) {
  const [brief_text, setBriefText] = useState("");
  const [brief_file, setBriefFile] = useState(null);
  const [deadline_date, setDeadlineDate] = useState("2026-12-20");
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState("");
  const fileInputRef = useRef(null);

  const handleFileSelection = (file) => {
    setLocalError("");
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".txt")) {
      setLocalError("Acceptăm doar fișiere .pdf sau .txt.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setLocalError("Fișierul depășește limita de 20 MB.");
      return;
    }
    setBriefFile(file);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    const droppedFile = event.dataTransfer?.files?.[0];
    if (droppedFile) {
      handleFileSelection(droppedFile);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLocalError("");

    if (!brief_text.trim() && !brief_file) {
      setLocalError("Încarcă un fișier (.pdf / .txt) sau lipește textul brief-ului înainte de parsare.");
      return;
    }

    await onParseBrief({
      brief_text: brief_text.trim(),
      brief_file,
      deadline_date,
    });
  };

  const fillSampleText = () => {
    setLocalError("");
    setBriefText(SAMPLE_BRIEF_TEXT);
  };

  const activeError = localError || error;
  const busy = isParsing || isLoadingDemo;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl shadow-black/20">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
              <Sparkles className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-semibold text-white">
              Încarcă Brief Campanie &amp; Execută <code className="text-indigo-300">brief_parser.py</code>
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Un singur apel AI transformă brief-ul brut (PDF sau text) în{" "}
            <span className="font-medium text-slate-200">Agency Brief</span> +{" "}
            <span className="font-medium text-slate-200">Creator Brief</span> și rulează selecția creatorilor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fillSampleText}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-indigo-500/50 hover:bg-slate-800 disabled:opacity-50"
          >
            <ClipboardPaste className="h-3.5 w-3.5 text-indigo-400" />
            Completează Brief Test (AI Live)
          </button>

          <button
            type="button"
            onClick={onLoadDemoBrief}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-50"
          >
            {isLoadingDemo ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="h-3.5 w-3.5" />
            )}
            1-Click Demo Instant
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* File Dropzone */}
          <div className="lg:col-span-5">
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Fișier Brief (.pdf / .txt)
            </label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex min-h-[196px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition ${
                isDragging
                  ? "border-indigo-400 bg-indigo-500/10"
                  : brief_file
                  ? "border-emerald-500/40 bg-emerald-500/5"
                  : "border-slate-700 bg-slate-950/60 hover:border-slate-600 hover:bg-slate-950"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,application/pdf,text/plain"
                className="hidden"
                onChange={(e) => handleFileSelection(e.target.files?.[0] || null)}
              />

              {brief_file ? (
                <div className="flex w-full flex-col items-center gap-2.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="max-w-full truncate text-sm font-semibold text-white">
                    {brief_file.name}
                  </div>
                  <div className="text-xs text-slate-400">{formatBytes(brief_file.size)}</div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setBriefFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    className="mt-1 inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-300"
                  >
                    <X className="h-3.5 w-3.5" />
                    Elimină fișierul
                  </button>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-800 text-indigo-400">
                    <UploadCloud className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-200">
                    Trage un fișier PDF/TXT aici sau apasă pentru upload
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Extragem textul automat prin <code className="text-slate-400">pypdf</code> &amp; UTF-8
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Raw Brief Textarea */}
          <div className="lg:col-span-7">
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="brief_text"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Text Brief Brut (opțional dacă încarci fișier)
              </label>
              <span className="text-xs text-slate-500">{brief_text.length} caractere</span>
            </div>
            <textarea
              id="brief_text"
              rows={8}
              value={brief_text}
              onChange={(e) => setBriefText(e.target.value)}
              placeholder="Lipește aici brief-ul primit de la sponsor (obiective, buget EUR, audiență, reguli obligatorii, hashtag-uri, brand safety)..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-800/80 pt-4">
          <div className="w-full sm:w-56">
            <label
              htmlFor="deadline_date"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400"
            >
              <Calendar className="h-3.5 w-3.5 text-indigo-400" />
              Deadline Livrabile
            </label>
            <input
              id="deadline_date"
              type="date"
              value={deadline_date}
              onChange={(e) => setDeadlineDate(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {isParsing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Se execută brief_parser.py &amp; Matching...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Parsează Brief &amp; Generează 2 Rezumate
              </>
            )}
          </button>
        </div>

        {activeError ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{activeError}</span>
          </div>
        ) : null}
      </form>
    </section>
  );
}
