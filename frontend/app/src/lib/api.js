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
    /^\/deliverables\/([^/]+)\/(assignment|approve|logs)$/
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

    if (method === "POST" && action === "approve") {
      const approved = payload.action === "approve";

      return {
        deliverable_id,
        new_state: approved ? "APPROVED" : "DRAFT_UPLOADED",
        approval_data: approved
          ? {
              approval_hash:
                "8f4b2e19c7a04d3b91a6e2d5c4f8a1b7e3c9d0a2f5b8e1c4d7a0b3e6f9c2a5d8",
              approved_at: new Date().toISOString(),
              review_comment: payload.review_comment || "",
            }
          : null,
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

export function approveDeliverable(deliverable_id, payload) {
  return api_request(
    `/deliverables/${encodeURIComponent(deliverable_id)}/approve`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function getDeliverableLogs(deliverable_id) {
  return api_request(
    `/deliverables/${encodeURIComponent(deliverable_id)}/logs`
  );
}

export function resetDemo() {
  return api_request("/demo/reset", {
    method: "POST",
    body: JSON.stringify({}),
  });
}