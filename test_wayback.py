#!/usr/bin/env python3
"""Offline tests for the Wayback parser: python3 -m unittest test_wayback -v"""
import io
import json
import time
import unittest
from unittest import mock

import wayback


class FakeResponse(io.BytesIO):
    def __init__(self, payload, code=200, headers=None):
        super().__init__(payload.encode("utf-8"))
        self.code = code
        self.headers = headers or {}

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return None


class FakeOpener:
    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = []

    def open(self, request, timeout=None):
        self.calls.append((request.full_url, request.headers.get("User-agent"), timeout))
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply


def cdx_payload(rows, header=None, resume=None):
    header = header or ["timestamp", "original", "statuscode", "mimetype", "digest", "length"]
    payload = [header] + [list(row) for row in rows]
    if resume:
        payload += [[], [resume]]
    return json.dumps(payload)


class ParserTests(unittest.TestCase):
    def test_header_driven_fields(self):
        text = cdx_payload(
            [["20240101000000", "https://example.com/", "200", "text/html", "DIG", "123"]],
            header=["timestamp", "original", "statuscode", "mimetype", "digest", "length"],
        )
        rows, resume, bad = wayback.parse_cdx(text)
        self.assertEqual(resume, None)
        self.assertEqual(bad, 0)
        self.assertEqual(rows[0]["statuscode"], 200)
        self.assertEqual(rows[0]["length"], 123)
        self.assertEqual(rows[0]["snapshot_url"], "https://web.archive.org/web/20240101000000/https://example.com/")

    def test_custom_field_order(self):
        text = cdx_payload(
            [["20240101000000", "https://example.com/", "200"]],
            header=["timestamp", "original", "statuscode"],
        )
        rows, _, _ = wayback.parse_cdx(text)
        self.assertEqual(rows[0]["statuscode"], 200)
        self.assertNotIn("digest", rows[0])

    def test_resume_key_and_malformed_rows(self):
        text = cdx_payload(
            [
                ["20240101000000", "https://example.com/", "200", "text/html", "DIG", "123"],
                ["bad", "https://example.com/", "200", "text/html", "DIG", "123"],
                ["20240102000000", "https://example.com/", "-", "warc/revisit", "DIG", "1"],
            ],
            resume="org%2Cexample%29%2F+20240102000000%21",
        )
        rows, resume, bad = wayback.parse_cdx(text)
        self.assertEqual(len(rows), 2)
        self.assertEqual(bad, 1)
        self.assertIsNone(rows[1]["statuscode"])
        self.assertIsNotNone(resume)
        self.assertTrue(resume.startswith("org%2Cexample"))

    def test_empty_cdx_and_bad_json(self):
        self.assertEqual(wayback.parse_cdx("[]"), ([], None, 0))
        with self.assertRaises(wayback.WaybackError):
            wayback.parse_cdx("not json")

    def test_availability(self):
        text = json.dumps({"archived_snapshots": {"closest": {
            "available": True, "url": "http://web.archive.org/web/20240101/https://example.com/",
            "timestamp": "20240101000000", "status": "200",
        }}})
        self.assertEqual(wayback.parse_availability(text)["timestamp"], "20240101000000")
        self.assertIsNone(wayback.parse_availability('{"archived_snapshots":{}}'))
        self.assertIsNone(wayback.parse_availability('{}'))

    def test_normalize_domain(self):
        self.assertEqual(wayback.normalize_domain(" https://www.Example.com/path "), "www.example.com")
        with self.assertRaises(wayback.WaybackError):
            wayback.normalize_domain("localhost")


class ClientTests(unittest.TestCase):
    def client(self, replies, **kwargs):
        opener = FakeOpener(replies)
        client = wayback.WaybackClient(
            opener=opener, cdx_interval=0, availability_interval=0,
            rate_limit_delay=0,
        )
        for key, value in kwargs.items():
            setattr(client, key, value)
        return client, opener

    def test_ua_and_query_params(self):
        client, opener = self.client([FakeResponse(cdx_payload([]))])
        client.cdx("example.com", limit=7, filters=("statuscode:200",), collapse=None)
        url, ua, timeout = opener.calls[0]
        self.assertIn("AiWebBackBot/1.0", ua)
        self.assertIn("cdx/search/cdx", url)
        self.assertIn("limit=7", url)
        self.assertIn("showResumeKey=true", url)
        self.assertGreaterEqual(timeout, 40)

    def test_429_honors_retry_after_and_breaker(self):
        reply = lambda: wayback.urllib.error.HTTPError(
            "url", 429, "too many", {"Retry-After": "0"}, io.BytesIO(b"throttled")
        )
        client, opener = self.client([reply(), reply(), reply()], breaker_threshold=2)
        with mock.patch("time.sleep") as sleep:
            with self.assertRaises(wayback.RateLimited):
                client.availability("example.com")
        self.assertEqual(client.stats["429"], 2)
        sleep.assert_called_once_with(0)
        with self.assertRaises(wayback.RateLimited):
            client.availability("example.com")
        self.assertEqual(len(opener.calls), 2, "breaker must stop further requests")

    def test_server_error_retries(self):
        err = lambda: wayback.urllib.error.HTTPError("url", 503, "down", {}, io.BytesIO(b"oops"))
        good = FakeResponse('{"archived_snapshots":{}}')
        client, opener = self.client([err(), good])
        with mock.patch("time.sleep"):
            self.assertIsNone(client.availability("example.com"))
        self.assertEqual(len(opener.calls), 2)

    def test_client_error_is_not_retried(self):
        err = wayback.urllib.error.HTTPError("url", 400, "bad", {}, io.BytesIO(b"bad url"))
        client, opener = self.client([err])
        with self.assertRaises(wayback.WaybackError):
            client.availability("bad")
        self.assertEqual(len(opener.calls), 1)

    def test_cache_avoids_second_request(self):
        client, opener = self.client(
            [FakeResponse('{"archived_snapshots":{}}')], cache_ttl=60
        )
        client.availability("example.com")
        client.availability("example.com")
        self.assertEqual(len(opener.calls), 1)
        self.assertEqual(client.stats["cache_hits"], 1)


    def test_raw_cdx_exports(self):
        payload = cdx_payload([
            ["20240101000000", "https://example.com/", "200", "text/html", "A", "100"],
        ])
        client, _ = self.client([FakeResponse(payload)])
        result = client.cdx("example.com", limit=1)
        self.assertIn("20240101000000,https://example.com/", wayback.to_csv(result))
        self.assertIn("# Wayback report: example.com", wayback.to_markdown(result))


class ScanTests(unittest.TestCase):
    def test_scan_builds_timeline_and_uses_latest_for_availability(self):
        payload = cdx_payload([
            ["20240101000000", "https://example.com/", "200", "text/html", "A", "100"],
            ["20250101000000", "https://example.com/blog", "200", "text/html", "B", "200"],
        ])
        replies = [
            FakeResponse(payload),
            FakeResponse(json.dumps({"archived_snapshots": {"closest": {
                "available": True, "timestamp": "20250101000000", "url": "u", "status": "200",
            }}})),
        ]
        opener = FakeOpener(replies)
        client = wayback.WaybackClient(
            opener=opener, cdx_interval=0, availability_interval=0, cache_ttl=0
        )
        with mock.patch.object(opener, "open", wraps=opener.open) as spy:
            report = wayback.scan(client, "example.com")
        self.assertEqual(report["counts"], {"pages": 2, "years": 2, "malformed_rows": 0})
        self.assertEqual(report["timeline"], {"2024": 1, "2025": 1})
        self.assertEqual(report["pages"][0]["original"], "https://example.com/blog")
        self.assertIn("timestamp=20250101000000", spy.call_args_list[1].args[0].full_url)
        self.assertIn("| Timestamp | Page | Status | Snapshot |", wayback.to_markdown(report))
        self.assertIn("20250101000000,https://example.com/blog", wayback.to_csv(report))


if __name__ == "__main__":
    unittest.main()
