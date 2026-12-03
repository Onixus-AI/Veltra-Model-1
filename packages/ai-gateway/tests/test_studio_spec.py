import copy
import unittest

from studio_render import render_site
from studio_spec import REQUIRED_PAGES, validate_spec

IMG = {"src": "/images/shop.jpg", "alt": "Barber trimming a client's beard in a warm shop"}


def section(kind, heading, **extra):
    return {"type": kind, "heading": heading, "body": "Clear, specific copy about the service and the result.", **extra}


def page(slug, title):
    return {
        "slug": slug,
        "title": title,
        "description": f"{title} for Pine Street Barber in downtown Boynton Beach, with clear next steps.",
        "sections": [
            section("hero", "Sharp cuts, shaved to perfection", cta_label="Book a chair", cta_href="/contact", image=dict(IMG)),
            section("cards", "What we offer", items=[{"title": "Fade", "body": "Clean fades every week."}]),
        ],
    }


def good_spec():
    pages = [page(slug, f"{slug.title()} | Pine Street Barber") for slug in REQUIRED_PAGES]
    contact = next(p for p in pages if p["slug"] == "contact")
    contact["sections"].append({"type": "contact_form", "heading": "Book or ask a question"})
    return {
        "business": {"name": "Pine Street Barber", "description": "Classic cuts and beard trims for men.",
                     "goal": "bookings", "phone": "561-555-0101"},
        "site": {"url": "https://pinestreetbarber.com",
                 "theme": {"primary": "#1d4ed8", "accent": "#f59e0b", "background": "#ffffff", "text": "#111827",
                           "font_heading": "Georgia, serif", "font_body": "system-ui, sans-serif"}},
        "pages": pages,
    }


class CompletenessGateTests(unittest.TestCase):
    def test_complete_spec_has_no_problems(self):
        self.assertEqual(validate_spec(good_spec()), [])

    def test_missing_required_page_is_reported(self):
        spec = good_spec()
        spec["pages"] = [p for p in spec["pages"] if p["slug"] != "terms"]
        self.assertIn("The terms page is missing.", validate_spec(spec))

    def test_placeholder_text_blocks_completion(self):
        spec = good_spec()
        spec["pages"][0]["sections"][0]["heading"] = "Your heading goes here"
        problems = validate_spec(spec)
        self.assertTrue(any("placeholder text" in p for p in problems))

    def test_lorem_in_body_blocks_completion(self):
        spec = good_spec()
        spec["pages"][1]["sections"][1]["items"][0]["body"] = "Lorem ipsum dolor sit amet."
        self.assertTrue(any("placeholder text" in p for p in validate_spec(spec)))

    def test_images_need_real_alt_text(self):
        spec = good_spec()
        spec["pages"][0]["sections"][0]["image"]["alt"] = "img"
        self.assertTrue(any("alt text" in p for p in validate_spec(spec)))

    def test_contact_page_needs_a_form(self):
        spec = good_spec()
        contact = next(p for p in spec["pages"] if p["slug"] == "contact")
        contact["sections"] = [s for s in contact["sections"] if s["type"] != "contact_form"]
        self.assertIn("contact: the contact page needs a contact form.", validate_spec(spec))

    def test_bad_color_and_non_https_url_are_reported(self):
        spec = good_spec()
        spec["site"]["theme"]["primary"] = "blue"
        spec["site"]["url"] = "http://pinestreetbarber.com"
        problems = validate_spec(spec)
        self.assertIn("site.theme.primary must be a six-digit hex color.", problems)
        self.assertIn("site.url must be an https address.", problems)

    def test_customer_contact_is_required(self):
        spec = good_spec()
        del spec["business"]["phone"]
        self.assertTrue(any("email or phone" in p for p in validate_spec(spec)))

    def test_title_and_description_lengths(self):
        spec = good_spec()
        spec["pages"][0]["title"] = "Home"
        spec["pages"][0]["description"] = "Too short."
        problems = validate_spec(spec)
        self.assertTrue(any("page title must be 10 to 60" in p for p in problems))
        self.assertTrue(any("meta description must be 50 to 160" in p for p in problems))

    def test_hero_must_be_first(self):
        spec = good_spec()
        spec["pages"][0]["sections"].reverse()
        self.assertTrue(any("first section must be a hero" in p for p in validate_spec(spec)))


class RenderTests(unittest.TestCase):
    def test_renders_every_required_page_and_support_files(self):
        files = render_site(good_spec())
        for name in ["index.html", "about.html", "services.html", "contact.html", "privacy.html", "terms.html",
                     "404.html", "sitemap.xml", "robots.txt", "styles.css"]:
            self.assertIn(name, files)

    def test_each_page_has_title_description_canonical_and_schema(self):
        home = render_site(good_spec())["index.html"]
        self.assertIn("<title>Home | Pine Street Barber</title>", home)
        self.assertIn('name="description"', home)
        self.assertIn('rel="canonical" href="https://pinestreetbarber.com/"', home)
        self.assertIn('"@type":"LocalBusiness"', home)
        self.assertIn('lang="en"', home)

    def test_contact_form_has_a_honeypot_and_labels(self):
        contact = render_site(good_spec())["contact.html"]
        self.assertIn('name="website"', contact)
        self.assertIn('for="email"', contact)

    def test_user_text_is_escaped(self):
        spec = good_spec()
        spec["pages"][0]["sections"][1]["body"] = 'Trims <script>alert(1)</script> & "shaves"'
        home = render_site(spec)["index.html"]
        self.assertNotIn("<script>alert(1)</script>", home)
        self.assertIn("&lt;script&gt;", home)

    def test_sitemap_lists_all_pages(self):
        sitemap = render_site(good_spec())["sitemap.xml"]
        self.assertIn("<loc>https://pinestreetbarber.com/about</loc>", sitemap)

    def test_refuses_incomplete_spec(self):
        spec = copy.deepcopy(good_spec())
        spec["pages"] = spec["pages"][:2]
        with self.assertRaisesRegex(ValueError, "not complete yet"):
            render_site(spec)


if __name__ == "__main__":
    unittest.main()
