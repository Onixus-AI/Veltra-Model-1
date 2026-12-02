"""Read a client's current website so its facts can seed the new site. Public https only."""

from __future__ import annotations

import ipaddress
import re
import socket
from html.parser import HTMLParser
from typing import Awaitable, Callable
from urllib.parse import urljoin, urlparse

MAX_BYTES = 1_000_000
MAX_REDIRECTS = 3
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE = re.compile(r"\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b")


def assert_public_https(url: str, resolve: Callable[[str], list[str]] = None) -> list[str]:
    """Refuse anything that is not https to a public address (blocks localhost and private networks).

    Returns the validated addresses so the fetch can connect to exactly these, not re-resolve the name.
    """
    parsed = urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("Use a public https address for the current website.")
    host = parsed.hostname.lower()
    if host in ("localhost",) or host.endswith(".local") or host.endswith(".internal"):
        raise ValueError("Use a public https address for the current website.")
    try:
        addresses = resolve(host) if resolve else [info[4][0] for info in socket.getaddrinfo(host, 443)]
    except socket.gaierror as error:
        raise ValueError("That website could not be found.") from error
    if not addresses:
        raise ValueError("That website could not be found.")
    for address in addresses:
        if not ipaddress.ip_address(address).is_global:
            raise ValueError("Use a public https address for the current website.")
    return list(addresses)


class _Extract(HTMLParser):
    def __init__(self, base: str):
        super().__init__(convert_charrefs=True)
        self.base = base
        self.title = ""
        self.description = ""
        self.images: list[str] = []
        self.headings: list[str] = []
        self.paragraphs: list[str] = []
        self._stack: list[str] = []
        self._buffer: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag in ("script", "style", "noscript"):
            self._skip += 1
        if tag in ("title", "h1", "h2", "h3", "p"):
            self._stack.append(tag)
            self._buffer = []
        if tag == "meta":
            name = (values.get("name") or values.get("property") or "").lower()
            if name == "description" and not self.description:
                self.description = (values.get("content") or "").strip()
            if name == "og:image" and values.get("content"):
                self.images.append(urljoin(self.base, values["content"]))
        if tag == "img" and values.get("src"):
            self.images.append(urljoin(self.base, values["src"]))

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript") and self._skip:
            self._skip -= 1
        if self._stack and self._stack[-1] == tag:
            self._stack.pop()
            text = " ".join("".join(self._buffer).split())
            if text:
                if tag == "title":
                    self.title = self.title or text
                elif tag in ("h1", "h2", "h3"):
                    self.headings.append(text[:200])
                else:
                    self.paragraphs.append(text[:300])
            self._buffer = []

    def handle_data(self, data):
        if self._skip == 0 and self._stack:
            self._buffer.append(data)


async def crawl_site(url: str, fetch: Callable[[str], Awaitable[tuple[str, str]]], resolve=None) -> dict:
    """Return facts from a public page: title, description, headings, paragraphs, images, contact details."""
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        addresses = assert_public_https(current, resolve)
        status, body = await fetch(current, addresses)
        if status in (301, 302, 303, 307, 308):
            current = urljoin(current, body)
            continue
        break
    else:
        raise ValueError("That website redirects too many times.")
    if status != 200:
        raise ValueError("That website could not be read.")
    parser = _Extract(current)
    parser.feed(body[:MAX_BYTES])
    text = " ".join(parser.paragraphs + parser.headings)
    return {
        "source": current,
        "title": parser.title[:120],
        "description": parser.description[:300],
        "headings": parser.headings[:15],
        "paragraphs": parser.paragraphs[:25],
        "images": [img for img in dict.fromkeys(parser.images) if img.startswith("https://")][:10],
        "emails": sorted(set(EMAIL.findall(text)))[:3],
        "phones": sorted(set(PHONE.findall(text)))[:3],
    }
