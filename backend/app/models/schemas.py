<<<<<<< HEAD
from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Official Enums (Exact strings from api_contract.md)
# ---------------------------------------------------------------------------

CampaignStatus = Literal["DRAFT", "MATCHING", "ACTIVE", "COMPLETED"]
DeliverableState = Literal["BRIEFED", "DRAFT_UPLOADED", "AGENCY_REVIEW", "APPROVED", "PUBLISHED"]
PublishMode = Literal["festival_page", "creator_collab"]
FindingStatus = Literal["PASS", "WARN", "FAIL"]
ApproveAction = Literal["approve", "request_changes"]


# ---------------------------------------------------------------------------
# Creator & Posts Schemas
# ---------------------------------------------------------------------------


class SampleComment(BaseModel):
    text: str
    likes: int = 0


class PostData(BaseModel):
    permalink: str = ""
    media_type: str = "REEL"
    posted_at: str = ""
    caption: str = ""
    audio_track: str = ""
    views: int = 0
    likes: int = 0
    comments_count: int = 0
    shares: int = 0
    sample_comments: List[SampleComment] = Field(default_factory=list)


class ProfileData(BaseModel):
    platform: str = "instagram"
    bio: str = ""
    followers: int = 0
    avg_views: int = 0
    avg_likes: int = 0
    avg_comments: int = 0
    avg_shares: int = 0
    engagement_rate: float = 0.0
    category: str = ""
    audience: str = ""
    tone_of_voice: str = ""
    brand_fit_tags: List[str] = Field(default_factory=list)
    rate_card_eur: int = 2000


class CreatorOut(BaseModel):
    id: str
    handle: str
    name: str
    is_oauth_live: bool = False
    profile_data: Dict[str, Any]
    created_at: str


class CreatorPostOut(BaseModel):
    id: str
    creator_id: str
    post_data: Dict[str, Any]


class CreatorListResponse(BaseModel):
    creators: List[CreatorOut]


class CreatorDetailResponse(BaseModel):
    creator: CreatorOut
    posts: List[CreatorPostOut]


# ---------------------------------------------------------------------------
# Brief & Campaign Schemas (Dual Summary)
# ---------------------------------------------------------------------------


class AgencyBrief(BaseModel):
    min_avg_views: int = 100000
    min_engagement_rate: float = 4.0
    strategic_summary: str
    target_audience: str
    desired_vibe: str
    target_keywords: List[str] = Field(default_factory=list)
    objectives: List[str] = Field(default_factory=list)
    brand_safety_notes: str = ""


class CreatorBrief(BaseModel):
    execution_summary: str
    brief_5_points: List[str] = Field(default_factory=list)
    mandatory_rules: List[str] = Field(default_factory=list)
    caption_template: str = ""
    pinned_comment_template: str = ""


class BriefParseOutput(BaseModel):
    """Structured Output schema returned by agents/brief_parser.py."""

    brand_name: str
    title: str
    budget_eur: int = 10000
    deadline_date: str = "2026-12-20"
    agency_brief: AgencyBrief
    creator_brief: CreatorBrief


class CampaignSummaryOut(BaseModel):
    id: str
    slug: str
    brand_name: str
    title: str
    status: CampaignStatus
    budget_eur: int
    deadline_date: str
    created_at: str


class CampaignListResponse(BaseModel):
    campaigns: List[CampaignSummaryOut]


class CampaignOut(BaseModel):
    id: str
    slug: str
    brand_name: str
    title: str
    status: CampaignStatus
    budget_eur: int
    deadline_date: str
    raw_brief_text: str
    agency_brief: Dict[str, Any]
    creator_brief: Dict[str, Any]
    created_at: str


# ---------------------------------------------------------------------------
# Deliverables, Audit & Approval Schemas
# ---------------------------------------------------------------------------


class AssignmentData(BaseModel):
    publish_mode: PublishMode = "festival_page"
    format: str = "Reel"
    fee_eur: int = 2500
    match_score: int = 0
    match_reason: str = ""


class SubmissionData(BaseModel):
    draft_media_url: str
    caption_text: str
    pinned_comment_text: str
    live_url: Optional[str] = None


class AuditFinding(BaseModel):
    rule: str
    status: FindingStatus
    timestamp: str
    reason: str


class AuditResult(BaseModel):
    compliance_score: int = Field(ge=0, le=100)
    approved_for_brand: bool
    summary: str
    findings: List[AuditFinding] = Field(default_factory=list)


class ApprovalData(BaseModel):
    approval_hash: str
    approved_at: str
    review_comment: str = ""


class DeliverableOut(BaseModel):
    id: str
    campaign_id: str
    creator_id: str
    creator_name: str
    creator_handle: str
    state: DeliverableState
    assignment_data: Dict[str, Any]
    submission_data: Optional[Dict[str, Any]] = None
    audit_result: Optional[Dict[str, Any]] = None
    approval_data: Optional[Dict[str, Any]] = None
    updated_at: str


class CampaignDetailResponse(BaseModel):
    campaign: CampaignOut
    deliverables: List[DeliverableOut]


class AssignmentUpdateRequest(BaseModel):
    publish_mode: Optional[PublishMode] = None
    format: Optional[str] = None
    fee_eur: Optional[int] = None


class AuditDeliverableResponse(BaseModel):
    deliverable_id: str
    new_state: DeliverableState
    submission_data: Dict[str, Any]
    audit_result: Dict[str, Any]


class ApproveDeliverableRequest(BaseModel):
    action: ApproveAction
    review_comment: str = ""
    live_url: Optional[str] = None


class ApproveDeliverableResponse(BaseModel):
    deliverable_id: str
    new_state: DeliverableState
    approval_data: Optional[Dict[str, Any]] = None


class AuditLogOut(BaseModel):
    id: str
    deliverable_id: str
    actor_role: str
    action: str
    details: Dict[str, Any]
    created_at: str


class AuditLogListResponse(BaseModel):
    logs: List[AuditLogOut]


# ---------------------------------------------------------------------------
# Health & Demo Reset Schemas
# ---------------------------------------------------------------------------


class ProvidersStatus(BaseModel):
    gemini_configured: bool
    openai_configured: bool


class HealthResponse(BaseModel):
    status: str = "ok"
    app: str = "CampaignOS"
    db: str = "campaign_os.db"
    providers: ProvidersStatus


class DemoResetResponse(BaseModel):
    status: str = "reset_ok"
    default_slug: str
=======
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class CreatorProfileData(BaseModel):
    platform: str | None = None
    bio: str | None = None
    followers: int | None = None
    avg_views: float | None = None
    avg_likes: float | None = None
    avg_comments: float | None = None
    avg_shares: float | None = None
    engagement_rate: float | None = None
    category: str | None = None
    audience: str | None = None
    tone_of_voice: str | None = None
    brand_fit_tags: list[str] = Field(default_factory=list)
    rate_card_eur: float | None = None


class CreatorResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    handle: str
    name: str
    is_oauth_live: bool
    profile_data: CreatorProfileData
    created_at: str


class CreatorsResponse(BaseModel):
    creators: list[CreatorResponse]


class CreatorPostResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    creator_id: str
    post_data: dict[str, Any]


class CreatorDetailResponse(BaseModel):
    creator: CreatorResponse
    posts: list[CreatorPostResponse]
>>>>>>> 520db8c717f8cbcf8f4c6d22467b343972e3e99f
