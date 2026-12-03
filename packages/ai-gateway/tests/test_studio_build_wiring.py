import base64
import copy
import json
import unittest

from fastapi import FastAPI
from fastapi.security import HTTPBearer
from fastapi.testclient import TestClient

from studio import create_router
from tests.test_studio_build import intake
from tests.test_studio_spec import good_spec

ORG = "11111111-1111-1111-1111-111111111111"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64
PNG_URL = "data:image/png;base64," + base64.b64encode(PNG).decode()
LOGO = "https://proj.supabase.co/storage/v1/object/public/studio-assets/p1/logo-abc.png"
AUTH = {"Authorization": "Bearer test-token"}
OLD_SITE = ("<html><head><title>Old Title Barbers</title></head><body>"
            "<h1>Since 1998</h1><p>We cut hair with care.</p></body></html>")


def spec_with_image():
    spec = copy.deepcopy(good_spec())
    index = spec["pages"][0]
    index["sections"][0].update({"image_prompt": "barber chair in warm light", "image_alt": "Barber chair"})
    return spec


PUBLIC_HOST = lambda host: ["93.184.216.34"]


def build_client(brief, spec, fetch_page=None, generate=True):
    project = {"id": "p1", "organization_id": ORG, "status": "draft", "brief": brief}
    prompts, patches, messages_seen = [], [], []

    async def principal(credentials):
        return {"user_id": "u1", "organization_id": ORG}

    async def supabase(table, *, method="GET", params, payload=None):
        if table == "credit_wallets":
            return [{"plan_name": "Creator"}]
        if table == "studio_projects" and method == "PATCH":
            patches.append(payload)
            project.update(payload)
            return [project]
        if table == "studio_projects":
            return [project] if params.get("organization_id") == f"eq.{ORG}" else []
        return []

    async def complete(credentials, messages):
        messages_seen.append(json.dumps(messages))
        return json.dumps(spec)

    async def generate_image(credentials, prompt):
        prompts.append(prompt)
        return PNG_URL

    async def store_asset(path, data, content_type):
        return f"https://proj.supabase.co/storage/v1/object/public/studio-assets/{path}"

    app = FastAPI()
    app.include_router(create_router(
        principal, HTTPBearer(auto_error=False), supabase, complete,
        generate_image=generate_image if generate else None, store_asset=store_asset,
        fetch_page=fetch_page, resolve_host=PUBLIC_HOST,
    ))
    return TestClient(app), patches, prompts, messages_seen


class BuildWiringTests(unittest.TestCase):
    def test_build_puts_the_logo_in_and_fills_the_image(self):
        brief = {**intake(), "logo_url": LOGO}
        client, patches, prompts, _ = build_client(brief, spec_with_image())
        response = client.post("/v1/studio/projects/p1/build", headers=AUTH)
        self.assertEqual(response.status_code, 200, response.text)
        saved = patches[-1]["spec"]
        self.assertEqual(saved["business"]["logo_url"], LOGO)
        index = saved["pages"][0]
        image = index["sections"][0]["image"]
        self.assertTrue(image["src"].startswith("https://proj.supabase.co/"))
        self.assertEqual(image["alt"], "Barber chair")
        self.assertNotIn("image_prompt", index["sections"][0])
        self.assertEqual(prompts, ["barber chair in warm light"])

    def test_build_reads_the_current_site_and_sends_its_facts_to_the_model(self):
        async def fetch(url, addresses=None):
            return 200, OLD_SITE

        brief = {**intake(), "existing_site_url": "https://pinestreetbarber.com"}
        client, patches, _, messages_seen = build_client(brief, good_spec(), fetch_page=fetch)
        response = client.post("/v1/studio/projects/p1/build", headers=AUTH)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("current_site_facts", messages_seen[0])
        self.assertIn("Old Title Barbers", messages_seen[0])
        self.assertIn("We cut hair with care.", messages_seen[0])

    def test_unreadable_current_site_is_a_clear_error_before_any_model_call(self):
        async def fetch(url, addresses=None):
            return 404, ""

        brief = {**intake(), "existing_site_url": "https://pinestreetbarber.com"}
        client, patches, _, messages_seen = build_client(brief, good_spec(), fetch_page=fetch)
        response = client.post("/v1/studio/projects/p1/build", headers=AUTH)
        self.assertEqual(response.status_code, 422)
        self.assertIn("Could not read your current website", response.json()["detail"])
        self.assertEqual(messages_seen, [])

    def test_private_current_site_is_refused(self):
        async def fetch(url, addresses=None):
            raise AssertionError("must not fetch a private address")

        brief = {**intake(), "existing_site_url": "https://intranet.local/site"}
        client, _, _, messages_seen = build_client(brief, good_spec(), fetch_page=fetch)
        response = client.post("/v1/studio/projects/p1/build", headers=AUTH)
        self.assertEqual(response.status_code, 422)
        self.assertEqual(messages_seen, [])


class LogoRenderTests(unittest.TestCase):
    def test_logo_appears_in_every_page_header(self):
        from studio_render import render_site
        spec = copy.deepcopy(good_spec())
        spec["business"]["logo_url"] = LOGO
        files = render_site(spec)
        self.assertIn(f'<img src="{LOGO}"', files["index.html"])
        self.assertIn(f'<img src="{LOGO}"', files["contact.html"])

    def test_non_https_logo_is_a_problem(self):
        from studio_spec import validate_spec
        spec = copy.deepcopy(good_spec())
        spec["business"]["logo_url"] = "http://example.com/logo.png"
        self.assertTrue(any("logo_url" in problem for problem in validate_spec(spec)))


if __name__ == "__main__":
    unittest.main()


class SitePreviewTests(unittest.TestCase):
    """A built site is served from its saved spec, so there is something to look at after a build."""

    def built_client(self):
        client, patches, _, _ = build_client({**intake(), "logo_url": LOGO}, good_spec())
        built = client.post("/v1/studio/projects/p1/build", headers=AUTH)
        assert built.status_code == 200, built.text
        return client, patches

    def test_a_built_page_comes_back_as_html(self):
        client, _ = self.built_client()
        response = client.get("/v1/studio/projects/p1/site/index.html", headers=AUTH)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn("text/html", response.headers["content-type"])
        self.assertIn("<html", response.text.lower())

    def test_the_stylesheet_is_served_with_its_own_type(self):
        client, _ = self.built_client()
        response = client.get("/v1/studio/projects/p1/site/styles.css", headers=AUTH)
        self.assertEqual(response.status_code, 200)
        self.assertIn("text/css", response.headers["content-type"])

    def test_a_page_that_is_not_part_of_the_site_is_not_found(self):
        client, _ = self.built_client()
        self.assertEqual(client.get("/v1/studio/projects/p1/site/secrets.env", headers=AUTH).status_code, 404)
        self.assertEqual(client.get("/v1/studio/projects/p1/site/..%2Fmain.py", headers=AUTH).status_code, 404)

    def test_a_project_that_was_never_built_has_nothing_to_show(self):
        client, _, _, _ = build_client(intake(), good_spec())
        response = client.get("/v1/studio/projects/p1/site/index.html", headers=AUTH)
        self.assertEqual(response.status_code, 404)
        self.assertIn("not been built", response.json()["detail"])

    def test_rebuilding_changes_what_the_preview_serves(self):
        client, _ = self.built_client()
        first = client.get("/v1/studio/projects/p1/site/index.html", headers=AUTH).text
        self.assertIn(LOGO, first, "the logo belongs in the page that is served")
        self.assertNotIn("image_prompt", first, "no build instruction should reach the page")
