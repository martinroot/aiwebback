#!/usr/bin/env python3
"""Drop-window monitor for AiWebBack.space.

Uses only free, keyless public sources:
  * IANA RDAP bootstrap: https://data.iana.org/rdap/dns.json
  * authoritative registry RDAP: <base>/domain/<name>

It classifies a domain's lifecycle stage from RDAP status/events and estimates
a drop window. Estimates are explicitly low/medium confidence: gTLD timing after
expiration is registrar-controlled (up to 45 days), while the registry-controlled
30-day redemption + 5-day pending-delete part is fixed.

Usage:
  python3 dropwatch.py example.com google.com aiwebback.space
  python3 dropwatch.py --file domains.txt --format json
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

IANA_BOOTSTRAP = "https://data.iana.org/rdap/dns.json"
USER_AGENT = "AiWebBackBot/1.0 (drop-window monitor; +https://aiwebback.space)"
REGISTRY_RGP_DAYS = 30
REGISTRY_PENDING_DELETE_DAYS = 5
REGISTRAR_MAX_DELETE_DAYS = 45

# ICANN EPP statuses are written in plain words in RDAP.
STATUS_GRACE = {"auto renew period", "autoRenewPeriod"}
STATUS_REDEMPTION = {"redemption period", "redemptionPeriod"}
STATUS_PENDING_DELETE = {"pending delete", "pendingDelete"}
STATUS_PENDING_RESTORE = {"pending restore", "pendingRestore"}


class DropwatchError(RuntimeError):
    pass


@dataclass
class Bootstrap:
    services: list[tuple[list[str], list[str]]]
    published: str = ""
    fetched_at: float = field(default_factory=time.monotonic)

    def base_url(self, domain: str) -> str | None:
        labels = domain.strip(".").lower().split(".")
        best: tuple[int, str] | None = None
        for suffixes, urls in self.services:
            for suffix in suffixes:
                suffix = suffix.lower().strip(".")
                if domain.lower() == suffix or domain.lower().endswith("." + suffix):
                    parts = len(suffix.split("."))
                    if best is None or parts > best[0]:
                        best = (parts, urls[0] if urls else "")
        return best[1].rstrip("/") + "/" if best and best[1] else None


@dataclass
class Client:
    timeout: float = 25.0
    interval: float = 1.5
    cache_ttl: float = 86400.0
    opener: Any = None

    def __post_init__(self) -> None:
        self._opener = self.opener or urllib.request.build_opener()
        self._bootstrap: Bootstrap | None = None
        self._cache: dict[str, tuple[float, Any]] = {}
        self._last_request = 0.0

    def _get(self, url: str) -> tuple[int, str]:
        cached = self._cache.get(url)
        if cached and cached[0] > time.monotonic():
            return 200, cached[1]
        wait = self._last_request + self.interval - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        try:
            with self._opener.open(request, timeout=self.timeout) as response:
                body = response.read().decode("utf-8", "replace")
                status = response.status
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", "replace")
            status = exc.code
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise DropwatchError(f"network error for {url}: {exc}") from exc
        finally:
            self._last_request = time.monotonic()
        if status == 200:
            self._cache[url] = (time.monotonic() + self.cache_ttl, body)
        return status, body

    def bootstrap(self) -> Bootstrap:
        if self._bootstrap and self._bootstrap.fetched_at + self.cache_ttl > time.monotonic():
            return self._bootstrap
        status, body = self._get(IANA_BOOTSTRAP)
        if status != 200:
            raise DropwatchError(f"IANA bootstrap returned HTTP {status}")
        try:
            data = json.loads(body)
        except json.JSONDecodeError as exc:
            raise DropwatchError(f"IANA bootstrap invalid JSON: {exc}") from exc
        services = [
            (entry[0], entry[1])
            for entry in data.get("services", [])
            if isinstance(entry, list) and len(entry) >= 2
        ]
        if not services:
            raise DropwatchError("IANA bootstrap has no services")
        self._bootstrap = Bootstrap(services, str(data.get("publication", "")))
        return self._bootstrap

    def rdap(self, domain: str) -> dict[str, Any] | None:
        base = self.bootstrap().base_url(domain)
        if not base:
            raise DropwatchError(f"no RDAP server in IANA bootstrap for {domain}")
        target = base + "domain/" + urllib.parse.quote(domain, safe=".")
        status, body = self._get(target)
        if status == 404:
            return None
        if status != 200:
            raise DropwatchError(f"RDAP HTTP {status} for {domain}: {body[:120]}")
        try:
            result = json.loads(body)
        except json.JSONDecodeError as exc:
            raise DropwatchError(f"RDAP invalid JSON for {domain}: {exc}") from exc
        if not isinstance(result, dict):
            raise DropwatchError(f"unexpected RDAP JSON for {domain}")
        return result


def parse_date(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed.astimezone(timezone.utc) if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def rdap_events(record: dict[str, Any]) -> dict[str, str]:
    events: dict[str, str] = {}
    for item in record.get("events") or []:
        if isinstance(item, dict) and item.get("eventAction") and item.get("eventDate"):
            events[str(item["eventAction"])] = str(item["eventDate"])
    return events


def rdap_registrar(record: dict[str, Any]) -> str:
    for entity in record.get("entities") or []:
        if not isinstance(entity, dict):
            continue
        roles = entity.get("roles") or []
        if "registrar" in roles:
            vcards = entity.get("vcardArray") or []
            if len(vcards) > 1 and isinstance(vcards[1], list):
                for item in vcards[1]:
                    if isinstance(item, list) and item[0] == "fn" and len(item) > 3:
                        return str(item[3])
            return str(entity.get("handle", ""))
    return ""


def classify(record: dict[str, Any] | None) -> dict[str, Any]:
    """Return stage, confidence and the estimated earliest drop date."""
    if record is None:
        return {
            "stage": "no_registration_record",
            "confidence": "low",
            "drop_earliest": None,
            "note": "RDAP 404: either dropped and available, or the TLD has no RDAP coverage. Verify with a registrar availability check.",
        }
    status = " ".join(str(item).lower() for item in record.get("status") or [])
    events = rdap_events(record)
    last_changed = parse_date(events.get("last changed"))
    expiration = parse_date(events.get("expiration"))
    result: dict[str, Any] = {
        "stage": "active_or_grace",
        "registrar": rdap_registrar(record),
        "expiration": events.get("expiration"),
        "registration": events.get("registration"),
        "last_changed": events.get("last changed"),
        "status": record.get("status") or [],
        "drop_earliest": None,
        "confidence": "low",
        "note": "",
    }
    if any(item.lower() in STATUS_REDEMPTION for item in result["status"]):
        # In RDAP, pendingDelete combined with redemptionPeriod still means
        # the registry-controlled 30-day restoration window is running.
        base = last_changed or expiration
        result.update(
            stage="redemption_period",
            confidence="low",
            drop_earliest=(base + timedelta(days=REGISTRY_RGP_DAYS + REGISTRY_PENDING_DELETE_DAYS)).date().isoformat() if base else None,
            note="Only the previous registrant can restore during ~30 days; then 5 days pending delete.",
        )
    elif any(item.lower() in STATUS_PENDING_DELETE for item in result["status"]):
        base = last_changed or expiration
        result.update(
            stage="pending_delete",
            confidence="medium",
            drop_earliest=(base + timedelta(days=REGISTRY_PENDING_DELETE_DAYS)).date().isoformat() if base else None,
            note="Registry-controlled final 5-day window; the drop happens in the registry's daily release batch.",
        )
    elif any(item.lower() in STATUS_PENDING_RESTORE for item in result["status"]):
        result.update(stage="pending_restore", note="A restore request is in progress; the name may not drop.")
    elif any(item.lower() in STATUS_GRACE for item in result["status"]):
        result.update(
            stage="auto_renew_grace",
            note="Registrar-controlled window up to 45 days after expiry; registry expiration date may have jumped a year ahead.",
        )
    elif expiration and expiration < datetime.now(timezone.utc):
        result.update(
            stage="expired_unknown",
            drop_earliest=(expiration + timedelta(days=REGISTRAR_MAX_DELETE_DAYS + REGISTRY_RGP_DAYS + REGISTRY_PENDING_DELETE_DAYS)).date().isoformat(),
            note="Expiration passed but no lifecycle status is published; drop date is a rough upper bound.",
        )
    if result["stage"] == "active_or_grace" and expiration and expiration > datetime.now(timezone.utc):
        result["note"] = "Currently registered; no drop expected soon."
    return result


def watch(client: Client, domains: list[str]) -> dict[str, Any]:
    results = []
    for domain in domains:
        try:
            results.append({"domain": domain, **classify(client.rdap(domain))})
        except DropwatchError as exc:
            results.append({"domain": domain, "stage": "error", "error": str(exc)})
    return {
        "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sources": {"bootstrap": IANA_BOOTSTRAP, "rdap": "IANA bootstrap + registry RDAP"},
        "results": results,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("domains", nargs="*", help="domain names to check")
    parser.add_argument("--file", help="file with one domain per line")
    parser.add_argument("--format", choices=("json", "csv"), default="json")
    parser.add_argument("--interval", type=float, default=1.5, help="minimum seconds between RDAP requests")
    args = parser.parse_args(argv)
    domains = list(args.domains)
    if args.file:
        with open(args.file, encoding="utf-8") as handle:
            domains += [line.strip() for line in handle if line.strip() and not line.startswith("#")]
    if not domains:
        parser.error("provide at least one domain or --file")
    report = watch(Client(interval=args.interval), domains)
    if args.format == "json":
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        import csv
        import io
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["domain", "stage", "registrar", "expiration", "drop_earliest", "confidence", "note"])
        for item in report["results"]:
            writer.writerow([item.get(key, "") for key in [
                "domain", "stage", "registrar", "expiration", "drop_earliest", "confidence", "note"
            ]])
        print(out.getvalue(), end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
