import unittest

from studio_core import studio_entitled, studio_plan, validate_brief


class StudioPlanTests(unittest.TestCase):
    def test_creator_and_dev_are_entitled_in_any_case(self):
        for name in ["Creator", "creator", " DEV ", "dev"]:
            with self.subTest(name=name):
                self.assertTrue(studio_entitled(name))

    def test_other_and_legacy_plans_fail_closed(self):
        for name in [None, "", "Personal", "Business", "Veltra $59/month", "Creators"]:
            with self.subTest(name=name):
                self.assertFalse(studio_entitled(name))
                self.assertIsNone(studio_plan(name))


class BriefValidationTests(unittest.TestCase):
    def good(self, **overrides):
        brief = {
            "name": "  Pine   Street Barber ",
            "description": "Classic cuts and beard trims for men in downtown Boynton Beach.",
            "goal": "bookings",
        }
        brief.update(overrides)
        return brief

    def test_accepts_and_normalizes_whitespace(self):
        result = validate_brief(self.good())
        self.assertEqual(result["name"], "Pine Street Barber")
        self.assertEqual(result["goal"], "bookings")
        self.assertNotIn("audience", result)

    def test_keeps_optional_audience(self):
        self.assertEqual(validate_brief(self.good(audience="Men 25 to 55"))["audience"], "Men 25 to 55")

    def test_rejects_unknown_goal(self):
        with self.assertRaisesRegex(ValueError, "Choose what the website should do"):
            validate_brief(self.good(goal="fame"))

    def test_rejects_short_description(self):
        with self.assertRaisesRegex(ValueError, "What the business does"):
            validate_brief(self.good(description="Barber shop"))

    def test_rejects_non_object(self):
        with self.assertRaises(ValueError):
            validate_brief(["name"])


if __name__ == "__main__":
    unittest.main()
