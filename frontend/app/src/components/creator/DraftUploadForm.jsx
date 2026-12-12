"use client";

import { useEffect, useState } from "react";

export default function DraftUploadForm({
  deliverable,
  creator_brief,
  onAuditSubmit,
  isSubmitting = false,
}) {
  const [caption_text, set_caption_text] = useState("");
  const [pinned_comment_text, set_pinned_comment_text] = useState("");
  const [media_file, set_media_file] = useState(null);
  const [preview_url, set_preview_url] = useState("");
  const [local_error, set_local_error] = useState("");

  useEffect(() => {
    set_caption_text(
      deliverable?.submission_data?.caption_text ||
        creator_brief?.caption_template ||
        ""
    );
    set_pinned_comment_text(
      deliverable?.submission_data?.pinned_comment_text ||
        creator_brief?.pinned_comment_template ||
        ""
    );
    set_media_file(null);
    set_preview_url(deliverable?.submission_data?.draft_media_url || "");
    set_local_error("");
  }, [
    deliverable?.id,
    deliverable?.submission_data?.caption_text,
    deliverable?.submission_data?.pinned_comment_text,
    deliverable?.submission_data?.draft_media_url,
    creator_brief?.caption_template,
    creator_brief?.pinned_comment_template,
  ]);

  useEffect(() => {
    if (!media_file) return undefined;
    const object_url = URL.createObjectURL(media_file);
    set_preview_url(object_url);
    return () => URL.revokeObjectURL(object_url);
  }, [media_file]);

  function handle_file_change(event) {
    const file = event.target.files?.[0] || null;
    set_local_error("");
    if (file && file.size > 50 * 1024 * 1024) {
      set_local_error("Fișierul video depășește limita de 50 MB.");
      set_media_file(null);
      return;
    }
    set_media_file(file);
  }

  function apply_templates() {
    if (creator_brief?.caption_template) {
      set_caption_text(creator_brief.caption_template);
    }
    if (creator_brief?.pinned_comment_template) {
      set_pinned_comment_text(creator_brief.pinned_comment_template);
    }
  }

  async function handle_submit(event, demo_variant = null) {
    if (event) event.preventDefault();
    set_local_error("");

    if (!caption_text.trim()) {
      set_local_error("Completează descrierea (caption_text) înainte de audit.");
      return;
    }
    if (!pinned_comment_text.trim()) {
      set_local_error(
        "Completează comentariul fixat (pinned_comment_text) înainte de audit."
      );
      return;
    }
    if (!demo_variant && !media_file) {
      set_local_error(
        "Selectează un fișier video (.mp4) sau folosește una dintre simulările rapide."
      );
      return;
    }

    await onAuditSubmit({
      caption_text: caption_text.trim(),
      pinned_comment_text: pinned_comment_text.trim(),
      media_file: demo_variant ? null : media_file,
      demo_variant,
    });
  }

  return (
    <form
      onSubmit={(e) => handle_submit(e, null)}
      className="space-y-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-white">
            Încarcă draft video & rulează Audit AI
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Gemini analizează simultan cadrele video, pista audio, descrierea și
            comentariul fixat față de regulile din brief.
          </p>
        </div>

        {(creator_brief?.caption_template ||
          creator_brief?.pinned_comment_template) && (
          <button
            type="button"
            onClick={apply_templates}
            disabled={isSubmitting}
            className="rounded-lg border border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-xs font-medium text-violet-200 transition hover:bg-violet-500/20 disabled:opacity-50"
          >
            Folosește template-urile din brief
          </button>
        )}
      </div>

      <div>
        <label
          htmlFor="draft_video_file"
          className="mb-2 block text-sm font-medium text-slate-300"
        >
          Videoclip draft (.mp4 / .mov / .webm, max 50 MB)
        </label>
        <input
          id="draft_video_file"
          type="file"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
          onChange={handle_file_change}
          disabled={isSubmitting}
          className="block w-full cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-200 file:mr-4 file:rounded-lg file:border-0 file:bg-violet-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-violet-500 disabled:opacity-50"
        />
        {media_file && (
          <p className="mt-1.5 text-xs text-emerald-300">
            Selectat: {media_file.name} (
            {(media_file.size / (1024 * 1024)).toFixed(2)} MB)
          </p>
        )}
      </div>

      {preview_url && !preview_url.includes("demo_") && (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-black">
          <video
            key={preview_url}
            src={preview_url}
            controls
            className="max-h-72 w-full object-contain"
          />
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label
            htmlFor="caption_text_input"
            className="mb-2 block text-sm font-medium text-slate-300"
          >
            Descriere postare (caption)
          </label>
          <textarea
            id="caption_text_input"
            rows={3}
            value={caption_text}
            onChange={(e) => set_caption_text(e.target.value)}
            disabled={isSubmitting}
            placeholder="Scrie descrierea postării (include #ad / hashtag-urile cerute)…"
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none focus:border-violet-500 disabled:opacity-50"
          />
        </div>

        <div>
          <label
            htmlFor="pinned_comment_input"
            className="mb-2 block text-sm font-medium text-slate-300"
          >
            Comentariu fixat (pinned comment)
          </label>
          <textarea
            id="pinned_comment_input"
            rows={3}
            value={pinned_comment_text}
            onChange={(e) => set_pinned_comment_text(e.target.value)}
            disabled={isSubmitting}
            placeholder="Scrie comentariul fixat (include @brand și CTA)…"
            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none focus:border-violet-500 disabled:opacity-50"
          />
        </div>
      </div>

      {local_error && (
        <p className="rounded-xl border border-rose-800/70 bg-rose-950/30 px-4 py-2.5 text-sm text-rose-200">
          {local_error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
        >
          {isSubmitting
            ? "Se analizează videoclipul cu Gemini…"
            : "Încarcă video & Rulează Audit AI"}
        </button>

        <button
          type="button"
          onClick={() => handle_submit(null, "pass")}
          disabled={isSubmitting}
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-50"
        >
          Test rapid: Simulează PASS
        </button>

        <button
          type="button"
          onClick={() => handle_submit(null, "fail")}
          disabled={isSubmitting}
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
        >
          Test rapid: Simulează FAIL
        </button>
      </div>
    </form>
  );
}
