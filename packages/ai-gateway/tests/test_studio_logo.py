import base64
import unittest

from fastapi import FastAPI
from fastapi.security import HTTPBearer
from fastapi.testclient import TestClient

from studio import create_router
from tests.test_studio_build import intake

ORG = "11111111-1111-1111-1111-111111111111"
OTHER_ORG = "99999999-9999-9999-9999-999999999999"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64
JPEG = b"\xff\xd8\xff" + b"0" * 64
PNG_URL = "data:image/png;base64," + base64.b64encode(PNG).decode()


async def no_chat(credentials, messages):
    raise AssertionError("not used")


def build_app(plan="Creator", project_org=ORG, generate=None, store=True):
    project = {"id": "p1", "organization_id": project_org, "status": "draft", "brief": {**intake(), "business_name": "Pine Street Barber"}}
    stored, patches = [], []

    async def principal(credentials):
        return {"user_id": "u1", "organization_id": ORG}

    async def supabase(table, *, method="GET", params, payload=None):
        if table == "credit_wallets":
            return [{"plan_name": plan}]
        if table == "studio_projects" and method == "PATCH":
            patches.append(payload)
            return [{**project, **payload}]
        if table == "studio_projects":
            # Behaves like the database: the row comes back only when the org filter matches its owner.
            return [project] if params.get("organization_id") == f"eq.{project['organization_id']}" else []
        return []

    async def store_asset(path, data, content_type):
        stored.append((path, content_type, len(data)))
        return f"https://proj.supabase.co/storage/v1/object/public/studio-assets/{path}"

    app = FastAPI()
    app.include_router(create_router(principal, HTTPBearer(auto_error=False), supabase, no_chat,
                                     generate_image=generate, store_asset=store_asset if store else None))
    return TestClient(app), stored, patches


AUTH = {"Authorization": "Bearer test-token"}


class LogoUploadTests(unittest.TestCase):
    def test_uploaded_png_is_stored_and_saved_to_the_brief(self):
        client, stored, patches = build_app()
        response = client.post("/v1/studio/projects/p1/logo", json={"data_url": PNG_URL}, headers=AUTH)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["logo_url"].startswith("https://proj.supabase.co/"))
        self.assertEqual(stored[0][0].split("/")[0], "p1")
        self.assertEqual(stored[0][1], "image/png")
        self.assertIn("logo_url", patches[0]["brief"])

    def test_disguised_file_is_refused(self):
        client, stored, _ = build_app()
        url = "data:image/png;base64," + base64.b64encode(JPEG).decode()
        response = client.post("/v1/studio/projects/p1/logo", json={"data_url": url}, headers=AUTH)
        self.assertEqual(response.status_code, 422)
        self.assertEqual(stored, [])

    def test_svg_is_refused(self):
        client, stored, _ = build_app()
        url = "data:image/svg+xml;base64," + base64.b64encode(b"<svg onload=x></svg>").decode()
        response = client.post("/v1/studio/projects/p1/logo", json={"data_url": url}, headers=AUTH)
        self.assertEqual(response.status_code, 422)
        self.assertEqual(stored, [])

    def test_another_organizations_project_is_not_found(self):
        client, stored, _ = build_app(project_org=OTHER_ORG)
        response = client.post("/v1/studio/projects/p1/logo", json={"data_url": PNG_URL}, headers=AUTH)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(stored, [])

    def test_personal_plan_is_refused(self):
        client, stored, _ = build_app(plan="Personal")
        response = client.post("/v1/studio/projects/p1/logo", json={"data_url": PNG_URL}, headers=AUTH)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(stored, [])


class LogoGenerateTests(unittest.TestCase):
    def test_generated_logo_uses_the_brand_and_is_saved(self):
        prompts = []

        async def generate(credentials, prompt):
            prompts.append(prompt)
            return PNG_URL

        client, stored, patches = build_app(generate=generate)
        response = client.post("/v1/studio/projects/p1/logo/generate", headers=AUTH)
        self.assertEqual(response.status_code, 200)
        self.assertIn("Pine Street Barber", prompts[0])
        self.assertIn("no text", prompts[0])
        self.assertEqual(stored[0][1], "image/png")
        self.assertIn("logo_url", patches[0]["brief"])

    def test_failed_generation_returns_a_clear_error_and_saves_nothing(self):
        async def generate(credentials, prompt):
            return "https://not-a-data-url.example/logo.png"

        client, stored, patches = build_app(generate=generate)
        response = client.post("/v1/studio/projects/p1/logo/generate", headers=AUTH)
        self.assertEqual(response.status_code, 502)
        self.assertIn("upload your own", response.json()["detail"])
        self.assertEqual(stored, [])
        self.assertEqual(patches, [])

    def test_generation_unavailable_when_not_configured(self):
        client, _, _ = build_app(generate=None)
        response = client.post("/v1/studio/projects/p1/logo/generate", headers=AUTH)
        self.assertEqual(response.status_code, 503)


if __name__ == "__main__":
    unittest.main()
