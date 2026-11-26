#!/usr/bin/env python3
"""Build the exact JSON report consumed by app.js POST /api/scan. Stdlib only."""
from __future__ import annotations

import datetime as dt
import re
import socket
import urllib.error
import urllib.request
from typing import Any, Callable
from urllib.parse import urlsplit

import dropwatch
import wayback

USER_AGENT = "AiWebBackBot/1.0 (domain scan; +https://aiwebback.space)"


class ArchiveUnavailable(RuntimeError):
    pass


def dns_probe(domain: str) -> dict[str, Any]:
    try:
        infos = socket.getaddrinfo(domain, None)
        ips = sorted({str(info[4][0]) for info in infos})
        return {"status": "resolved" if ips else "no_records", "ip": ips, "ns": []}
    except socket.gaierror as exc:
        if exc.errno == socket.EAI_NONAME:
            return {"status": "nxdomain", "ip": [], "ns": []}
        return {"status": "unavailable", "ip": [], "ns": []}


def http_probe(domain: str, opener: Any = None) -> dict[str, Any]:
    opener = opener or urllib.request.build_opener()
    url = "https://" + domain + "/"
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with opener.open(request, timeout=8) as response:
            body = response.read(120_000).decode("utf-8", "replace")
            code = int(response.status)
            final_url = response.geturl()
    except urllib.error.HTTPError as exc:
        code, body, final_url = int(exc.code), "", url
    except (urllib.error.URLError, TimeoutError, OSError):
        return {"status": "unavailable", "code": None, "title": ""}
    title_match = re.search(r"<title[^>]*>(.*?)</title>", body, re.IGNORECASE | re.DOTALL)
    title = re.sub(r"\s+", " ", title_match.group(1)).strip()[:180] if title_match else ""
    lowered = body.lower()
    if code in (301, 302, 303, 307, 308) or not final_url.rstrip("/").endswith(domain):
        status = "redirect"
    elif any(marker in lowered for marker in ("sedoparking", "domain is for sale", "buythisdomain", "godaddy domain search")):
        status = "parked"
    elif code == 404:
        status = "missing"
    elif code >= 500:
        status = "error"
    elif code == 200:
        status = "active"
    else:
        status = "blocked"
    return {"status": status, "code": code, "title": title}


def rdap_probe(domain: str, client: Any = None) -> dict[str, Any]:
    client = client or dropwatch.Client(interval=0)
    try:
        record = client.rdap(domain)
    except dropwatch.DropwatchError:
        return {"status": "unavailable", "expires": None, "flags": []}
    if record is None:
        return {"status": "not_found", "expires": None, "flags": []}
    info = dropwatch.classify(record)
    status = "pending" if info["stage"] in {
        "pending_delete", "redemption_period", "pending_restore", "auto_renew_grace", "expired_unknown",
    } else "registered"
    return {"status": status, "expires": info.get("expiration"), "flags": list(info.get("status") or [])}


def archive_probe(domain: str, client: Any = None) -> dict[str, Any]:
    client = client or wayback.WaybackClient()
    try:
        result = client.cdx(
            domain + "/*",
            limit=40,
            fields=("timestamp", "original", "statuscode", "mimetype"),
            filters=("statuscode:200", "mimetype:text/html"),
            collapse="urlkey",
        )
    except wayback.WaybackError as exc:
        raise ArchiveUnavailable(str(exc)) from exc
    pages = [{"ts": row["timestamp"], "original": row["original"]} for row in result["rows"]]
    return {"status": "ok" if pages else "empty", "pages": pages}


def score_archive(pages: list[dict[str, str]]) -> dict[str, int]:
    paths = {urlsplit(item["original"]).path or "/" for item in pages}
    root_score = 25 if "/" in paths else 0
    paths_score = min(45, len(paths) * 5)
    years = [int(item["ts"][:4]) for item in pages if item["ts"][:4].isdigit()]
    newest = max(years) if years else 0
    recency = 20 if newest >= 2024 else 15 if newest >= 2020 else 10 if newest >= 2015 else 5 if newest else 0
    consistency = min(10, sum(1 for path in paths if path.count("/") >= 2) * 2)
    return {
        "root": root_score,
        "paths": paths_score,
        "recency": recency,
        "consistency": consistency,
        "total": root_score + paths_score + recency + consistency,
    }


def scan_domain(
    domain: str,
    *,
    dns: Callable[[str], dict[str, Any]] = dns_probe,
    http: Callable[[str], dict[str, Any]] = http_probe,
    rdap_client: Any = None,
    archive_client: Any = None,
) -> dict[str, Any]:
    normalized = domain.strip().lower().rstrip(".")
    try:
        archive = archive_probe(normalized, archive_client)
    except ArchiveUnavailable:
        archive = {"status": "unavailable", "pages": []}
    return {
        "domain": normalized,
        "checkedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "dns": dns(normalized),
        "http": http(normalized),
        "rdap": rdap_probe(normalized, rdap_client),
        "archive": archive,
        "score": score_archive(archive["pages"]),
    }
