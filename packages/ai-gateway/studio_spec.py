"""Site spec and the completeness gate. A site is complete only when validate_spec returns no problems."""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

REQUIRED_PAGES = ("home", "about", "services", "contact", "privacy", "terms")
SECTION_TYPES = frozenset({"hero", "text", "cards", "cta", "faq", "contact_form", "testimonials", "hours", "legal"})
THEME_COLORS = ("primary", "accent", "background", "text")

PLACEHOLDER = re.compile(
    r"lorem ipsum|your heading|your content|your page title|\bTODO\b|placeholder|coming soon|"
    r"example\.com|\[[^\]]*\]|xxx|insert .* here",
    re.IGNORECASE,
)
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def _strings(value: Any, path: str):
    if isinstance(value, str):
        yield path, value
    elif isinstance(value, dict):
        for key, item in value.items():
            yield from _strings(item, f"{path}.{key}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from _strings(item, f"{path}[{index}]")


def _text_ok(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def validate_spec(spec: Any) -> list[str]:
    """Return every problem a person would see on the finished site. Empty means complete."""
    problems: list[str] = []
    if not isinstance(spec, dict):
        return ["The site spec must be an object."]

    business = spec.get("business") if isinstance(spec.get("business"), dict) else {}
    for field in ("name", "description", "goal"):
        if not _text_ok(business.get(field)):
            problems.append(f"business.{field} is missing.")
    if business.get("logo_url") not in (None, "") and not str(business.get("logo_url")).startswith("https://"):
        problems.append("business.logo_url must be an https address.")
    if not (_text_ok(business.get("email")) or _text_ok(business.get("phone"))):
        problems.append("business needs an email or phone so customers can reach it.")

    site = spec.get("site") if isinstance(spec.get("site"), dict) else {}
    url = urlparse(str(site.get("url", "")))
    if url.scheme != "https" or not url.netloc:
        problems.append("site.url must be an https address.")
    theme = site.get("theme") if isinstance(site.get("theme"), dict) else {}
    for color in THEME_COLORS:
        if not (isinstance(theme.get(color), str) and HEX.match(theme[color])):
            problems.append(f"site.theme.{color} must be a six-digit hex color.")
    for font in ("font_heading", "font_body"):
        if not _text_ok(theme.get(font)):
            problems.append(f"site.theme.{font} is missing.")

    pages = spec.get("pages") if isinstance(spec.get("pages"), list) else []
    slugs = [page.get("slug") for page in pages if isinstance(page, dict)]
    for slug in REQUIRED_PAGES:
        if slug not in slugs:
            problems.append(f"The {slug} page is missing.")
    if len(slugs) != len(set(slugs)):
        problems.append("Each page slug must be unique.")

    for page in pages:
        if not isinstance(page, dict):
            problems.append("Each page must be an object.")
            continue
        slug = page.get("slug", "?")
        title, description = page.get("title", ""), page.get("description", "")
        if not (isinstance(title, str) and 10 <= len(title.strip()) <= 60):
            problems.append(f"{slug}: the page title must be 10 to 60 characters.")
        if not (isinstance(description, str) and 50 <= len(description.strip()) <= 160):
            problems.append(f"{slug}: the meta description must be 50 to 160 characters.")
        sections = page.get("sections") if isinstance(page.get("sections"), list) else []
        if not 2 <= len(sections) <= 12:
            problems.append(f"{slug}: a page needs 2 to 12 sections.")
        elif not (isinstance(sections[0], dict) and sections[0].get("type") == "hero"):
            problems.append(f"{slug}: the first section must be a hero.")
        for index, section in enumerate(sections):
            where = f"{slug} section {index + 1}"
            if not isinstance(section, dict) or section.get("type") not in SECTION_TYPES:
                problems.append(f"{where}: unknown section type.")
                continue
            if section["type"] in {"hero", "text", "cta"} and not _text_ok(section.get("heading")):
                problems.append(f"{where}: heading is missing.")
            image = section.get("image")
            if image is not None:
                alt = image.get("alt") if isinstance(image, dict) else None
                if not (isinstance(alt, str) and len(alt.strip()) >= 5):
                    problems.append(f"{where}: every image needs descriptive alt text.")
                src = image.get("src") if isinstance(image, dict) else None
                if not (isinstance(src, str) and (src.startswith("https://") or src.startswith("/"))):
                    problems.append(f"{where}: image src must be https or a site path.")
        if slug == "contact" and not any(isinstance(s, dict) and s.get("type") == "contact_form" for s in sections):
            problems.append("contact: the contact page needs a contact form.")

    for path, value in _strings(spec, "spec"):
        if PLACEHOLDER.search(value):
            problems.append(f"{path} still contains placeholder text.")
    return problems
