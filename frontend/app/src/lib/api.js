import mock_data from "./mock_data.json";

export const USE_MOCK =
  process.env.NEXT_PUBLIC_USE_MOCK === "true";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "/api"
).replace(/\/+$/, "");

function mock_request(path, options) {
  if (options.signal?.aborted) {
    throw new DOMException("Request aborted", "AbortError");
  }

  const method = (options.method || "GET").toUpperCase();

  if (method === "GET" && path === "/health") {
    return mock_data.health;
  }

  if (method === "GET" && path === "/creators") {
    return { creators: mock_data.creators || [] };
  }

  if (method === "GET" && path.startsWith("/creators/")) {
    const creator_id = decodeURIComponent(
      path.slice("/creators/".length)
    );

    const creator = (mock_data.creators || []).find(
      (item) => item.id === creator_id
    );

    if (!creator) {
      throw new Error("Creatorul solicitat nu a fost găsit.");
    }

    return {
      creator,
      posts: (mock_data.posts || []).filter(
        (post) => post.creator_id === creator_id
      ),
    };
  }

  if (method === "GET" && path === "/campaigns") {
    return { campaigns: mock_data.campaigns || [] };
  }

  if (method === "GET" && path.startsWith("/campaigns/")) {
    const slug = decodeURIComponent(
      path.slice("/campaigns/".length)
    );

    if (slug !== mock_data.campaign_detail?.campaign?.slug) {
      throw new Error("Campania solicitată nu a fost găsită.");
    }

    return mock_data.campaign_detail;
  }

  if (
    method === "POST" &&
    ["/campaigns/parse-brief", "/campaigns/demo-brief"].includes(path)
  ) {
    return mock_data.campaign_detail;
  }

  if (method === "POST" && path === "/demo/reset") {
    return {
      status: "reset_ok",
      default_slug: mock_data.campaign_detail.campaign.slug,
    };
  }

  const deliverable_match = path.match(
    /^\/deliverables\/([^/]+)\/(assignment|approve|audit|logs|live-link|live-stats)$/
  );

  if (deliverable_match) {
    const deliverable_id = decodeURIComponent(
      deliverable_match[1]
    );

    const action = deliverable_match[2];

    if (method === "GET" && action === "logs") {
      return { logs: [] };
    }

    const existing = (
      mock_data.campaign_detail?.deliverables || []
    ).find((item) => item.id === deliverable_id);

    if (!existing) {
      throw new Error("Livrabilul solicitat nu a fost găsit.");
    }

    const payload =
      typeof options.body === "string"
        ? JSON.parse(options.body)
        : {};

    if (method === "PATCH" && action === "assignment") {
      return {
        ...existing,
        assignment_data: {
          ...existing.assignment_data,
          ...payload,
        },
      };
    }

    if (method === "POST" && action === "audit") {
      return {
        deliverable_id,
        new_state: "AGENCY_REVIEW",
        submission_data: {
          draft_media_url: `/uploads/${deliverable_id}.mp4`,
          caption_text: "Draft demo #ad",
          pinned_comment_text: "Parteneriat plătit",
          live_url: null,
        },
        audit_result: {
          compliance_score: 94,
          approved_for_brand: true,
          summary: "Audit demonstrativ trecut cu succes.",
          findings: [
            {
              rule: "Produsul vizibil clar minim 3 secunde",
              status: "PASS",
              timestamp: "00:03",
              reason: "Detectat clar în primele cadre.",
            },
          ],
        },
      };
    }

    if (method === "POST" && action === "approve") {
      const approved = payload.action === "approve";
      const now = new Date().toISOString();
      const reviewed_by = payload.actor_role || "agency";

      return {
        deliverable_id,
        new_state: approved ? "APPROVED" : "DRAFT_UPLOADED",
        approval_data: {
          brand_status: approved ? "APPROVED" : "REJECTED",
          reviewed_by,
          reviewed_at: now,
          approval_hash: approved
            ? "8f4b2e19c7a04d3b91a6e2d5c4f8a1b7e3c9d0a2f5b8e1c4d7a0b3e6f9c2a5d8"
            : null,
          approved_at: approved ? now : null,
          review_comment: payload.review_comment || "",
        },
      };
    }

    if (method === "POST" && action === "live-link") {
      const now = new Date().toISOString();
      const live_url =
        payload.live_url || "https://www.youtube.com/shorts/demoShort01";
      const live_stats = {
        video_id: "demoShort01",
        platform: "youtube_shorts",
        title: "Demo YouTube Short",
        channel_title: "Demo Creator",
        views: 1520,
        likes: 184,
        comments_count: 19,
        engagement_rate: 13.36,
        duration_seconds: 27,
        published_at: now,
        privacy_status: "unlisted",
        fetched_at: now,
      };
      const live_audit_result = {
        compliance_score: 95,
        approved_for_brand: true,
        summary: "Postarea live YouTube Shorts respectă cerințele din brief.",
        findings: [
          {
            rule: "Marcaj legal #ad sau Parteneriat Plătit",
            status: "PASS",
            timestamp: "description",
            reason: "Marcajul #ad este prezent în descrierea postării live.",
          },
        ],
        video_analyzed: true,
        checked_at: now,
      };
      return {
        deliverable_id,
        new_state: "PUBLISHED",
        submission_data: {
          ...(existing.submission_data || {}),
          live_url,
          live_platform: "youtube_shorts",
          live_video_id: "demoShort01",
          live_submitted_at: now,
          live_audit_result,
          live_stats,
        },
        live_audit_result,
        live_stats,
      };
    }

    if (method === "GET" && action === "live-stats") {
      const now = new Date().toISOString();
      return {
        deliverable_id,
        live_url:
          existing.submission_data?.live_url ||
          "https://www.youtube.com/shorts/demoShort01",
        live_stats: {
          video_id: "demoShort01",
          platform: "youtube_shorts",
          title: "Demo YouTube Short",
          channel_title: "Demo Creator",
          views: 1520,
          likes: 184,
          comments_count: 19,
          engagement_rate: 13.36,
          duration_seconds: 27,
          published_at: now,
          privacy_status: "unlisted",
          fetched_at: now,
        },
      };
    }
  }

  throw new Error(
    "Această acțiune nu este disponibilă în modul demonstrativ."
  );
}

export async function api_request(path, options = {}) {
  const relative_path = path.startsWith("/api/")
    ? path.slice(4)
    : path;

  if (USE_MOCK) {
    return mock_request(relative_path, options);
  }

  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");

  if (
    typeof options.body === "string" &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(
    `${API_BASE}${relative_path}`,
    {
      ...options,
      headers,
      cache: "no-store",
    }
  );

  if (!response.ok) {
    let message =
      `Datele nu au putut fi încărcate (HTTP ${response.status}).`;

    try {
      const payload = await response.json();

      if (typeof payload.detail === "string") {
        message = payload.detail;
      }
    } catch {
      // Păstrăm mesajul general dacă răspunsul nu este JSON.
    }

    throw new Error(message);
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

export function get_creators(options = {}) {
  return api_request("/creators", options);
}

export const getCreators = get_creators;

export function get_creator(creator_id, options = {}) {
  return api_request(
    `/creators/${encodeURIComponent(creator_id)}`,
    options
  );
}

export function get_instagram_login_url() {
  return `${API_BASE}/auth/instagram/login`;
}

export function getHealth() {
  return api_request("/health");
}

export function getCampaigns() {
  return api_request("/campaigns");
}

export function getCampaignBySlug(slug) {
  return api_request(
    `/campaigns/${encodeURIComponent(slug)}`
  );
}

export function parseBrief({
  brief_text,
  brief_file,
  deadline_date,
}) {
  const form_data = new FormData();

  if (brief_text?.trim()) {
    form_data.append("brief_text", brief_text.trim());
  }

  if (brief_file) {
    form_data.append("brief_file", brief_file);
  }

  if (deadline_date?.trim()) {
    form_data.append("deadline_date", deadline_date.trim());
  }

  return api_request("/campaigns/parse-brief", {
    method: "POST",
    body: form_data,
  });
}

export function loadDemoBrief() {
  return api_request("/campaigns/demo-brief", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function updateDeliverableAssignment(
  deliverable_id,
  payload
) {
  return api_request(
    `/deliverables/${encodeURIComponent(deliverable_id)}/assignment`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function auditDeliverable(
  deliverable_id,
  { caption_text, pinned_comment_text, media_file, demo_variant }
) {
  const form_data = new FormData();
  form_data.append("caption_text", (caption_text || "").trim());
  form_data.append(
    "pinned_comment_text",
    (pinned_comment_text || "").trim()
  );

  if (media_file) {
    form_data.append("media_file", media_file);
  }

  if (demo_variant) {
    form_data.append("demo_variant", demo_variant);
  }

  return api_request(
    `/deliverables/${encodeURIComponent(deliverable_id)}/audit`,
    {
      method: "POST",
      body: form_data,
    }
  );
}

export function approveDeliverable(deliverable_id, payload) {
  return api_request(
    `/deliverables/${encodeURIComponent(deliverable_id)}/approve`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function submitLiveLink(deliverable_id, live_url) {
  return api_request(
    `/deliverables/${encodeURIComponent(deliverable_id)}/live-link`,
    {
      method: "POST",
      body: JSON.stringify({ live_url }),
    }
  );
}

export function getLiveStats(deliverable_id) {
  return api_request(
    `/deliverables/${encodeURIComponent(deliverable_id)}/live-stats`
  );
}

export function getDeliverableLogs(deliverable_id) {
  return api_request(
    `/deliverables/${encodeURIComponent(deliverable_id)}/logs`
  );
}

export function getMediaUrl(media_path) {
  if (!media_path) return "";
  if (/^https?:\/\//i.test(media_path)) return media_path;
  if (API_BASE.startsWith("http://") || API_BASE.startsWith("https://")) {
    const origin = API_BASE.replace(/\/api$/i, "");
    return `${origin}${media_path.startsWith("/") ? "" : "/"}${media_path}`;
  }
  return media_path;
}

export function resetDemo() {
  return api_request("/demo/reset", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function sendCreatorBrief(deliverable_id, payload) {
  return api_request(
    `/deliverables/${encodeURIComponent(deliverable_id)}/send-brief`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}
export function get_creator_assignments(creator_id, options = {}) {
  return api_request(
    `/creators/${encodeURIComponent(creator_id)}/assignments`,
    options
  );
}