"use client";

import { useState } from "react";

import {
  get_instagram_login_url,
  USE_MOCK,
} from "@/lib/api";

export default function InstagramConnectCard({
  is_connected = false,
}) {
  const [connecting, set_connecting] = useState(false);

  function connect_instagram() {
    if (USE_MOCK || connecting) return;

    set_connecting(true);
    window.location.assign(get_instagram_login_url());
  }

  return (
    <section className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div className="max-w-xl">
          <h2 className="text-lg font-semibold text-white">
            {is_connected
              ? "Cont Instagram asociat"
              : "Asociază contul Instagram"}
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Conectează contul profesional prin Meta.
            Datele disponibile vor fi folosite pentru profilul
            tău de creator în CampaignOS.
          </p>

          {USE_MOCK && (
            <p className="mt-2 text-sm text-amber-300">
              Asocierea este disponibilă în modul cu date reale.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={connect_instagram}
          disabled={USE_MOCK || connecting}
          className="rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {connecting
            ? "Se deschide Meta…"
            : is_connected
              ? "Asociază alt cont Instagram"
              : "Asociază cont Instagram"}
        </button>
      </div>
    </section>
  );
}