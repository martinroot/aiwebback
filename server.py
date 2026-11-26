#!/usr/bin/env python3
"""Minimal local JSON API for aiwebback.space. Run: python3 server.py"""
from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import scan_service


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _json_body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            value = json.loads(raw or b"{}")
        except json.JSONDecodeError:
            return {}
        return value if isinstance(value, dict) else {}

    def _route(self) -> None:
        path = urlparse(self.path).path.rstrip("/")
        if path == "/api/config":
            return self._send(200, {"rewrite": False, "publish": False, "dropwatch": True})
        if path == "/api/scan":
            domain = str(self._json_body().get("domain", "")).strip()
            if not domain or len(domain) > 253:
                return self._send(400, {"error": "Invalid domain"})
            try:
                return self._send(200, scan_service.scan_domain(domain))
            except Exception as exc:
                return self._send(500, {"error": str(exc)})
        return self._send(404, {"error": "Not found"})

    def do_GET(self) -> None:
        self._route()

    def do_POST(self) -> None:
        self._route()

    def log_message(self, format: str, *args) -> None:
        pass


def main() -> None:
    host = os.environ.get("AWB_HOST", "127.0.0.1")
    port = int(os.environ.get("AWB_PORT", "8791"))
    server = ThreadingHTTPServer((host, port), Handler)
    print(f"aiwebback API listening on http://{host}:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
