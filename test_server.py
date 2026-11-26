#!/usr/bin/env python3
"""Offline tests: python3 -m unittest test_server -v"""
import json
import threading
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from unittest import mock

import server


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_address[1]

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)

    def request(self, method, path, payload=None):
        body = json.dumps(payload).encode() if payload is not None else None
        headers = {"Content-Type": "application/json"} if body else {}
        conn = HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request(method, path, body=body, headers=headers)
            response = conn.getresponse()
            return response.status, json.loads(response.read())
        finally:
            conn.close()

    def test_config(self):
        status, data = self.request("GET", "/api/config")
        self.assertEqual(status, 200)
        self.assertEqual(data, {"rewrite": False, "publish": False, "dropwatch": True})

    def test_scan_route(self):
        fake = {
            "domain": "example.com", "checkedAt": "2026-11-26T12:00:00",
            "dns": {"status": "resolved", "ip": [], "ns": []},
            "http": {"status": "active", "code": 200, "title": ""},
            "rdap": {"status": "registered", "expires": None, "flags": []},
            "archive": {"status": "empty", "pages": []},
            "score": {"root": 0, "paths": 0, "recency": 0, "consistency": 0, "total": 0},
        }
        with mock.patch.object(server.scan_service, "scan_domain", return_value=fake) as scan:
            status, data = self.request("POST", "/api/scan", {"domain": " Example.com "})
        self.assertEqual(status, 200)
        self.assertEqual(data, fake)
        scan.assert_called_once_with("Example.com")

    def test_bad_input_and_unknown_route(self):
        self.assertEqual(self.request("POST", "/api/scan", {"domain": ""})[0], 400)
        self.assertEqual(self.request("GET", "/api/unknown")[0], 404)


if __name__ == "__main__":
    unittest.main()
