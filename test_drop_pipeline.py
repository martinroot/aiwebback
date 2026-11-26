#!/usr/bin/env python3
"""Offline tests: python3 -m unittest test_drop_pipeline -v"""
import unittest

import drop_pipeline


class FakeDrop:
    def rdap(self, domain):
        if domain == "pending.example":
            return {"status": ["pending delete"], "events": [{"eventAction": "last changed", "eventDate": "2026-11-25T00:00:00Z"}]}
        return {"status": ["client transfer prohibited"], "events": []}


class FakeArchive:
    def cdx(self, *args, **kwargs):
        return {"rows": [
            {"timestamp": "20150101000000", "original": "https://pending.example/", "statuscode": 200},
            {"timestamp": "20200101000000", "original": "https://pending.example/docs", "statuscode": 200},
        ], "partial": False, "malformed": 0}


class PipelineTests(unittest.TestCase):
    def test_priority_and_order(self):
        report = drop_pipeline.collect(
            ["active.example", "pending.example", "error.example"],
            drop_client=FakeDrop(), archive_client=FakeArchive(),
        )
        first = report["candidates"][0]
        self.assertEqual(first["domain"], "pending.example")
        self.assertEqual(first["stage"], "pending_delete")
        self.assertEqual(first["pages"], 2)
        self.assertEqual(first["oldest_year"], 2015)
        self.assertGreater(first["priority"], 50)
        self.assertEqual([item["domain"] for item in report["candidates"][1:]], ["active.example", "error.example"])

    def test_actionable_filter(self):
        report = drop_pipeline.collect(
            ["active.example", "pending.example"],
            drop_client=FakeDrop(), archive_client=FakeArchive(), actionable_only=True,
        )
        self.assertEqual([item["domain"] for item in report["candidates"]], ["pending.example"])


if __name__ == "__main__":
    unittest.main()
