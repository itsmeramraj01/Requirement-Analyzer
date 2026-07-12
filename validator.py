"""Backend validation guardrails applied to the model's JSON output.

Implements the checklist from Requirements.md -> "Backend Validation Guardrails":
1. Validate against JSON schema.
2. Verify every reference ID exists.
3. Ensure Feature -> Requirement -> Story -> Acceptance Criteria -> Test Case
   traceability is complete.
4. Detect duplicate test cases.
5. Flag low-confidence stories (confidence < 0.75) for manual review.
"""

from collections import Counter
from dataclasses import dataclass, field

from jsonschema import Draft202012Validator

from schema import OUTPUT_SCHEMA

CONFIDENCE_THRESHOLD = 0.75


@dataclass
class ValidationResult:
    is_valid: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    low_confidence_story_ids: list[str] = field(default_factory=list)
    duplicate_test_case_ids: list[str] = field(default_factory=list)
    missing_traceability_count: int = 0


def _ids(items: list[dict]) -> list[str]:
    return [item.get("id") for item in items if item.get("id")]


def _duplicates(ids: list[str]) -> list[str]:
    counts = Counter(ids)
    return [item_id for item_id, count in counts.items() if count > 1]


def validate_schema(data: dict) -> list[str]:
    validator = Draft202012Validator(OUTPUT_SCHEMA)
    return [f"{'/'.join(str(p) for p in e.path)}: {e.message}" for e in validator.iter_errors(data)]


def validate_output(data: dict) -> ValidationResult:
    errors: list[str] = []
    warnings: list[str] = []

    errors.extend(validate_schema(data))

    fr_ids = set(_ids(data.get("functional_requirements", [])))
    us = data.get("user_stories", [])
    ac = data.get("acceptance_criteria", [])
    tc = data.get("test_cases", [])

    us_ids = set(_ids(us))
    ac_ids = set(_ids(ac))
    tc_ids = set(_ids(tc))

    # No duplicate IDs within each artifact type.
    for label, ids in (
        ("functional_requirements", _ids(data.get("functional_requirements", []))),
        ("user_stories", _ids(us)),
        ("acceptance_criteria", _ids(ac)),
        ("test_cases", _ids(tc)),
    ):
        dupes = _duplicates(ids)
        if dupes:
            errors.append(f"Duplicate {label} IDs: {dupes}")

    # Every User Story must originate from a Functional Requirement.
    for story in us:
        req_id = story.get("requirement_id")
        if req_id and req_id not in fr_ids:
            errors.append(f"User Story {story.get('id')} references unknown Requirement {req_id}")
        if not fr_ids:
            continue

    # Every Acceptance Criterion must belong to exactly one User Story / Requirement.
    for criterion in ac:
        story_id = criterion.get("user_story_id")
        req_id = criterion.get("requirement_id")
        if story_id and story_id not in us_ids:
            errors.append(f"Acceptance Criterion {criterion.get('id')} references unknown User Story {story_id}")
        if req_id and req_id not in fr_ids:
            errors.append(f"Acceptance Criterion {criterion.get('id')} references unknown Requirement {req_id}")

    # Every Test Case must map to exactly one Acceptance Criterion.
    seen_test_signatures = set()
    duplicate_test_case_ids = []
    for case in tc:
        ac_id = case.get("acceptance_criteria_id")
        story_id = case.get("user_story_id")
        req_id = case.get("requirement_id")
        if ac_id and ac_id not in ac_ids:
            errors.append(f"Test Case {case.get('id')} references unknown Acceptance Criteria {ac_id}")
        if story_id and story_id not in us_ids:
            errors.append(f"Test Case {case.get('id')} references unknown User Story {story_id}")
        if req_id and req_id not in fr_ids:
            errors.append(f"Test Case {case.get('id')} references unknown Requirement {req_id}")

        signature = (case.get("title", "").strip().lower(), ac_id)
        if signature in seen_test_signatures:
            duplicate_test_case_ids.append(case.get("id"))
        seen_test_signatures.add(signature)

    # Every Functional Requirement must have at least one User Story, and so on down the chain.
    missing_traceability = 0
    for req_id in fr_ids:
        if not any(s.get("requirement_id") == req_id for s in us):
            warnings.append(f"Requirement {req_id} has no linked User Story")
            missing_traceability += 1
    for story in us:
        if not any(c.get("user_story_id") == story.get("id") for c in ac):
            warnings.append(f"User Story {story.get('id')} has no linked Acceptance Criterion")
            missing_traceability += 1
    for criterion in ac:
        if not any(c.get("acceptance_criteria_id") == criterion.get("id") for c in tc):
            warnings.append(f"Acceptance Criterion {criterion.get('id')} has no linked Test Case")
            missing_traceability += 1

    # Flag low-confidence stories for manual review.
    low_confidence_story_ids = [
        s.get("id") for s in us if s.get("confidence_score") is not None and s["confidence_score"] < CONFIDENCE_THRESHOLD
    ]
    for story_id in low_confidence_story_ids:
        warnings.append(f"User Story {story_id} has confidence < {CONFIDENCE_THRESHOLD} — needs manual review")

    return ValidationResult(
        is_valid=len(errors) == 0,
        errors=errors,
        warnings=warnings,
        low_confidence_story_ids=low_confidence_story_ids,
        duplicate_test_case_ids=duplicate_test_case_ids,
        missing_traceability_count=missing_traceability,
    )
