#!/usr/bin/env python3
"""Offline tests: python3 -m unittest test_dropwatch -v"""
import io
import json
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

import dropwatch


def fake_record(status, last_changed=None, expiration="2026-01-01T00:00:00Z"):
    events = [
        {"eventAction": "registration", "eventDate": "2010-01-01T00:00:00Z"},
        {"eventAction": "expiration", "eventDate": expiration},
    ]
    if last_changed:
        events.append({"eventAction": "last changed", "eventDate": last_changed})
    return {
        "ldhName": "example.com",
        "status": status,
        "events": events,
        "entities": [{"roles": ["registrar"], "vcardArray": ["vcard", [["fn", {}, "text", "Example Registrar"]]]}],
    }


class BootstrapTests(unittest.TestCase):
    def test_longest_suffix_match(self):
        bootstrap = dropwatch.Bootstrap(
            services=[(["com"], ["https://rdap.verisign.com/com/v1/"]), (["co.uk"], ["https://rdap.nominet.uk/uk/"])]
        )
        self.assertEqual(bootstrap.base_url("example.com"), "https://rdap.verisign.com/com/v1/")
        self.assertEqual(bootstrap.base_url("x.co.uk"), "https://rdap.nominet.uk/uk/")
        self.assertIsNone(bootstrap.base_url("example.zz"))

    def test_missing_tld(self):
        bootstrap = dropwatch.Bootstrap(services=[(["com"], ["https://rdap.example/"])])
        self.assertIsNone(bootstrap.base_url("site.net"))


class ClassificationTests(unittest.TestCase):
    def test_pending_delete_five_days(self):
        changed = (datetime.now(timezone.utc) - timedelta(days=10)).date().isoformat()
        result = dropwatch.classify(fake_record(["pending delete"], changed + "T12:00:00Z"))
        self.assertEqual(result["stage"], "pending_delete")
        self.assertEqual(result["confidence"], "medium")
        self.assertEqual(result["drop_earliest"], (datetime.now(timezone.utc).date() - timedelta(days=5)).isoformat())

    def test_redemption_35_days(self):
        changed = (datetime.now(timezone.utc) - timedelta(days=2)).date().isoformat()
        result = dropwatch.classify(fake_record(["redemption period", "pending delete"], changed + "T12:00:00Z"))
        self.assertEqual(result["stage"], "redemption_period")
        self.assertEqual(result["drop_earliest"], (datetime.now(timezone.utc).date() + timedelta(days=33)).isoformat())

    def test_grace_and_active(self):
        grace = dropwatch.classify(fake_record(["auto renew period"], expiration="2026-11-01T00:00:00Z"))
        self.assertEqual(grace["stage"], "auto_renew_grace")
        active = dropwatch.classify(fake_record(["client transfer prohibited"], expiration="2030-01-01T00:00:00Z"))
        self.assertEqual(active["stage"], "active_or_grace")
        self.assertIn("no drop", active["note"])

    def test_no_record(self):
        result = dropwatch.classify(None)
        self.assertEqual(result["stage"], "no_registration_record")
        self.assertIn("coverage", result["note"])

    def test_registrar_parsing(self):
        record = fake_record(["ok"])
        self.assertEqual(dropwatch.rdap_registrar(record), "Example Registrar")


class ClientTests(unittest.TestCase):
    def test_bootstrap_and_rdap_flow(self):
        bootstrap = json.dumps({
            "publication": "2026-11-20T00:00:00Z",
            "services": [[["com"], ["https://rdap.verisign.com/com/v1/"]]],
        })
        record = json.dumps(fake_record(["pending delete"], "2026-11-20T00:00:00Z"))

        class Response(io.BytesIO):
            def __init__(self, payload, code=200):
                super().__init__(payload.encode())
                self.status = code

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return None

        class Opener:
            def __init__(self):
                self.urls = []

            def open(self, request, timeout=None):
                self.urls.append(request.full_url)
                return Response(record if "/domain/" in request.full_url else bootstrap)

        opener = Opener()
        client = dropwatch.Client(opener=opener, interval=0)
        report = dropwatch.watch(client, ["example.com"])
        self.assertEqual(report["results"][0]["stage"], "pending_delete")
        self.assertEqual(len(opener.urls), 2)
        self.assertIn("rdap.verisign.com/com/v1/domain/example.com", opener.urls[1])

    def test_rdap_404_is_no_record(self):
        bootstrap = json.dumps({"services": [[["com"], ["https://rdap.example/"]]]})

        class Response(io.BytesIO):
            def __init__(self, payload, code):
                super().__init__(payload.encode())
                self.status = code

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return None

        class Opener:
            def open(self, request, timeout=None):
                if request.full_url == dropwatch.IANA_BOOTSTRAP:
                    return Response(bootstrap, 200)
                return Response("{}", 404)

        client = dropwatch.Client(opener=Opener(), interval=0)
        with mock.patch.object(client, "_get", wraps=client._get) as spy:
            result = dropwatch.watch(client, ["free.example.com"])
        self.assertEqual(result["results"][0]["stage"], "no_registration_record")
        self.assertEqual(spy.call_count, 2)


if __name__ == "__main__":
    unittest.main()
