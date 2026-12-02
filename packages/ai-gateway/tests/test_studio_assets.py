import base64
import unittest

from studio_assets import (decode_data_url, detect_image_type, fill_images, logo_prompt,
                           validate_upload)

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 40
JPEG = b"\xff\xd8\xff" + b"0" * 40
WEBP = b"RIFF" + b"\x00\x00\x00\x00" + b"WEBP" + b"0" * 40


class UploadTests(unittest.TestCase):
    def test_detects_real_types(self):
        self.assertEqual(detect_image_type(PNG), "image/png")
        self.assertEqual(detect_image_type(JPEG), "image/jpeg")
        self.assertEqual(detect_image_type(WEBP), "image/webp")
        self.assertIsNone(detect_image_type(b"<svg onload=alert(1)>"))

    def test_accepts_matching_upload(self):
        self.assertEqual(validate_upload("image/png", PNG), "image/png")

    def test_rejects_disguised_file(self):
        with self.assertRaises(ValueError):
            validate_upload("image/png", JPEG)

    def test_rejects_svg_and_other_types(self):
        with self.assertRaises(ValueError):
            validate_upload("image/svg+xml", b"<svg></svg>")

    def test_rejects_empty_and_oversize(self):
        with self.assertRaises(ValueError):
            validate_upload("image/png", b"")
        with self.assertRaises(ValueError):
            validate_upload("image/png", PNG + b"0" * 2_000_000)

    def test_decodes_data_url(self):
        url = "data:image/png;base64," + base64.b64encode(PNG).decode()
        content_type, data = decode_data_url(url)
        self.assertEqual((content_type, data), ("image/png", PNG))

    def test_rejects_non_base64_data_url(self):
        with self.assertRaises(ValueError):
            decode_data_url("https://example.com/x.png")

    def test_logo_prompt_uses_brand_color_and_forbids_text(self):
        prompt = logo_prompt("Pine Street Barber", "cuts hair", "clean", "#1F3A2E")
        self.assertIn("#1F3A2E", prompt)
        self.assertIn("no text", prompt)


class FillImagesTests(unittest.IsolatedAsyncioTestCase):
    def spec(self):
        return {"pages": [{"slug": "index", "sections": [
            {"type": "hero", "image_prompt": "barber chair in warm light", "image_alt": "Barber chair"},
            {"type": "text", "image_prompt": "no alt given"},
            {"type": "text"},
        ]}]}

    async def test_fills_slots_and_strips_prompts(self):
        async def generate(prompt):
            return "data:image/png;base64,AAAA"

        async def store(data_url, name):
            return f"https://cdn.example/{name}.png"

        out = await fill_images(self.spec(), generate, store)
        hero = out["pages"][0]["sections"][0]
        self.assertEqual(hero["image"], {"src": "https://cdn.example/index-1.png", "alt": "Barber chair"})
        for section in out["pages"][0]["sections"]:
            self.assertNotIn("image_prompt", section)
            self.assertNotIn("image_alt", section)

    async def test_failed_image_is_removed_not_left_broken(self):
        async def generate(prompt):
            raise RuntimeError("model down")

        async def store(data_url, name):
            return "x"

        out = await fill_images(self.spec(), generate, store)
        self.assertNotIn("image", out["pages"][0]["sections"][0])

    async def test_does_not_mutate_input(self):
        original = self.spec()

        async def generate(prompt):
            return "data:image/png;base64,AAAA"

        async def store(data_url, name):
            return "https://cdn.example/a.png"

        await fill_images(original, generate, store)
        self.assertIn("image_prompt", original["pages"][0]["sections"][0])


if __name__ == "__main__":
    unittest.main()
