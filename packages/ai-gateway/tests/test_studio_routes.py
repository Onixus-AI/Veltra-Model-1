import unittest

from fastapi import FastAPI
from fastapi.security import HTTPBearer
from fastapi.testclient import TestClient

from studio import create_router

ORG = "11111111-1111-1111-1111-111111111111"
USER = "22222222-2222-2222-2222-222222222222"


def build_app(plan_name, rows=None):
    calls = []

    async def principal(credentials):
        return {"user_id": USER, "organization_id": ORG}

    async def supabase(table, *, method="GET", params, payload=None):
        calls.append((table, method, params, payload))
        if table == "credit_wallets":
            return [{"plan_name": plan_name}] if plan_name else []
        if table == "studio_projects" and method == "POST":
            return [{"id": "p1", "status": "draft", **payload}]
        return rows if rows is not None else []

    app = FastAPI()
    app.include_router(create_router(principal, HTTPBearer(auto_error=False), supabase))
    return TestClient(app), calls


VALID = {
    "name": "Pine Street Barber",
    "description": "Classic cuts and beard trims for men in downtown Boynton Beach.",
    "goal": "bookings",
}


class StudioRouteTests(unittest.TestCase):
    def auth(self):
        return {"Authorization": "Bearer test-token"}

    def test_personal_plan_is_refused_before_any_write(self):
        client, calls = build_app("Personal")
        response = client.post("/v1/studio/projects", json=VALID, headers=self.auth())
        self.assertEqual(response.status_code, 403)
        self.assertFalse([c for c in calls if c[0] == "studio_projects"])

    def test_creator_can_create_a_draft_owned_by_the_org_and_user(self):
        client, calls = build_app("Creator")
        response = client.post("/v1/studio/projects", json=VALID, headers=self.auth())
        self.assertEqual(response.status_code, 201)
        write = [c for c in calls if c[0] == "studio_projects" and c[1] == "POST"][0][3]
        self.assertEqual(write["organization_id"], ORG)
        self.assertEqual(write["user_id"], USER)
        self.assertEqual(write["status"], "draft")

    def test_invalid_brief_is_rejected_with_a_readable_message(self):
        client, _ = build_app("Dev")
        response = client.post("/v1/studio/projects", json={**VALID, "goal": "fame"}, headers=self.auth())
        self.assertEqual(response.status_code, 422)
        self.assertIn("Choose what the website should do", response.json()["detail"])

    def test_list_is_scoped_to_the_callers_organization(self):
        client, calls = build_app("Dev", rows=[{"id": "p1", "name": "Pine"}])
        response = client.get("/v1/studio/projects", headers=self.auth())
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["projects"], [{"id": "p1", "name": "Pine"}])
        listed = [c for c in calls if c[0] == "studio_projects"][0][2]
        self.assertEqual(listed["organization_id"], f"eq.{ORG}")

    def test_missing_project_returns_404(self):
        client, _ = build_app("Creator", rows=[])
        response = client.get("/v1/studio/projects/does-not-exist", headers=self.auth())
        self.assertEqual(response.status_code, 404)


if __name__ == "__main__":
    unittest.main()
