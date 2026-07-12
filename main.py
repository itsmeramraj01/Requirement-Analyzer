"""RequirementAnalyzer CLI.

Turns a feature description into Business Summary, Functional/Non-Functional
Requirements, User Stories, Acceptance Criteria, Test Cases and a
Requirement Traceability Matrix, using the ChatGPT API.

Usage:
    python main.py --project "CRM" --module "Billing" \
        --feature-name "Invoice Export" --domain "FinTech" \
        --feature-description "Users can export invoices as PDF or CSV."

    python main.py --feature-file feature.txt --project "CRM" \
        --module "Billing" --feature-name "Invoice Export" --domain "FinTech"

If any field is omitted, you will be prompted for it interactively.
"""

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

from generator import GenerationError, generate_with_retries

OUTPUT_DIR = Path(__file__).parent / "output"
MAX_RETRIES = 3


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate User Stories & Test Cases from a feature description.")
    parser.add_argument("--project", help="Project name")
    parser.add_argument("--module", help="Module name")
    parser.add_argument("--feature-name", help="Feature name")
    parser.add_argument("--domain", help="Business domain")
    parser.add_argument("--feature-description", help="Feature description text")
    parser.add_argument("--feature-file", type=Path, help="Path to a file containing the feature description")
    parser.add_argument("--output-dir", type=Path, default=OUTPUT_DIR, help="Where to write the result JSON")
    parser.add_argument("--max-retries", type=int, default=MAX_RETRIES, help="Retries on validation failure")
    return parser.parse_args()


def prompt_if_missing(value: str | None, label: str) -> str:
    if value:
        return value
    entered = input(f"{label}: ").strip()
    if not entered:
        print(f"{label} is required.", file=sys.stderr)
        sys.exit(1)
    return entered


def resolve_feature_description(args: argparse.Namespace) -> str:
    if args.feature_file:
        return args.feature_file.read_text(encoding="utf-8").strip()
    return prompt_if_missing(args.feature_description, "Feature Description")


def main() -> None:
    args = parse_args()

    project = prompt_if_missing(args.project, "Project")
    module = prompt_if_missing(args.module, "Module")
    feature_name = prompt_if_missing(args.feature_name, "Feature Name")
    domain = prompt_if_missing(args.domain, "Business Domain")
    feature_description = resolve_feature_description(args)

    def on_attempt(attempt: int, message: str) -> None:
        print(f"[attempt {attempt}/{args.max_retries}] {message}")

    try:
        data, result = generate_with_retries(
            project, module, feature_name, domain, feature_description, args.max_retries, on_attempt=on_attempt
        )
    except GenerationError as exc:
        print(f"\nError: {exc}", file=sys.stderr)
        sys.exit(1)

    args.output_dir.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    safe_name = "".join(c if c.isalnum() else "_" for c in feature_name).strip("_") or "feature"
    output_path = args.output_dir / f"{safe_name}_{timestamp}.json"
    output_path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    print(f"\nSaved: {output_path}")
    print(
        "Summary: "
        f"{len(data.get('functional_requirements', []))} requirements, "
        f"{len(data.get('user_stories', []))} user stories, "
        f"{len(data.get('acceptance_criteria', []))} acceptance criteria, "
        f"{len(data.get('test_cases', []))} test cases."
    )
    if result.low_confidence_story_ids:
        print(f"Low-confidence stories needing review: {result.low_confidence_story_ids}")
    if result.duplicate_test_case_ids:
        print(f"Duplicate test cases detected: {result.duplicate_test_case_ids}")


if __name__ == "__main__":
    main()
