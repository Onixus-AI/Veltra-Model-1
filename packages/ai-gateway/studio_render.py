"""Turn a complete site spec into static files. Refuses incomplete specs."""

from __future__ import annotations

from html import escape

from studio_spec import REQUIRED_PAGES, validate_spec

CSS = """
*{box-sizing:border-box}body{margin:0;font-family:var(--font-body);color:var(--text);background:var(--background);line-height:1.6}
h1,h2,h3{font-family:var(--font-heading);line-height:1.15;margin:0 0 .5em}
header,footer{padding:1.25rem 1.5rem;display:flex;flex-wrap:wrap;gap:1rem;align-items:center;justify-content:space-between}
nav a{margin-right:1rem;color:var(--text);text-decoration:none}
section{padding:3rem 1.5rem;max-width:1080px;margin:0 auto}
.hero{padding-top:4rem}.btn{display:inline-block;padding:.8rem 1.25rem;border-radius:.5rem;background:var(--primary);color:#fff;text-decoration:none;font-weight:600}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1.25rem}.card{border:1px solid #0001;border-radius:.75rem;padding:1.25rem}
img{max-width:100%;height:auto;border-radius:.75rem}
form label{display:block;margin:.75rem 0 .25rem}input,textarea{width:100%;padding:.7rem;border:1px solid #0003;border-radius:.5rem;font:inherit}
.visually-hidden{position:absolute;left:-9999px}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
@media (prefers-reduced-motion: reduce){*{transition:none!important;animation:none!important}}
"""


def _section(section: dict) -> str:
    kind = section["type"]
    parts = []
    if section.get("image"):
        image = section["image"]
        parts.append(f'<img src="{escape(image["src"], quote=True)}" alt="{escape(image["alt"], quote=True)}" loading="lazy">')
    if section.get("heading"):
        parts.append(f"<h2>{escape(section['heading'])}</h2>" if kind != "hero" else f"<h1>{escape(section['heading'])}</h1>")
    if section.get("body"):
        parts.append(f"<p>{escape(section['body'])}</p>")
    if kind == "cards":
        cards = "".join(
            f'<div class="card"><h3>{escape(c["title"])}</h3><p>{escape(c["body"])}</p></div>' for c in section.get("items", [])
        )
        parts.append(f'<div class="cards">{cards}</div>')
    if kind == "faq":
        parts.append("".join(f"<h3>{escape(q['question'])}</h3><p>{escape(q['answer'])}</p>" for q in section.get("items", [])))
    if kind == "contact_form":
        parts.append(
            '<form action="/contact" method="post">'
            '<label for="name">Name</label><input id="name" name="name" required autocomplete="name">'
            '<label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email">'
            '<label for="message">How can we help?</label><textarea id="message" name="message" rows="5" required></textarea>'
            '<label class="visually-hidden" for="website">Leave this empty</label><input class="visually-hidden" id="website" name="website" tabindex="-1" autocomplete="off">'
            '<p><button class="btn" type="submit">Send message</button></p></form>'
        )
    if section.get("cta_label") and section.get("cta_href"):
        parts.append(f'<p><a class="btn" href="{escape(section["cta_href"], quote=True)}">{escape(section["cta_label"])}</a></p>')
    return f'<section class="{escape(kind)}">' + "".join(parts) + "</section>"


def _file_name(slug: str) -> str:
    return "index.html" if slug == "home" else f"{slug}.html"


def render_site(spec: dict) -> dict[str, str]:
    problems = validate_spec(spec)
    if problems:
        raise ValueError("The site is not complete yet: " + " ".join(problems))
    site, business, theme = spec["site"], spec["business"], spec["site"]["theme"]
    base = site["url"].rstrip("/")
    pages = {page["slug"]: page for page in spec["pages"]}
    nav = "".join(f'<a href="/{"" if s == "home" else s}">{escape(pages[s]["title"].split("|")[0].strip())}</a>' for s in REQUIRED_PAGES)
    vars_css = (
        f":root{{--primary:{theme['primary']};--accent:{theme['accent']};--background:{theme['background']};"
        f"--text:{theme['text']};--font-heading:{theme['font_heading']};--font-body:{theme['font_body']}}}"
    )
    schema = (
        '{"@context":"https://schema.org","@type":"LocalBusiness","name":' + _json(business["name"])
        + ',"description":' + _json(business["description"]) + ',"url":' + _json(base) + "}"
    )
    logo = ""
    if business.get("logo_url"):
        logo = f'<img src="{escape(business["logo_url"], quote=True)}" alt="{escape(business["name"], quote=True)} logo" height="44">'
    files: dict[str, str] = {"styles.css": vars_css + CSS}
    for slug in REQUIRED_PAGES:
        page = pages[slug]
        canonical = f"{base}/{'' if slug == 'home' else slug}"
        body = "".join(_section(s) for s in page["sections"])
        files[_file_name(slug)] = (
            "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">"
            "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            f"<title>{escape(page['title'])}</title>"
            f"<meta name=\"description\" content=\"{escape(page['description'], quote=True)}\">"
            f"<link rel=\"canonical\" href=\"{escape(canonical, quote=True)}\">"
            f"<meta property=\"og:title\" content=\"{escape(page['title'], quote=True)}\">"
            f"<meta property=\"og:description\" content=\"{escape(page['description'], quote=True)}\">"
            "<link rel=\"stylesheet\" href=\"/styles.css\">"
            f"<script type=\"application/ld+json\">{schema}</script></head>"
            f"<body><header>{logo}<strong>{escape(business['name'])}</strong><nav>{nav}</nav></header>"
            f"<main>{body}</main><footer><p>{escape(business['name'])}</p></footer></body></html>"
        )
    files["404.html"] = (
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Page not found</title>"
        "<meta name=\"description\" content=\"The page you were looking for is not here. Return to the home page.\">"
        "<link rel=\"stylesheet\" href=\"/styles.css\"></head><body><section><h1>Page not found</h1>"
        "<p><a class=\"btn\" href=\"/\">Back to home</a></p></section></body></html>"
    )
    urls = [f"{base}/{'' if s == 'home' else s}" for s in REQUIRED_PAGES]
    files["sitemap.xml"] = (
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join(f"<url><loc>{escape(u)}</loc></url>" for u in urls) + "</urlset>"
    )
    files["robots.txt"] = f"User-agent: *\nAllow: /\nSitemap: {base}/sitemap.xml\n"
    return files


def _json(value: str) -> str:
    import json

    return json.dumps(value)
