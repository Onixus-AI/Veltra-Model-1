import unittest

from studio_crawl import assert_public_https, crawl_site

PUBLIC = lambda host: ["93.184.216.34"]


class PublicHttpsTests(unittest.TestCase):
    def test_accepts_public_https(self):
        assert_public_https("https://pinestreetbarber.com", PUBLIC)

    def test_rejects_plain_http_and_credentials(self):
        for url in ["http://pinestreetbarber.com", "https://user:pw@pinestreetbarber.com"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                assert_public_https(url, PUBLIC)

    def test_rejects_local_names(self):
        for url in ["https://localhost", "https://printer.local", "https://db.internal"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                assert_public_https(url, PUBLIC)

    def test_rejects_private_and_loopback_addresses(self):
        for address in ["10.0.0.5", "127.0.0.1", "169.254.169.254", "192.168.1.1"]:
            with self.subTest(address=address), self.assertRaises(ValueError):
                assert_public_https("https://example.com", lambda h, a=address: [a])

    def test_rejects_unresolvable_host(self):
        with self.assertRaises(ValueError):
            assert_public_https("https://example.com", lambda h: [])


class CrawlTests(unittest.IsolatedAsyncioTestCase):
    PAGE = """<html><head><title>Pine Street Barber | Boynton</title>
    <meta name="description" content="Fades and beards in Boynton Beach."></head>
    <body><script>var x = 1;</script><h1>Fresh cuts</h1><h2>Services</h2>
    <p>Call us at 561 555 0100 or email hello@pinestreetbarber.com today.</p>
    <img src="/img/shop.jpg"><img src="http://insecure.example/x.jpg"></body></html>"""

    async def test_extracts_facts_and_drops_scripts(self):
        async def fetch(url, addresses=None):
            return 200, self.PAGE

        facts = await crawl_site("https://pinestreetbarber.com", fetch, PUBLIC)
        self.assertEqual(facts["title"], "Pine Street Barber | Boynton")
        self.assertEqual(facts["description"], "Fades and beards in Boynton Beach.")
        self.assertIn("Fresh cuts", facts["headings"])
        self.assertNotIn("var x", " ".join(facts["paragraphs"]))
        self.assertEqual(facts["emails"], ["hello@pinestreetbarber.com"])
        self.assertEqual(facts["images"], ["https://pinestreetbarber.com/img/shop.jpg"])

    async def test_follows_a_safe_redirect(self):
        calls = []

        async def fetch(url, addresses=None):
            calls.append(url)
            if url.endswith("/old"):
                return 301, "https://pinestreetbarber.com/new"
            return 200, self.PAGE

        facts = await crawl_site("https://pinestreetbarber.com/old", fetch, PUBLIC)
        self.assertEqual(calls[-1], "https://pinestreetbarber.com/new")
        self.assertEqual(facts["source"], "https://pinestreetbarber.com/new")

    async def test_redirect_to_private_address_is_blocked(self):
        async def fetch(url, addresses=None):
            return 302, "https://intranet.local/admin"

        with self.assertRaises(ValueError):
            await crawl_site("https://pinestreetbarber.com", fetch, PUBLIC)

    async def test_redirect_loop_stops(self):
        async def fetch(url, addresses=None):
            return 301, url + "x"

        with self.assertRaises(ValueError):
            await crawl_site("https://pinestreetbarber.com", fetch, PUBLIC)

    async def test_non_200_is_refused(self):
        async def fetch(url, addresses=None):
            return 404, ""

        with self.assertRaises(ValueError):
            await crawl_site("https://pinestreetbarber.com", fetch, PUBLIC)


if __name__ == "__main__":
    unittest.main()


class PinnedAddressTests(unittest.IsolatedAsyncioTestCase):
    async def test_fetch_receives_the_validated_addresses(self):
        seen = []

        async def fetch(url, addresses=None):
            seen.append(addresses)
            return 200, "<title>Pinned</title>"

        await crawl_site("https://pinestreetbarber.com", fetch, lambda host: ["93.184.216.34"])
        self.assertEqual(seen, [["93.184.216.34"]])
