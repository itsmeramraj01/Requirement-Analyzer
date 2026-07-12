"""Builds the LLM prompt from Requirements.md, filling in the {{placeholders}}."""

from pathlib import Path

REQUIREMENTS_MD = Path(__file__).parent / "Requirements.md"

# Sections after this marker are instructions for this app (API config /
# backend validation), not part of what gets sent to the model.
PROMPT_END_MARKER = "# Recommended OpenAI API Configuration"


def load_prompt_template() -> str:
    text = REQUIREMENTS_MD.read_text(encoding="utf-8")
    idx = text.find(PROMPT_END_MARKER)
    if idx != -1:
        text = text[:idx]
    return text.strip()


FIELD_REQUIREMENTS_ADDENDUM = """
---

# Explicit Field Requirements (for machine traceability)

In addition to the fields already specified above, every object MUST also carry
these direct linkage fields so the JSON can be traced programmatically without
relying only on the traceability_matrix array:

- Each item in "user_stories" MUST include "requirement_id" (the Functional
  Requirement ID it originates from).
- Each item in "acceptance_criteria" MUST include "user_story_id" AND
  "requirement_id".
- Each item in "test_cases" MUST include "acceptance_criteria_id",
  "user_story_id", AND "requirement_id".
- Each item in "traceability_matrix" MUST include "requirement_id",
  "user_story_id", "acceptance_criteria_id", and "test_case_id".

These IDs must always reference an ID that actually exists elsewhere in the
JSON. Never invent an ID that doesn't appear on the object it is supposed to
reference.
"""


def build_prompt(project: str, module: str, feature_name: str, domain: str, feature_description: str) -> str:
    template = load_prompt_template()
    replacements = {
        "{{project}}": project,
        "{{module}}": module,
        "{{feature_name}}": feature_name,
        "{{domain}}": domain,
        "{{feature_description}}": feature_description,
    }
    prompt = template
    for placeholder, value in replacements.items():
        prompt = prompt.replace(placeholder, value)
    return prompt + "\n" + FIELD_REQUIREMENTS_ADDENDUM


def append_repair_instructions(prompt: str, errors: list[str]) -> str:
    """Append validation errors to the prompt so the model can self-correct on retry."""
    error_block = "\n".join(f"- {e}" for e in errors)
    return (
        f"{prompt}\n\n---\n\n"
        "# Previous Attempt Failed Validation\n\n"
        "Your previous response failed the following checks. Fix ALL of them and "
        "return ONLY the corrected valid JSON (no markdown, no commentary):\n\n"
        f"{error_block}"
    )
