#!/usr/bin/env python3
"""Wayback Machine API client and capture parser for AiWebBack.space.

Stdlib only. Endpoints used:
  * Availability JSON API: https://archive.org/wayback/available?url=...
  * CDX Server API:         https://web.archive.org/cdx/search/cdx?...

Rate-limit policy implemented here (see WAYBACK_LIMITS.md):
  * descriptive User-Agent on every request;
  * conservative serial pacing (CDX: one request per 2.5 s by default);
  * Retry-After honored, bounded exponential backoff for 5xx/network errors;
  * in-memory response cache and a circuit breaker after repeated 429s;
  * no IP rotation and no parallel bursts.

Usage:
  python3 wayback.py scan example.com --limit 40 --format json
  python3 wayback.py cdx example.com --limit 5 --format csv
  python3 wayback.py availability example.com
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import logging
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from email.utils import parsedate_to_datetime
from typing import Any

CDX_URL = "https://web.archive.org/cdx/search/cdx"
AVAILABILITY_URL = "https://archive.org/wayback/available"
DEFAULT_FIELDS = ("timestamp", "original", "statuscode", "mimetype", "digest", "length")
USER_AGENT = "AiWebBackBot/1.0 (Web Restoration Studio; +https://aiwebback.space)"
LOG = logging.getLogger("wayback")


class WaybackError(RuntimeError):
    pass


class RateLimited(WaybackError):
    """429 threshold reached; backing off. Retry later, do not change IP."""


@dataclass
class RateLimiter:
    min_interval: float = 2.5
    _last: float = 0.0
    _lock: threading.Lock = field(default_factory=threading.Lock)

    def wait(self) -> None:
        with self._lock:
            now = time.monotonic()
            delay = self._last + self.min_interval - now
            if delay > 0:
                time.sleep(delay)
            self._last = time.monotonic()


def retry_after_seconds(value: str | None) -> float | None:
    if not value:
        return None
    try:
        return max(0.0, float(value))
    except ValueError:
        try:
            when = parsedate_to_datetime(value)
            return max(0.0, when.timestamp() - time.time())
        except (TypeError, ValueError):
            return None


def normalize_domain(value: str) -> str:
    value = value.strip()
    if not value:
        raise WaybackError("empty domain")
    if "://" not in value:
        value = "https://" + value
    parts = urllib.parse.urlsplit(value)
    host = parts.hostname or parts.netloc
    if not host or "." not in host:
        raise WaybackError(f"invalid domain: {value!r}")
    return host.lower()


def parse_cdx(text: str) -> tuple[list[dict[str, Any]], str | None, int]:
    """Parse CDX JSON into dict rows; return (rows, resume_key, malformed_count).

    The header row defines the field order; a trailing single-item row with
    showResumeKey=true is the resumption key, not a capture.
    """
    try:
        raw = json.loads(text)
    except json.JSONDecodeError as exc:
        raise WaybackError(f"CDX returned invalid JSON: {exc}") from exc
    if raw == []:
        return [], None, 0
    if not isinstance(raw, list) or not isinstance(raw[0], list):
        raise WaybackError("unexpected CDX JSON shape: first row is not a list")
    header = [str(name) for name in raw[0]]
    rows: list[dict[str, Any]] = []
    resume: str | None = None
    malformed = 0
    for item in raw[1:]:
        if not isinstance(item, list):
            malformed += 1
            continue
        if not item:
            continue
        if len(item) == 1:
            resume = str(item[0])
            continue
        if len(item) != len(header):
            malformed += 1
            continue
        row = dict(zip(header, item))
        ts = str(row.get("timestamp", ""))
        if not re.fullmatch(r"\d{14}", ts):
            malformed += 1
            continue
        row["timestamp"] = ts
        for key in ("statuscode", "length"):
            if key in row:
                raw_value = str(row[key])
                row[key] = int(raw_value) if raw_value.isdigit() else None
        original = str(row.get("original", ""))
        row["snapshot_url"] = f"https://web.archive.org/web/{ts}/{original}" if original else ""
        rows.append(row)
    return rows, resume, malformed


def parse_availability(text: str) -> dict[str, Any] | None:
    """Return the closest snapshot dict, or None when nothing is archived."""
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as exc:
        raise WaybackError(f"Availability API returned invalid JSON: {exc}") from exc
    if not isinstance(payload, dict):
        raise WaybackError("unexpected Availability API JSON shape")
    snapshots = payload.get("archived_snapshots") or {}
    closest = snapshots.get("closest") if isinstance(snapshots, dict) else None
    if not isinstance(closest, dict) or not closest.get("available"):
        return None
    return {
        "timestamp": str(closest.get("timestamp", "")),
        "url": str(closest.get("url", "")),
        "status": str(closest.get("status", "")),
    }


class WaybackClient:
    def __init__(
        self,
        user_agent: str = USER_AGENT,
        cdx_interval: float = 2.5,
        availability_interval: float = 5.0,
        timeout: float = 45.0,
        retries: int = 2,
        rate_limit_delay: float = 60.0,
        max_wait: float = 120.0,
        breaker_threshold: int = 3,
        cache_ttl: float = 600.0,
        opener: Any = None,
    ) -> None:
        self.user_agent = user_agent
        self.timeout = timeout
        self.retries = retries
        self.rate_limit_delay = rate_limit_delay
        self.max_wait = max_wait
        self.breaker_threshold = breaker_threshold
        self.cache_ttl = cache_ttl
        self._opener = opener or urllib.request.build_opener()
        self._limits = {
            "cdx": RateLimiter(cdx_interval),
            "availability": RateLimiter(availability_interval),
        }
        self._cache: dict[str, tuple[float, str]] = {}
        self._consecutive_429 = 0
        self._cooldown_until = 0.0
        self.stats: dict[str, int] = {"requests": 0, "cache_hits": 0, "retries": 0, "429": 0}

    def _get(self, url: str, params: dict[str, Any], kind: str) -> str:
        query = urllib.parse.urlencode([(k, v) for k, v in params.items() if v is not None], doseq=True)
        target = url + "?" + query
        cached = self._cache.get(target)
        if cached and cached[0] > time.monotonic():
            self.stats["cache_hits"] += 1
            return cached[1]
        if time.monotonic() < self._cooldown_until:
            raise RateLimited("circuit breaker open after repeated 429 responses; retry later")
        self._limits[kind].wait()
        last_error: Exception | None = None
        for attempt in range(self.retries + 1):
            request = urllib.request.Request(
                target,
                headers={"User-Agent": self.user_agent, "Accept": "application/json"},
            )
            try:
                with self._opener.open(request, timeout=self.timeout) as response:
                    body = response.read().decode("utf-8", "replace")
                self._consecutive_429 = 0
                self._cache[target] = (time.monotonic() + self.cache_ttl, body)
                return body
            except urllib.error.HTTPError as exc:
                body = exc.read().decode("utf-8", "replace")[:300]
                if exc.code == 429:
                    self.stats["429"] += 1
                    self._consecutive_429 += 1
                    retry_after = retry_after_seconds(exc.headers.get("Retry-After"))
                    delay = min(self.max_wait, retry_after if retry_after is not None else self.rate_limit_delay)
                    if self._consecutive_429 >= self.breaker_threshold:
                        self._cooldown_until = time.monotonic() + max(delay, 1.0)
                        raise RateLimited(f"429 after {self._consecutive_429} attempts; cooling down {max(delay, 1.0):.0f}s") from exc
                    LOG.warning("429 from %s (attempt %s), waiting %.0fs: %s", url, attempt + 1, delay, body[:100])
                    time.sleep(delay)
                    last_error = WaybackError(f"HTTP 429: {body[:120]}")
                elif exc.code >= 500:
                    delay = min(self.max_wait, 2 ** attempt)
                    LOG.warning("HTTP %s from %s, retry in %ss", exc.code, url, delay)
                    time.sleep(delay)
                    last_error = WaybackError(f"HTTP {exc.code}: {body[:120]}")
                else:
                    raise WaybackError(f"HTTP {exc.code} from {url}: {body[:120]}") from exc
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                delay = min(self.max_wait, 2 ** attempt)
                LOG.warning("network error %s, retry in %ss", exc, delay)
                time.sleep(delay)
                last_error = exc
            self.stats["retries"] += 1
        raise WaybackError(f"request to {url} failed: {last_error}")

    def availability(self, url: str, timestamp: str | None = None) -> dict[str, Any] | None:
        params: dict[str, Any] = {"url": url}
        if timestamp:
            params["timestamp"] = timestamp
        return parse_availability(self._get(AVAILABILITY_URL, params, "availability"))

    def cdx(
        self,
        url: str,
        limit: int = 40,
        fields: tuple[str, ...] = DEFAULT_FIELDS,
        filters: tuple[str, ...] = ("statuscode:200", "mimetype:text/html"),
        collapse: str | None = "urlkey",
        from_date: str | None = None,
        to_date: str | None = None,
        match_type: str | None = None,
        max_pages: int = 1,
    ) -> dict[str, Any]:
        """Query CDX; follow resumeKey for up to max_pages pages (serial)."""
        params: dict[str, Any] = {
            "url": url,
            "output": "json",
            "fl": ",".join(fields),
            "limit": limit,
            "showResumeKey": "true",
        }
        if filters:
            params["filter"] = list(filters)
        if collapse:
            params["collapse"] = collapse
        if from_date:
            params["from"] = from_date
        if to_date:
            params["to"] = to_date
        if match_type:
            params["matchType"] = match_type
        rows: list[dict[str, Any]] = []
        resume: str | None = None
        malformed = 0
        for _ in range(max_pages):
            if resume:
                params["resumeKey"] = resume
            text = self._get(CDX_URL, params, "cdx")
            page_rows, resume, bad = parse_cdx(text)
            rows.extend(page_rows)
            malformed += bad
            if not resume:
                break
        return {
            "domain_query": url,
            "rows": rows,
            "resume_key": resume,
            "partial": bool(resume),
            "malformed": malformed,
            "stats": dict(self.stats),
        }


def scan(
    client: WaybackClient,
    domain: str,
    limit: int = 40,
    from_date: str | None = None,
    to_date: str | None = None,
    max_pages: int = 1,
) -> dict[str, Any]:
    """Build a restoration-oriented report for one domain."""
    host = normalize_domain(domain)
    cdx = client.cdx(
        f"{host}/*",
        limit=limit,
        filters=("statuscode:200", "mimetype:text/html"),
        collapse="urlkey",
        from_date=from_date,
        to_date=to_date,
        match_type=None,  # trailing /* already means prefix
        max_pages=max_pages,
    )
    pages = sorted(cdx["rows"], key=lambda row: row["timestamp"], reverse=True)
    timeline: dict[str, int] = {}
    for row in pages:
        year = row["timestamp"][:4]
        timeline[year] = timeline.get(year, 0) + 1
    closest = None
    if pages:
        try:
            closest = client.availability(host, pages[0]["timestamp"])
        except WaybackError as exc:
            LOG.warning("availability lookup failed for %s: %s", host, exc)
    return {
        "domain": host,
        "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "source": {"cdx": CDX_URL, "availability": AVAILABILITY_URL},
        "closest": closest,
        "pages": pages,
        "timeline": dict(sorted(timeline.items())),
        "counts": {
            "pages": len(pages),
            "years": len(timeline),
            "malformed_rows": cdx["malformed"],
        },
        "partial": cdx["partial"],
        "resume_key": cdx["resume_key"],
        "stats": cdx["stats"],
    }


def export_rows(report: dict[str, Any]) -> list[dict[str, Any]]:
    """Both scan() reports and raw cdx() results are exportable."""
    return report.get("pages", report.get("rows", []))


def to_csv(report: dict[str, Any]) -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["timestamp", "original", "statuscode", "mimetype", "length", "snapshot_url"])
    for row in export_rows(report):
        writer.writerow([row.get(key, "") for key in [
            "timestamp", "original", "statuscode", "mimetype", "length", "snapshot_url"
        ]])
    return out.getvalue()


def to_markdown(report: dict[str, Any]) -> str:
    domain = report.get("domain", report.get("domain_query", "CDX query"))
    lines = [
        f"# Wayback report: {domain}",
        "",
        f"Checked: {report.get('checked_at', time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()))} · pages: {len(export_rows(report))}",
        "",
        "| Timestamp | Page | Status | Snapshot |",
        "|---|---|---|---|",
    ]
    for row in export_rows(report):
        original = str(row.get("original", "")).replace("|", "\\|")
        if len(original) > 120:
            original = original[:117] + "..."
        lines.append(f"| {row['timestamp']} | {original} | {row.get('statuscode')} | [open]({row['snapshot_url']}) |")
    if report["partial"]:
        lines += ["", "Result set is partial — resumeKey available; rerun with --pages to continue."]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    scan_cmd = sub.add_parser("scan", help="CDX page inventory + closest homepage snapshot")
    cdx_cmd = sub.add_parser("cdx", help="raw CDX rows")
    sub.add_parser("availability", help="closest snapshot for a URL").add_argument("url")
    for cmd in (scan_cmd, cdx_cmd):
        cmd.add_argument("url", help="domain or URL")
        cmd.add_argument("--limit", type=int, default=40)
        cmd.add_argument("--from", dest="from_date")
        cmd.add_argument("--to", dest="to_date")
        cmd.add_argument("--pages", type=int, default=1, help="max CDX pages (resumeKey continuation)")
    for cmd in (scan_cmd, cdx_cmd):
        cmd.add_argument("--format", choices=("json", "csv", "markdown"), default="json")
        cmd.add_argument("--out")
    parser.add_argument("--interval", type=float, default=2.5, help="minimum seconds between CDX requests")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    client = WaybackClient(cdx_interval=args.interval)
    try:
        if args.command == "availability":
            result = client.availability(args.url)
            text = json.dumps(result, ensure_ascii=False, indent=2)
        else:
            report = scan(client, args.url, args.limit, args.from_date, args.to_date, args.pages) \
                if args.command == "scan" else client.cdx(
                    args.url, limit=args.limit, from_date=args.from_date, to_date=args.to_date,
                    max_pages=args.pages,
                )
            if args.format == "json":
                text = json.dumps(report, ensure_ascii=False, indent=2)
            elif args.format == "csv":
                text = to_csv(report)
            else:
                text = to_markdown(report)
    except WaybackError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    if args.out:
        with open(args.out, "w", encoding="utf-8") as handle:
            handle.write(text)
        print(f"written {args.out}", file=sys.stderr)
    else:
        print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
