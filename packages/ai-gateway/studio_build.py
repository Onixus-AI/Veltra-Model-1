"""Intake rules, the one-shot prompt, and the build loop. No I/O: the model call is injected."""

from __future__ import annotations

import json
import re
from typing import Any, Awaitable, Callable

from studio_core import GOALS
from studio_render import render_site
from studio_spec import validate_spec

LOOKS = frozenset({"clean", "bold", "editorial", "warm"})
TONES = frozenset({"warm", "premium", "direct", "playful", "editorial"})
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_ATTEMPTS = 3


class BuildFailed(Exception):
    def __init__(self, problems: list[str]):
        super().__init__("The site could not be completed.")
        self.problems = problems


def _text(value: Any, field: str, low: int, high: int) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{field} must be text.")
    text = " ".join(value.split())
    if not low <= len(text) <= high:
        raise ValueError(f"{field} must be {low} to {high} characters.")
    return text


def _https(value: Any, field: str) -> str:
    text = _text(value, field, 8, 300)
    if not text.startswith("https://"):
        raise ValueError(f"{field} must start with https://.")
    return text


def validate_intake(data: Any) -> dict[str, Any]:
    """Everything the model needs, collected once. Raises ValueError with a readable message."""
    if not isinstance(data, dict):
        raise ValueError("Send the business information as an object.")
    goal = data.get("goal")
    if goal not in GOALS:
        raise ValueError("Choose what the website should do: calls, bookings, sales or leads.")
    look = data.get("look")
    if look not in LOOKS:
        raise ValueError("Choose a look: clean, bold, editorial or warm.")
    tone = data.get("tone")
    if tone not in TONES:
        raise ValueError("Choose a tone: warm, premium, direct, playful or editorial.")
    services = data.get("services")
    if not isinstance(services, list) or not 1 <= len(services) <= 8:
        raise ValueError("Add between 1 and 8 services.")
    clean_services = [
        {
            "name": _text(s.get("name") if isinstance(s, dict) else None, "Service name", 2, 80),
            "description": _text(s.get("description") if isinstance(s, dict) else None, "Service description", 10, 400),
        }
        for s in services
    ]
    phone = data.get("phone")
    email = data.get("email")
    if not ((isinstance(phone, str) and phone.strip()) or (isinstance(email, str) and "@" in email)):
        raise ValueError("Add a phone number or an email so customers can reach the business.")

    intake: dict[str, Any] = {
        "business_name": _text(data.get("business_name"), "Business name", 2, 80),
        "what_it_does": _text(data.get("what_it_does"), "What the business does", 20, 1000),
        "goal": goal,
        "look": look,
        "tone": tone,
        "services": clean_services,
        "location": _text(data.get("location"), "Service area or location", 3, 200),
        "legal_name": _text(data.get("legal_name"), "Legal business name", 2, 120),
        "cta_label": _text(data.get("cta_label"), "Button text", 2, 40),
    }
    if isinstance(phone, str) and phone.strip():
        intake["phone"] = _text(phone, "Phone", 7, 30)
    if isinstance(email, str) and "@" in email:
        intake["email"] = _text(email, "Email", 5, 120)
    for optional, field in (("audience", "Who it is for"), ("hours", "Hours")):
        if data.get(optional) not in (None, ""):
            intake[optional] = _text(data[optional], field, 3, 300)
    if data.get("booking_url") not in (None, ""):
        intake["booking_url"] = _https(data["booking_url"], "Booking link")
    if data.get("existing_site_url") not in (None, ""):
        intake["existing_site_url"] = _https(data["existing_site_url"], "Current website")
    if data.get("social_links"):
        links = data["social_links"]
        if not isinstance(links, list) or len(links) > 5:
            raise ValueError("Add up to 5 social links.")
        intake["social_links"] = [_https(link, "Social link") for link in links]
    if data.get("testimonials"):
        items = data["testimonials"]
        if not isinstance(items, list) or len(items) > 5:
            raise ValueError("Add up to 5 testimonials.")
        intake["testimonials"] = [
            {
                "quote": _text(t.get("quote") if isinstance(t, dict) else None, "Testimonial", 20, 300),
                "name": _text(t.get("name") if isinstance(t, dict) else None, "Testimonial name", 2, 80),
            }
            for t in items
        ]
    colors = data.get("colors")
    if colors not in (None, {}):
        if not isinstance(colors, dict) or not all(isinstance(colors.get(k), str) and HEX.match(colors[k]) for k in ("primary", "accent")):
            raise ValueError("Brand colors must be two six-digit hex colors: primary and accent.")
        intake["colors"] = {"primary": colors["primary"], "accent": colors["accent"]}
    return intake


SPEC_CONTRACT = """Return ONE JSON object and nothing else. Shape:
{"business":{"name","description","goal","phone"?,"email"?,"address"?,"legal_name"},
 "site":{"url":"https://...","theme":{"primary","accent","background","text","font_heading","font_body"}},
 "pages":[{"slug","title","description","sections":[...]}]}
Required page slugs: home, about, services, contact, privacy, terms.
Page title 10-60 characters. Meta description 50-160 characters. Two to twelve sections per page; the first is a hero.
Section types: hero, text, cards, cta, faq, contact_form, testimonials, hours, legal.
Each section has "type", "heading" (not for legal/contact_form when empty), "body", optional "items" for cards/faq/testimonials,
optional "cta_label" and "cta_href". Do not include image objects; images are added later.
The contact page must contain one contact_form section. Privacy and terms pages use a legal section with the legal name.
Write real copy specific to this business from the information given. No placeholder text, no lorem ipsum, no bracketed text,
no example.com, no "coming soon". Do not invent awards, licenses, prices or reviews that were not given."""

LOOK_GUIDE = {
    "clean": "white background, charcoal text, one restrained accent color, generous spacing",
    "bold": "high contrast, large headings, a strong primary color, short punchy sections",
    "editorial": "serif headings, long-form storytelling, off-white background, understated accents",
    "warm": "soft neutrals, rounded shapes, friendly serif or sans headings, inviting tone",
}


def build_messages(intake: dict[str, Any]) -> list[dict[str, str]]:
    system = (
        SPEC_CONTRACT
        + f"\nVisual direction for this look: {LOOK_GUIDE[intake['look']]}."
        + f"\nTone of voice: {intake['tone']}. Goal of the site: {intake['goal']}."
        + "\nIf the intake includes current_site_facts, use only those facts and never copy the old wording."
        + "\nFor a hero or section that should show a picture, add image_prompt (a photo description with no text in it)"
        + " and image_alt (a short, specific description of the picture). Leave both out when no picture is needed."
    )
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": "Business intake:\n" + json.dumps(intake, indent=2)},
    ]


def parse_spec(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    fence = re.match(r"^```(?:json)?\s*(.*?)\s*```$", cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    try:
        spec = json.loads(cleaned)
    except json.JSONDecodeError as error:
        raise ValueError("The model did not return valid JSON.") from error
    if not isinstance(spec, dict):
        raise ValueError("The model did not return a site object.")
    return spec


Complete = Callable[[list[dict[str, str]]], Awaitable[str]]


async def build_site(intake: dict[str, Any], complete: Complete, max_attempts: int = MAX_ATTEMPTS,
                     fill: Callable[[dict[str, Any]], Awaitable[dict[str, Any]]] | None = None):
    """Generate, check, and repair until the site is complete or the attempts run out.

    `fill` runs once the spec is accepted: it generates and stores the images, then the spec is checked again.
    """
    messages = build_messages(intake)
    problems: list[str] = []
    for attempt in range(1, max_attempts + 1):
        text = await complete(messages)
        try:
            spec = parse_spec(text)
            problems = validate_spec(spec)
        except ValueError as error:
            problems = [str(error)]
        if not problems:
            if fill is not None:
                spec = await fill(spec)
                late = validate_spec(spec)
                if late:
                    raise BuildFailed(late)
            return spec, render_site(spec), attempt
        messages = [
            *messages,
            {"role": "assistant", "content": text},
            {"role": "user", "content": "Fix every problem below and return the complete JSON object only:\n- " + "\n- ".join(problems)},
        ]
    raise BuildFailed(problems)
