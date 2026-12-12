from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


CampaignStatus = Literal[
    "DRAFT", "MATCHING", "ACTIVE", "COMPLETED"
]
DeliverableState = Literal[
    "BRIEFED",
    "DRAFT_UPLOADED",
    "AGENCY_REVIEW",
    "APPROVED",
    "PUBLISHED",
]
PublishMode = Literal["festival_page", "creator_collab"]
FindingStatus = Literal["PASS", "WARN", "FAIL"]
ApproveAction = Literal["approve", "request_changes"]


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
    sample_comments: list[SampleComment] = Field(
        default_factory=list
    )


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


ProfileData = CreatorProfileData


class CreatorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    handle: str
    name: str
    is_oauth_live: bool = False
    profile_data: CreatorProfileData
    created_at: str


class CreatorPostOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    creator_id: str
    post_data: dict[str, Any]


class CreatorListResponse(BaseModel):
    creators: list[CreatorOut]


class CreatorDetailResponse(BaseModel):
    creator: CreatorOut
    posts: list[CreatorPostOut]


CreatorResponse = CreatorOut
CreatorsResponse = CreatorListResponse
CreatorPostResponse = CreatorPostOut


class AgencyBrief(BaseModel):
    min_avg_views: int = 100000
    min_engagement_rate: float = 4.0
    strategic_summary: str
    target_audience: str
    desired_vibe: str
    target_keywords: list[str] = Field(default_factory=list)
    objectives: list[str] = Field(default_factory=list)
    brand_safety_notes: str = ""


class CreatorBrief(BaseModel):
    execution_summary: str
    brief_5_points: list[str] = Field(default_factory=list)
    mandatory_rules: list[str] = Field(default_factory=list)
    caption_template: str = ""
    pinned_comment_template: str = ""


class BriefParseOutput(BaseModel):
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
    campaigns: list[CampaignSummaryOut]


class CampaignOut(BaseModel):
    id: str
    slug: str
    brand_name: str
    title: str
    status: CampaignStatus
    budget_eur: int
    deadline_date: str
    raw_brief_text: str
    agency_brief: dict[str, Any]
    creator_brief: dict[str, Any]
    created_at: str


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
    live_url: str | None = None


class AuditFinding(BaseModel):
    rule: str
    status: FindingStatus
    timestamp: str
    reason: str


class AuditResult(BaseModel):
    compliance_score: int = Field(ge=0, le=100)
    approved_for_brand: bool
    summary: str
    findings: list[AuditFinding] = Field(default_factory=list)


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
    assignment_data: dict[str, Any]
    submission_data: dict[str, Any] | None = None
    audit_result: dict[str, Any] | None = None
    approval_data: dict[str, Any] | None = None
    updated_at: str


class CampaignDetailResponse(BaseModel):
    campaign: CampaignOut
    deliverables: list[DeliverableOut]


class AssignmentUpdateRequest(BaseModel):
    publish_mode: PublishMode | None = None
    format: str | None = None
    fee_eur: int | None = None


class AuditDeliverableResponse(BaseModel):
    deliverable_id: str
    new_state: DeliverableState
    submission_data: dict[str, Any]
    audit_result: dict[str, Any]


class ApproveDeliverableRequest(BaseModel):
    action: ApproveAction
    review_comment: str = ""
    live_url: str | None = None


class ApproveDeliverableResponse(BaseModel):
    deliverable_id: str
    new_state: DeliverableState
    approval_data: dict[str, Any] | None = None


class AuditLogOut(BaseModel):
    id: str
    deliverable_id: str
    actor_role: str
    action: str
    details: dict[str, Any]
    created_at: str


class AuditLogListResponse(BaseModel):
    logs: list[AuditLogOut]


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