"""Images and logos for a studio site: upload checks, logo prompt, and filling image slots."""

from __future__ import annotations

import base64
import copy
from typing import Any, Awaitable, Callable

import httpx

MAX_UPLOAD_BYTES = 2_000_000
ALLOWED = {"image/png", "image/jpeg", "image/webp"}


def detect_image_type(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def validate_upload(content_type: str, data: bytes) -> str:
    """Accept only real PNG, JPEG or WebP files, checked by their bytes, not by the file name."""
    if content_type not in ALLOWED:
        raise ValueError("Upload a PNG, JPEG or WebP logo.")
    if not data:
        raise ValueError("The logo file is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise ValueError("The logo must be 2 MB or smaller.")
    actual = detect_image_type(data)
    if actual != content_type:
        raise ValueError("The file is not the image type it claims to be.")
    return actual


def logo_prompt(business_name: str, what_it_does: str, look: str, primary: str | None) -> str:
    color = f" Use {primary} as the main color." if primary else ""
    return (
        f"A simple, professional logo mark for {business_name}, a business that {what_it_does[:200]}. "
        f"Style: {look}. Flat shapes, no photographs, no tiny detail, readable at small sizes.{color} "
        "The logo must contain no text other than the business initials, if any."
    )


async def fill_images(
    spec: dict[str, Any],
    generate: Callable[[str], Awaitable[str]],
    store: Callable[[str, str], Awaitable[str]],
) -> dict[str, Any]:
    """Generate and store an image for every slot that asked for one.

    A slot whose image fails is removed, so the site never ships a broken or placeholder image.
    """
    result = copy.deepcopy(spec)
    index = 0
    for page in result.get("pages", []):
        for section in page.get("sections", []):
            prompt = section.pop("image_prompt", None)
            alt = section.pop("image_alt", None)
            if not prompt:
                continue
            index += 1
            if not (alt or "").strip():
                continue
            try:
                data_url = await generate(prompt)
                src = await store(data_url, f"{page.get('slug', 'page')}-{index}")
                section["image"] = {"src": src, "alt": alt.strip()}
            except Exception:
                section.pop("image", None)
    return result


def decode_data_url(data_url: str) -> tuple[str, bytes]:
    if not data_url.startswith("data:") or ";base64," not in data_url:
        raise ValueError("Expected a base64 image.")
    header, encoded = data_url.split(";base64,", 1)
    content_type = header[5:]
    data = base64.b64decode(encoded, validate=True)
    return validate_upload(content_type, data), data


async def store_public_asset(client: httpx.AsyncClient, supabase_url: str, service_key: str,
                             path: str, data: bytes, content_type: str) -> str:
    """Save to the public studio-assets bucket and return the permanent public URL."""
    base = supabase_url.rstrip("/")
    response = await client.post(
        f"{base}/storage/v1/object/studio-assets/{path}",
        content=data,
        headers={"Authorization": f"Bearer {service_key}", "apikey": service_key,
                 "Content-Type": content_type, "x-upsert": "true"},
    )
    response.raise_for_status()
    return f"{base}/storage/v1/object/public/studio-assets/{path}"
