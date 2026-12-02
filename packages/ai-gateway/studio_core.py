"""Pure rules for the Workspace website studio. No I/O, so they are unit-tested directly."""

from __future__ import annotations

from typing import Any

# Plans that may use the website studio. Keys are lowercase wallet plan names.
STUDIO_PLANS = frozenset({"creator", "dev"})

GOALS = frozenset({"calls", "bookings", "sales", "leads"})


def studio_plan(plan_name: str | None) -> str | None:
    """Return the normalized studio plan, or None when the plan has no studio access.

    Unknown or legacy names (for example "Veltra $59/month") return None, so they fail closed.
    """
    if not plan_name:
        return None
    key = plan_name.strip().lower()
    return key if key in STUDIO_PLANS else None


def studio_entitled(plan_name: str | None) -> bool:
    return studio_plan(plan_name) is not None


def _text(value: Any, field: str, low: int, high: int) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{field} must be text.")
    text = " ".join(value.split())
    if not low <= len(text) <= high:
        raise ValueError(f"{field} must be {low} to {high} characters.")
    return text


def validate_brief(data: Any) -> dict[str, Any]:
    """Validate the Describe step. Raises ValueError with a message the person can read."""
    if not isinstance(data, dict):
        raise ValueError("Send the business brief as an object.")
    goal = data.get("goal")
    if goal not in GOALS:
        raise ValueError("Choose what the website should do: calls, bookings, sales or leads.")
    brief: dict[str, Any] = {
        "name": _text(data.get("name"), "Business name", 2, 80),
        "description": _text(data.get("description"), "What the business does", 20, 1000),
        "goal": goal,
    }
    audience = data.get("audience")
    if audience not in (None, ""):
        brief["audience"] = _text(audience, "Who it is for", 3, 300)
    return brief
