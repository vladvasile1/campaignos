from __future__ import annotations

VALID_STATES = (
    "BRIEFED",
    "DRAFT_UPLOADED",
    "AGENCY_REVIEW",
    "APPROVED",
    "PUBLISHED",
)

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "BRIEFED": {"DRAFT_UPLOADED", "AGENCY_REVIEW"},
    "DRAFT_UPLOADED": {"AGENCY_REVIEW"},
    "AGENCY_REVIEW": {"DRAFT_UPLOADED", "AGENCY_REVIEW", "APPROVED"},
    "APPROVED": {"DRAFT_UPLOADED", "AGENCY_REVIEW", "PUBLISHED"},
    "PUBLISHED": set(),
}


def can_transition(current_state: str, target_state: str) -> bool:
    if target_state not in VALID_STATES:
        return False
    if current_state == target_state:
        return True
    return target_state in ALLOWED_TRANSITIONS.get(current_state, set())


def assert_transition(current_state: str, target_state: str) -> str:
    if not can_transition(current_state, target_state):
        raise ValueError(
            f"Tranziție de stare invalidă: '{current_state}' → '{target_state}'."
        )
    return target_state
