#!/usr/bin/env python3
"""Offline tests: python3 -m unittest test_scan_service -v"""
import unittest
from typing import Any

import scan_service


class FakeRdap:
    def __init__(self, record: Any = "__default__"):
        self.record = {
            "status": ["client transfer prohibited"],
            "events": [{"eventAction": "expiration", "eventDate": "2027-08-13T04:00:00Z"}],
            "entities": [{"roles": ["registrar"], "vcardArray": ["vcard", [["fn", {}, "text", "Example Registrar"]]]}],
        } if record == "__default__" else record

    def rdap(self, domain):
        return self.record


class FakeArchive:
    def __init__(self, rows):
        self.rows = rows

    def cdx(self, *args, **kwargs):
        return {"rows": self.rows, "partial": False, "malformed": 0}


def row(ts, original):
    return {"timestamp": ts, "original": original, "statuscode": 200, "mimetype": "text/html"}


class ScanServiceTests(unittest.TestCase):
    def test_full_contract(self):
        pages = [
            row("20250101000000", "https://example.com/"),
            row("20230101000000", "https://example.com/docs/intro"),
            row("20180101000000", "https://example.com/docs/deep/page"),
        ]
        result = scan_service.scan_domain(
            "Example.com",
            dns=lambda d: {"status": "resolved", "ip": ["93.184.216.34"], "ns": []},
            http=lambda d: {"status": "active", "code": 200, "title": "Example Domain"},
            rdap_client=FakeRdap(),
            archive_client=FakeArchive(pages),
        )
        self.assertEqual(result["domain"], "example.com")
        self.assertEqual(result["dns"]["status"], "resolved")
        self.assertEqual(result["http"]["status"], "active")
        self.assertEqual(result["rdap"]["status"], "registered")
        self.assertEqual(result["rdap"]["expires"], "2027-08-13T04:00:00Z")
        self.assertEqual(result["archive"]["status"], "ok")
        self.assertEqual(len(result["archive"]["pages"]), 3)
        self.assertEqual(result["archive"]["pages"][0], {"ts": "20250101000000", "original": "https://example.com/"})
        self.assertEqual(result["score"], {
            "root": 25, "paths": 15, "recency": 20, "consistency": 4, "total": 64,
        })
        self.assertRegex(result["checkedAt"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d")

    def test_pending_rdap_maps_to_pending(self):
        result = scan_service.scan_domain(
            "pending.example",
            dns=lambda d: {"status": "nxdomain", "ip": [], "ns": []},
            http=lambda d: {"status": "unavailable", "code": None, "title": ""},
            rdap_client=FakeRdap({"status": ["pending delete", "redemption period"], "events": []}),
            archive_client=FakeArchive([]),
        )
        self.assertEqual(result["rdap"]["status"], "pending")
        self.assertEqual(result["archive"]["status"], "empty")
        self.assertEqual(result["score"]["total"], 0)

    def test_rdap_404_and_errors_are_safe(self):
        result = scan_service.scan_domain(
            "free.example",
            dns=lambda d: {"status": "nxdomain", "ip": [], "ns": []},
            http=lambda d: {"status": "missing", "code": 404, "title": ""},
            rdap_client=FakeRdap(None),
            archive_client=FakeArchive([]),
        )
        self.assertEqual(result["rdap"]["status"], "not_found")

    def test_archive_failure_does_not_break_scan(self):
        class BrokenArchive:
            def cdx(self, *args, **kwargs):
                raise scan_service.ArchiveUnavailable("429")

        result = scan_service.scan_domain(
            "broken.example",
            dns=lambda d: {"status": "resolved", "ip": [], "ns": []},
            http=lambda d: {"status": "blocked", "code": 403, "title": ""},
            rdap_client=FakeRdap(),
            archive_client=BrokenArchive(),
        )
        self.assertEqual(result["archive"], {"status": "unavailable", "pages": []})


if __name__ == "__main__":
    unittest.main()
