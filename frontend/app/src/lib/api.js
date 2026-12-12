import mockData from "@/lib/mock_data.json";

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true";

function resolveApiBaseUrl() {
  const envUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || "").trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    const { hostname, protocol } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${protocol}//${hostname}:8000`;
    }
    return "";
  }
  return "http://localhost:8000";
}

async function requestJson(path, options = {}) {
  const baseUrl = resolveApiBaseUrl();
  const url = `${baseUrl}${path}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    let errorDetail = `HTTP ${response.status}`;
    try {
      const payload = await response.json();
      if (payload && typeof payload.detail === "string") {
        errorDetail = payload.detail;
      } else if (payload && payload.detail) {
        errorDetail = JSON.stringify(payload.detail);
      }
    } catch {
      const text = await response.text().catch(() => "");
      if (text) errorDetail = text;
    }
    throw new Error(errorDetail);
  }

  return response.json();
}

export async function getHealth() {
  if (USE_MOCK) {
    return mockData.health;
  }
  return requestJson("/api/health", { method: "GET" });
}

export async function getCampaigns() {
  if (USE_MOCK) {
    return { campaigns: mockData.campaigns };
  }
  return requestJson("/api/campaigns", { method: "GET" });
}

export async function getCampaignBySlug(slug) {
  if (USE_MOCK) {
    return mockData.campaign_detail;
  }
  return requestJson(`/api/campaigns/${encodeURIComponent(slug)}`, { method: "GET" });
}

export async function parseBrief({ brief_text, brief_file, deadline_date }) {
  if (USE_MOCK) {
    return mockData.campaign_detail;
  }

  const formData = new FormData();
  if (brief_text && brief_text.trim()) {
    formData.append("brief_text", brief_text.trim());
  }
  if (brief_file) {
    formData.append("brief_file", brief_file);
  }
  if (deadline_date && deadline_date.trim()) {
    formData.append("deadline_date", deadline_date.trim());
  }

  return requestJson("/api/campaigns/parse-brief", {
    method: "POST",
    body: formData,
  });
}

export async function loadDemoBrief() {
  if (USE_MOCK) {
    return mockData.campaign_detail;
  }
  return requestJson("/api/campaigns/demo-brief", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function updateDeliverableAssignment(deliverable_id, payload) {
  if (USE_MOCK) {
    const existing = mockData.campaign_detail.deliverables.find((d) => d.id === deliverable_id);
    if (!existing) throw new Error("Deliverable not found in mock data");
    return {
      ...existing,
      assignment_data: {
        ...existing.assignment_data,
        ...payload,
      },
    };
  }
  return requestJson(`/api/deliverables/${encodeURIComponent(deliverable_id)}/assignment`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function approveDeliverable(deliverable_id, payload) {
  if (USE_MOCK) {
    return {
      deliverable_id,
      new_state: payload.action === "approve" ? "APPROVED" : "DRAFT_UPLOADED",
      approval_data:
        payload.action === "approve"
          ? {
              approval_hash: "8f4b2e19c7a04d3b91a6e2d5c4f8a1b7e3c9d0a2f5b8e1c4d7a0b3e6f9c2a5d8",
              approved_at: new Date().toISOString(),
              review_comment: payload.review_comment || "",
            }
          : null,
    };
  }
  return requestJson(`/api/deliverables/${encodeURIComponent(deliverable_id)}/approve`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getDeliverableLogs(deliverable_id) {
  if (USE_MOCK) {
    return { logs: [] };
  }
  return requestJson(`/api/deliverables/${encodeURIComponent(deliverable_id)}/logs`, {
    method: "GET",
  });
}

export async function resetDemo() {
  if (USE_MOCK) {
    return { status: "reset_ok", default_slug: "voltedge-beach-please-2026" };
  }
  return requestJson("/api/demo/reset", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function getCreators() {
  if (USE_MOCK) {
    return { creators: [] };
  }
  return requestJson("/api/creators", { method: "GET" });
}
