"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";

import {
  get_creator,
  get_creators,
  USE_MOCK,
} from "@/lib/api";

import RoleSwitcher from "@/components/shared/RoleSwitcher";
import CreatorBriefList from "@/components/creator/CreatorBriefList";
import InstagramConnectCard from "@/components/creator/InstagramConnectCard";


function format_number(value, suffix = "") {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }

  return (
    new Intl.NumberFormat("ro-RO", {
      maximumFractionDigits: 2,
    }).format(value) + suffix
  );
}

function safe_permalink(value) {
  if (!value) return null;

  try {
    const url = new URL(value);

    return ["https:", "http:"].includes(url.protocol)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function format_publish_mode(mode) {
  if (mode === "festival_page") return "Publicare pe Pagina Festival / Brand";
  if (mode === "creator_collab") return "Collab pe profilul Creatorului";
  return mode || "—";
}

function MetricCard({ label, value }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-3 text-2xl font-semibold text-white">
        {value}
      </p>
    </div>
  );
}

function ProfileField({ label, value }) {
  return (
    <div>
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="mt-1 leading-relaxed text-slate-200">
        {value || "Date indisponibile"}
      </dd>
    </div>
  );
}

function CreatorDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const search_params = useSearchParams();

  const requested_creator_id =
    search_params.get("creator_id") || "";

  const [creators, set_creators] = useState([]);
  const [creator, set_creator] = useState(null);
  const [posts, set_posts] = useState([]);
  const [loading, set_loading] = useState(true);
const [error, set_error] = useState("");
const [reload_key, set_reload_key] = useState(0);

useEffect(() => {
  const controller = new AbortController();

  async function load_workspace() {
    set_loading(true);
    set_error("");
    set_creator(null);
    set_posts([]);

    try {
      const roster = await get_creators({
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const roster_list = roster.creators || [];
      set_creators(roster_list);

      const selected_creator = requested_creator_id
        ? roster_list.find((item) => item.id === requested_creator_id)
        : roster_list.find((item) => item.is_oauth_live) ||
          roster_list[0];

      if (requested_creator_id && !selected_creator) {
        throw new Error("Creatorul selectat nu a fost găsit.");
      }

      if (!selected_creator) return;

      const detail = await get_creator(selected_creator.id, {
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      set_creator(detail.creator);
      set_posts(detail.posts || []);
    } catch (request_error) {
      if (
        controller.signal.aborted ||
        request_error.name === "AbortError"
      ) {
        return;
      }

      set_error(
        request_error.message || "Profilul nu a putut fi încărcat."
      );
    } finally {
      if (!controller.signal.aborted) {
        set_loading(false);
      }
    }
  }

  load_workspace();

  return () => controller.abort();
}, [requested_creator_id, reload_key]);

    const active_creator_id = creator?.id;
  const profiling_status = creator?.profile_data?.profiling?.status;
  const profiling_run_id = creator?.profile_data?.profiling?.run_id;

  useEffect(() => {
    if (
      USE_MOCK ||
      !active_creator_id ||
      !["pending", "running"].includes(profiling_status)
    ) {
      return;
    }

    const controller = new AbortController();
    let busy = false;

    const timer = setInterval(async () => {
      if (busy) return;

      busy = true;

      try {
        const detail = await get_creator(active_creator_id, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        set_creator(detail.creator);
        set_posts(detail.posts);
      } catch {
        // Păstrăm datele afișate și reîncercăm la următorul interval.
      } finally {
        busy = false;
      }
    }, 5000);

    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [
    active_creator_id,
    profiling_status,
    profiling_run_id,
    requested_creator_id,
    reload_key,
  ]);

 const featured_creators = useMemo(
  () =>
    creators.filter(
      (item) => item.is_oauth_live || item.id === creator?.id
    ),
  [creators, creator?.id]
);

function refresh_profile() {
  set_reload_key((value) => value + 1);
}

function switch_to_creator(creator_id) {
  if (!creator_id) return;

  router.replace(
    `${pathname}?creator_id=${encodeURIComponent(creator_id)}`,
    { scroll: false }
  );
}

function select_creator(event) {
  switch_to_creator(event.target.value);
}
  const selected_creator_id =
    creator?.id ||
    (creators.some((item) => item.id === requested_creator_id)
      ? requested_creator_id
      : "");

  const profile = creator?.profile_data || {};

  const initials = creator?.name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();



  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-sm font-medium text-violet-400">
            Spațiul creatorului
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">
            Briefurile și profilul tău
          </h1>
          <p className="mt-2 text-slate-400">
  Consultă briefurile trimise de agenție și selectează unul
  pentru a vedea instrucțiunile și a încărca videoclipul.
</p>
        </div>

        <button
          type="button"
          onClick={refresh_profile}
          disabled={loading}
          className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm transition hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? "Se încarcă…" : "Actualizează"}
        </button>
      </div>

      {USE_MOCK && (
        <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 px-4 py-3 text-sm text-amber-200">
          Mod demonstrativ — profilurile și metricile sunt exemple.
        </div>
      )}

      <InstagramConnectCard
        is_connected={creator?.is_oauth_live === true}
      />

            {profile.profiling && (
        <section
          role="status"
          className="rounded-2xl border border-violet-500/20 bg-violet-500/5 p-5"
        >
          <h2 className="font-semibold text-violet-200">
            {{
              pending: "Analiza profilului este programată",
              running: "Se analizează conținutul creatorului…",
              completed: "Profilarea AI este finalizată",
              partial: "Profilarea AI este finalizată cu date parțiale",
              failed: "Profilarea AI nu a fost finalizată",
            }[profile.profiling.status]}
          </h2>

          <p className="mt-2 text-sm text-slate-400">
            {profile.profiling.posts_count} postări preluate ·{" "}
            {profile.profiling.videos_analyzed} videoclipuri analizate ·{" "}
            {profile.profiling.transcripts_count} transcrieri incluse
          </p>

          {profile.profiling.status === "partial" && (
            <p className="mt-3 text-sm text-amber-200">
              Unele statistici, comentarii sau materiale video nu au
              fost disponibile. Profilul folosește datele accesibile.
            </p>
          )}

          {profile.profiling.status === "failed" && (
            <p className="mt-3 text-sm text-amber-200">
              Reasociază contul Instagram pentru a relua analiza.
            </p>
          )}
        </section>
      )}

      {creators.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="max-w-lg">
            <label
              htmlFor="creator_selector"
              className="mb-2 block text-sm font-medium text-slate-300"
            >
              Creator activ
            </label>

            <select
              id="creator_selector"
              value={selected_creator_id}
              onChange={select_creator}
              disabled={loading}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-white outline-none focus:border-violet-500"
            >
              <option value="" disabled>
                Selectează un creator
              </option>

        {creators.map((item) => (
  <option key={item.id} value={item.id}>
    {item.name} · {item.handle}
    {item.is_oauth_live ? " · Cont conectat" : " · Creator demo"}
  </option>
))}
            </select>
          </div>

          {featured_creators.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-slate-400">Comutare rapidă:</span>
              {featured_creators.map((item) => {
                const is_active = item.id === selected_creator_id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switch_to_creator(item.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      is_active
                        ? "border-violet-400 bg-violet-500/20 text-violet-100"
                        : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {item.handle}
                    {item.is_oauth_live ? " · Live" : ""}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div
          role="status"
          className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-slate-400"
        >
          Se încarcă spațiul creatorului…
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-900 bg-rose-950/20 p-7"
        >
          <p className="text-rose-200">{error}</p>

          <button
            type="button"
            onClick={refresh_profile}
            className="mt-4 rounded-lg bg-rose-900/60 px-4 py-2 text-sm text-white"
          >
            Încearcă din nou
          </button>
        </div>
      ) : !creator ? (
        <div className="rounded-3xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-16 text-center">
          <div
            aria-hidden="true"
            className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/10 text-xl font-semibold text-violet-300"
          >
            CR
          </div>

          <h2 className="mt-5 text-xl font-semibold text-white">
            Niciun creator disponibil încă
          </h2>

          <p className="mx-auto mt-3 max-w-lg leading-relaxed text-slate-400">
            Profilurile vor apărea aici după asocierea unui cont
            Instagram sau adăugarea creatorilor demonstrativi.
          </p>
        </div>
      ) : (
        <>
         <CreatorBriefList
  creator_id={creator.id}
  reload_key={reload_key}
/>

          {/* Existing Creator Profile, Metrics & Posts */}
          <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8">
            <div className="flex flex-wrap items-start gap-5">
              <div
                aria-hidden="true"
                className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-violet-500/15 text-2xl font-semibold text-violet-200"
              >
                {initials || "CR"}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-semibold text-white">
                    {creator.name}
                  </h2>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      creator.is_oauth_live
                        ? "bg-emerald-500/10 text-emerald-300"
                        : "bg-amber-500/10 text-amber-300"
                    }`}
                  >
                    {creator.is_oauth_live
                      ? "Instagram conectat"
                      : "Profil demonstrativ"}
                  </span>
                </div>

                <p className="mt-2 text-violet-300">
                  {creator.handle}
                  {profile.platform ? ` · ${profile.platform}` : ""}
                </p>

                <p className="mt-4 whitespace-pre-wrap leading-relaxed text-slate-400">
                  {profile.bio || "Biografia nu este disponibilă."}
                </p>
              </div>
            </div>
          </section>

          <section
            aria-label="Metricile creatorului"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <MetricCard
              label="Urmăritori"
              value={format_number(profile.followers)}
            />
            <MetricCard
              label="Vizualizări medii"
              value={format_number(profile.avg_views)}
            />
            <MetricCard
              label="Engagement"
              value={format_number(profile.engagement_rate, "%")}
            />
            <MetricCard
              label="Tarif / colaborare"
              value={format_number(profile.rate_card_eur, " €")}
            />
          </section>

          <section className="grid gap-4 sm:grid-cols-3">
            <MetricCard
              label="Like-uri medii"
              value={format_number(profile.avg_likes)}
            />
            <MetricCard
              label="Comentarii medii"
              value={format_number(profile.avg_comments)}
            />
            <MetricCard
              label="Distribuiri medii"
              value={format_number(profile.avg_shares)}
            />
          </section>

          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
              <h2 className="text-lg font-semibold text-white">
                Profil și audiență
              </h2>

              <dl className="mt-5 space-y-5">
                <ProfileField
                  label="Categorie"
                  value={profile.category}
                />
                <ProfileField
                  label="Audiență"
                  value={profile.audience}
                />
                <ProfileField
                  label="Ton și stil"
                  value={profile.tone_of_voice}
                />
              </dl>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
              <h2 className="text-lg font-semibold text-white">
                Potrivire pentru branduri
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Temele și interesele relevante pentru selecția
                în campanii.
              </p>

              <div className="mt-5 flex flex-wrap gap-2">
                {profile.brand_fit_tags?.length ? (
                  profile.brand_fit_tags.map((tag, index) => (
                    <span
                      key={`${tag}-${index}`}
                      className="rounded-full border border-violet-500/20 bg-violet-500/10 px-3 py-1.5 text-sm text-violet-200"
                    >
                      {tag}
                    </span>
                  ))
                ) : (
                  <p className="text-sm text-slate-500">
                    Date indisponibile
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
            <h2 className="text-lg font-semibold text-white">
              Postări
            </h2>

            {!posts.length ? (
              <p className="mt-4 text-slate-400">
                Nu există postări disponibile pentru acest profil.
              </p>
            ) : (
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {posts.map((post) => {
                  const post_data = post.post_data || {};
                  const permalink = safe_permalink(
                    post_data.permalink
                  );

                  return (
                    <article
                      key={post.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/50 p-5"
                    >
                      <p className="text-xs font-medium uppercase tracking-wide text-violet-300">
                        {post_data.media_type || "Postare"}
                      </p>

                      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
                        {post_data.caption || "Fără descriere"}
                      </p>

                      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                        {[
                          ["Vizualizări", post_data.views],
                          ["Like-uri", post_data.likes],
                          ["Comentarii", post_data.comments_count],
                          ["Distribuiri", post_data.shares],
                        ].map(([label, value]) => (
                          <div key={label}>
                            <dt className="text-slate-500">
                              {label}
                            </dt>
                            <dd className="mt-1 text-slate-200">
                              {format_number(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>

                      {permalink && (
                        <a
                          href={permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-5 inline-block text-sm text-violet-300 hover:text-violet-200"
                        >
                          Deschide postarea ↗
                        </a>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function CreatorPage() {
  return (
    <>
      <RoleSwitcher />

      <main className="mx-auto min-h-[75vh] max-w-6xl px-5 py-10">
        <Suspense
          fallback={
            <p role="status" className="text-slate-400">
              Se încarcă profilul…
            </p>
          }
        >
          <CreatorDashboard />
        </Suspense>
      </main>
    </>
  );
}
