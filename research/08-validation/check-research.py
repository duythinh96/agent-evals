#!/usr/bin/env python3
"""Validate this research dossier; does not execute skills, CLIs, or inference."""
import argparse
import csv
import hashlib
import io
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]


def digest(record):
    payload = json.dumps(record, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-integrity", action="store_true")
    args = parser.parse_args()
    errors = []
    json_paths = sorted(ROOT.rglob("*.json"))
    for path in json_paths:
        try:
            json.loads(path.read_text())
        except (ValueError, OSError) as exc:
            errors.append(f"Invalid JSON {path.relative_to(ROOT)}: {exc}")

    registry = json.loads((ROOT / "01-sources/sources.json").read_text())
    sources = registry["sources"]
    ids = [source["id"] for source in sources]
    if len(ids) != len(set(ids)):
        errors.append("Duplicate source IDs")
    for source in sources:
        for field in ("id", "title", "url", "excerpt", "finding", "limitation", "accessed_at"):
            if not source.get(field):
                errors.append(f"Missing source field {source['id']}.{field}")
        if len(source["excerpt"].split()) > 25:
            errors.append(f"Excerpt exceeds short-quote limit: {source['id']}")

    integrity_path = ROOT / "01-sources/evidence-integrity.json"
    expected_integrity = {
        "algorithm": "sha256-canonical-json-utf8",
        "scope": "Local curated source records only; not upstream web pages or Git commits",
        "records": {source["id"]: digest(source) for source in sources},
    }
    if args.write_integrity:
        integrity_path.write_text(json.dumps(expected_integrity, ensure_ascii=False, indent=2) + "\n")
    if not integrity_path.exists():
        errors.append("Missing evidence integrity manifest")
    elif json.loads(integrity_path.read_text()) != expected_integrity:
        errors.append("Evidence integrity mismatch; inspect changes before refreshing")

    links_checked = 0
    source_refs_checked = 0
    markdown_paths = sorted(ROOT.rglob("*.md"))
    for path in markdown_paths:
        content = path.read_text()
        for target in re.findall(r"\[[^\]]*\]\(([^)]+)\)", content):
            target = target.strip().strip("<>").split("#", 1)[0]
            if not target or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", target):
                continue
            resolved = (path.parent / unquote(target)).resolve()
            links_checked += 1
            if not resolved.exists():
                errors.append(f"Broken link {path.relative_to(ROOT)} -> {target}")
        for source_id in re.findall(r"\bS\d{2}\b", content):
            source_refs_checked += 1
            if source_id not in ids:
                errors.append(f"Unknown source {source_id} in {path.relative_to(ROOT)}")

    example_root = ROOT / "04-evaluation/examples"
    suite = json.loads((example_root / "suite.json").read_text())
    case_ids = [case["id"] for case in suite["cases"]]
    if len(case_ids) != len(set(case_ids)):
        errors.append("Duplicate example case IDs")
    if suite["execution_status"] != "not_run":
        errors.append("Example must not imply an actual execution result")
    if not (example_root / suite["skill_path"] / "SKILL.md").exists():
        errors.append("Missing example skill")
    fixture_checks = 0
    for case in suite["cases"]:
        if "input_file" not in case:
            continue
        fixture = example_root / case["input_file"]
        if not fixture.exists():
            errors.append(f"Missing fixture {fixture}")
            continue
        rows = list(csv.DictReader(io.StringIO(fixture.read_text())))
        invalid = any(not re.fullmatch(r"[+-]?\d+", row["amount_cents"]) for row in rows)
        expected = ({"error": "invalid_amount"} if invalid else {
            "row_count": len(rows),
            "total_cents": sum(int(row["amount_cents"]) for row in rows),
        })
        for assertion in case["assertions"]:
            if "expected_file" in assertion:
                actual = json.loads((example_root / assertion["expected_file"]).read_text())
                fixture_checks += 1
                if expected != actual:
                    errors.append(f"Inconsistent expected fixture for {case['id']}")

    step_paths = list(ROOT.glob("step-*.md"))
    if len(step_paths) != 8:
        errors.append(f"Expected 8 top-level research steps, got {len(step_paths)}")
    report = {
        "checked_at_utc": datetime.now(timezone.utc).isoformat(),
        "status": "pass" if not errors else "fail",
        "scope": "Documentation consistency only; no agent execution, network audit or benchmark",
        "sources": len(sources),
        "evidence_records_verified": len(expected_integrity["records"]),
        "json_files_parsed": len(json_paths),
        "markdown_files_checked": len(markdown_paths),
        "local_links_checked": links_checked,
        "source_references_checked": source_refs_checked,
        "top_level_steps": len(step_paths),
        "example_cases": len(case_ids),
        "fixture_expected_outputs_checked": fixture_checks,
        "scheduled_demo_trials_per_host": len(case_ids) * len(suite["arms"]) * suite["trials_per_case"],
        "errors": errors,
    }
    (ROOT / "08-validation/checks.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))
    raise SystemExit(1 if errors else 0)


if __name__ == "__main__":
    main()
