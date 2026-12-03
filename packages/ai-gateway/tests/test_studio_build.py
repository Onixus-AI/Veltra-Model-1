import json
import unittest

from fastapi import FastAPI
from fastapi.security import HTTPBearer
from fastapi.testclient import TestClient

from studio import create_router
from studio_build import MAX_ATTEMPTS, BuildFailed, build_messages, build_site, parse_spec, validate_intake
from tests.test_studio_spec import good_spec

ORG = "11111111-1111-1111-1111-111111111111"
USER = "22222222-2222-2222-2222-222222222222"


def intake(**overrides):
    data = {
        "business_name": "Pine Street Barber",
        "what_it_does": "Classic cuts and beard trims for men in downtown Boynton Beach, booked online.",
        "goal": "bookings",
        "look": "clean",
        "tone": "direct",
        "services": [{"name": "Fade", "description": "Clean fade with a precise neckline, every week."}],
        "location": "Downtown Boynton Beach, FL",
        "legal_name": "Pine Street Barber LLC",
        "cta_label": "Book a chair",
        "phone": "561-555-0101",
    }
    data.update(overrides)
    return data


GOOD_JSON = json.dumps(good_spec())
BAD_JSON = json.dumps({**good_spec(), "pages": good_spec()["pages"][:2]})


class IntakeTests(unittest.TestCase):
    def test_accepts_a_complete_intake(self):
        result = validate_intake(intake(hours="Mon to Sat 9 to 7", colors={"primary": "#1d4ed8", "accent": "#f59e0b"}))
        self.assertEqual(result["business_name"], "Pine Street Barber")
        self.assertEqual(result["colors"]["accent"], "#f59e0b")

    def test_rejects_missing_services_and_unknown_look(self):
        with self.assertRaisesRegex(ValueError, "between 1 and 8 services"):
            validate_intake(intake(services=[]))
        with self.assertRaisesRegex(ValueError, "Choose a look"):
            validate_intake(intake(look="neon"))

    def test_needs_a_way_to_reach_the_business(self):
        data = intake()
        del data["phone"]
        with self.assertRaisesRegex(ValueError, "phone number or an email"):
            validate_intake(data)

    def test_current_site_and_booking_links_must_be_https(self):
        with self.assertRaisesRegex(ValueError, "must start with https"):
            validate_intake(intake(existing_site_url="http://pinestreetbarber.com"))
        with self.assertRaisesRegex(ValueError, "must start with https"):
            validate_intake(intake(booking_url="pinestreetbarber.com/book"))

    def test_brand_colors_must_be_hex(self):
        with self.assertRaisesRegex(ValueError, "six-digit hex"):
            validate_intake(intake(colors={"primary": "blue", "accent": "#f59e0b"}))


class PromptAndParseTests(unittest.TestCase):
    def test_prompt_carries_the_intake_and_the_look(self):
        messages = build_messages(validate_intake(intake()))
        self.assertIn("Pine Street Barber", messages[1]["content"])
        self.assertIn("white background", messages[0]["content"])

    def test_parse_accepts_fenced_json_and_rejects_prose(self):
        self.assertEqual(parse_spec("```json\n" + GOOD_JSON + "\n```")["business"]["name"], "Pine Street Barber")
        with self.assertRaisesRegex(ValueError, "valid JSON"):
            parse_spec("Here is your site!")


class BuildLoopTests(unittest.IsolatedAsyncioTestCase):
    async def test_complete_on_first_attempt(self):
        calls = []

        async def complete(messages):
            calls.append(messages)
            return GOOD_JSON

        spec, files, attempts = await build_site(validate_intake(intake()), complete)
        self.assertEqual(attempts, 1)
        self.assertIn("index.html", files)
        self.assertEqual(len(calls), 1)

    async def test_repairs_using_the_listed_problems(self):
        replies = [BAD_JSON, GOOD_JSON]
        seen = []

        async def complete(messages):
            seen.append(messages)
            return replies.pop(0)

        _, _, attempts = await build_site(validate_intake(intake()), complete)
        self.assertEqual(attempts, 2)
        self.assertIn("The terms page is missing.", seen[1][-1]["content"])

    async def test_stops_after_max_attempts_with_the_problems(self):
        calls = []

        async def complete(messages):
            calls.append(1)
            return BAD_JSON

        with self.assertRaises(BuildFailed) as failed:
            await build_site(validate_intake(intake()), complete)
        self.assertEqual(len(calls), MAX_ATTEMPTS)
        self.assertIn("The terms page is missing.", failed.exception.problems)


class FakeDatabase:
    def __init__(self, row):
        self.row = row
        self.patches = []

    async def __call__(self, table, *, method="GET", params, payload=None):
        if method == "PATCH":
            self.patches.append(payload)
            self.row = {**self.row, **payload}
            return [self.row]
        return [self.row]


def build_client(row, complete_chat):
    database = FakeDatabase(row)

    async def principal(credentials):
        return {"user_id": USER, "organization_id": ORG}

    async def wallet_aware(table, *, method="GET", params, payload=None):
        if table == "credit_wallets":
            return [{"plan_name": "Creator"}]
        return await database(table, method=method, params=params, payload=payload)

    app = FastAPI()
    app.include_router(create_router(principal, HTTPBearer(auto_error=False), wallet_aware, complete_chat))
    return TestClient(app), database


class BuildEndpointTests(unittest.TestCase):
    headers = {"Authorization": "Bearer test-token"}

    def project(self, **overrides):
        return {"id": "p1", "organization_id": ORG, "user_id": USER, "status": "draft",
                "brief": validate_intake(intake()), **overrides}

    def test_successful_build_saves_the_spec_and_marks_ready(self):
        async def complete_chat(credentials, messages):
            return GOOD_JSON

        client, database = build_client(self.project(), complete_chat)
        response = client.post("/v1/studio/projects/p1/build", headers=self.headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ready")
        self.assertEqual(database.patches[-1]["status"], "ready")
        self.assertEqual(database.patches[-1]["spec"]["business"]["name"], "Pine Street Barber")

    def test_out_of_credits_returns_402_and_returns_the_project_to_draft(self):
        from fastapi import HTTPException

        async def complete_chat(credentials, messages):
            raise HTTPException(402, "Insufficient credits")

        client, database = build_client(self.project(), complete_chat)
        response = client.post("/v1/studio/projects/p1/build", headers=self.headers)
        self.assertEqual(response.status_code, 402)
        self.assertEqual(database.patches[-1]["status"], "draft")

    def test_second_build_while_building_is_refused(self):
        async def complete_chat(credentials, messages):
            raise AssertionError("must not call the model")

        client, database = build_client(self.project(status="building"), complete_chat)
        response = client.post("/v1/studio/projects/p1/build", headers=self.headers)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(database.patches, [])


if __name__ == "__main__":
    unittest.main()
