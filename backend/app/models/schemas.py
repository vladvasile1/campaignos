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