"""Shared generation pipeline: prompt -> ChatGPT -> validate -> retry.

Used by both the CLI (main.py) and the web app (app.py).
"""

import json

from openai_client import generate_json
from prompt_builder import append_repair_instructions, build_prompt
from validator import ValidationResult, validate_output

DEFAULT_MAX_RETRIES = 3


class GenerationError(RuntimeError):
    def __init__(self, message: str, attempts: list[dict]):
        super().__init__(message)
        self.attempts = attempts


def generate_with_retries(
    project: str,
    module: str,
    feature_name: str,
    domain: str,
    feature_description: str,
    max_retries: int = DEFAULT_MAX_RETRIES,
    on_attempt=None,
) -> tuple[dict, ValidationResult]:
    """Generate and validate the artifact JSON, retrying on failure.

    `on_attempt(attempt_number, message)` is called for progress reporting
    (e.g. to stream status to a web client). It is optional.
    """
    prompt = build_prompt(project, module, feature_name, domain, feature_description)

    last_errors: list[str] = []
    attempts_log: list[dict] = []

    for attempt in range(1, max_retries + 1):
        if on_attempt:
            on_attempt(attempt, f"Calling ChatGPT API (attempt {attempt}/{max_retries})...")

        try:
            data = generate_json(prompt if attempt == 1 else append_repair_instructions(prompt, last_errors))
        except json.JSONDecodeError as exc:
            last_errors = [f"Response was not valid JSON: {exc}"]
            attempts_log.append({"attempt": attempt, "errors": last_errors})
            if on_attempt:
                on_attempt(attempt, last_errors[0])
            continue

        result = validate_output(data)
        attempts_log.append({"attempt": attempt, "errors": result.errors, "warnings": result.warnings})

        if result.is_valid:
            if on_attempt:
                on_attempt(attempt, "Valid output produced.")
            return data, result

        last_errors = result.errors
        if on_attempt:
            on_attempt(attempt, f"{len(result.errors)} validation error(s), retrying...")

    raise GenerationError(
        f"Failed to produce valid output after {max_retries} attempts. Last errors: {last_errors}",
        attempts_log,
    )
