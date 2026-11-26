#!/usr/bin/env python3
"""Daily drop-candidate report: RDAP lifecycle + Wayback history. No keys, no purchases."""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import io
import json
from typing import Any

import dropwatch
import wayback


def collect(
    domains: list[str],
    *,
    drop_client: Any = None,
    archive_client: Any = None,
    actionable_only: bool = False,
) -> dict[str, Any]:
    drop_client = drop_client or dropwatch.Client(interval=1.5)
    archive_client = archive_client or wayback.WaybackClient(cdx_interval=2.5)
    actionable = {"pending_delete", "redemption_period", "expired_unknown", "no_registration_record"}
    candidates: list[dict[str, Any]] = []
    for domain in domains:
        try:
            lifecycle = dropwatch.classify(drop_client.rdap(domain))
            archive = archive_client.cdx(
                domain + "/*",
                limit=40,
                fields=("timestamp", "original", "statuscode"),
                filters=("statuscode:200", "mimetype:text/html"),
                collapse="urlkey",
            )
            years = [int(row["timestamp"][:4]) for row in archive["rows"] if row["timestamp"][:4].isdigit()]
            stage_weight = 40 if lifecycle["stage"] == "pending_delete" else 25 if lifecycle["stage"] == "redemption_period" else 0
            priority = stage_weight + min(30, len(archive["rows"])) + min(30, (max(years) - 1990) if years else 0)
            item = {
                "domain": domain,
                "stage": lifecycle["stage"],
                "drop_earliest": lifecycle.get("drop_earliest"),
                "confidence": lifecycle.get("confidence"),
                "pages": len(archive["rows"]),
                "oldest_year": min(years) if years else None,
                "priority": priority,
            }
        except Exception as exc:
            item = {"domain": domain, "stage": "error", "error": str(exc), "priority": 0}
        if actionable_only and item["stage"] not in actionable:
            continue
        candidates.append(item)
    candidates.sort(key=lambda item: -item["priority"])
    return {
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "sources": {"rdap_bootstrap": dropwatch.IANA_BOOTSTRAP, "archive": wayback.CDX_URL},
        "candidates": candidates,
    }


def to_csv(report: dict[str, Any]) -> str:
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["domain", "stage", "drop_earliest", "confidence", "pages", "oldest_year", "priority", "error"])
    for item in report["candidates"]:
        writer.writerow([item.get(key, "") for key in [
            "domain", "stage", "drop_earliest", "confidence", "pages", "oldest_year", "priority", "error"
        ]])
    return out.getvalue()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("domains", nargs="*", help="domains to check")
    parser.add_argument("--file", help="file with one domain per line")
    parser.add_argument("--only-actionable", action="store_true", help="keep only pending/redemption/expired/no-record")
    parser.add_argument("--format", choices=("json", "csv"), default="json")
    parser.add_argument("--out", help="write report to file instead of stdout")
    args = parser.parse_args(argv)
    domains = list(args.domains)
    if args.file:
        with open(args.file, encoding="utf-8") as handle:
            domains += [line.strip() for line in handle if line.strip() and not line.startswith("#")]
    if not domains:
        parser.error("provide domains or --file")
    report = collect(domains, actionable_only=args.only_actionable)
    text = json.dumps(report, ensure_ascii=False, indent=2) if args.format == "json" else to_csv(report)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as handle:
            handle.write(text)
        print(f"written {args.out}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
