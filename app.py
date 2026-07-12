"""Web UI for RequirementAnalyzer.

Serves a premium single-page UI that takes a feature description and
renders the generated Functional Requirements -> User Stories ->
Acceptance Criteria -> Test Cases tree, plus a traceability summary.

Run:
    python app.py
Then open http://127.0.0.1:5000
"""

import json
import os
import tempfile
from datetime import datetime
from pathlib import Path

from flask import Flask, jsonify, render_template, request

from generator import GenerationError, generate_with_retries

app = Flask(__name__)

# Serverless platforms (e.g. Vercel) ship a read-only source tree — only the
# system temp dir is writable at runtime, and saved files don't persist across
# invocations there. Locally this just uses the OS temp dir too.
OUTPUT_DIR = Path(os.environ.get("REQUIREMENT_ANALYZER_OUTPUT_DIR", tempfile.gettempdir())) / "requirement-analyzer-output"
REQUIRED_FIELDS = ["project", "module", "feature_name", "domain", "feature_description"]


@app.get("/")
def index():
    return render_template("index.html")


@app.post("/api/generate")
def api_generate():
    payload = request.get_json(silent=True) or {}

    missing = [f for f in REQUIRED_FIELDS if not str(payload.get(f, "")).strip()]
    if missing:
        return jsonify({"error": f"Missing required field(s): {', '.join(missing)}"}), 400

    max_retries = int(payload.get("max_retries", 3))
    progress: list[str] = []

    def on_attempt(attempt: int, message: str) -> None:
        progress.append(f"[{attempt}/{max_retries}] {message}")

    try:
        data, result = generate_with_retries(
            payload["project"].strip(),
            payload["module"].strip(),
            payload["feature_name"].strip(),
            payload["domain"].strip(),
            payload["feature_description"].strip(),
            max_retries=max_retries,
            on_attempt=on_attempt,
        )
    except GenerationError as exc:
        return jsonify({"error": str(exc), "progress": progress, "attempts": exc.attempts}), 502
    except RuntimeError as exc:
        # e.g. missing OPENAI_API_KEY
        return jsonify({"error": str(exc), "progress": progress}), 500

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    safe_name = "".join(c if c.isalnum() else "_" for c in payload["feature_name"]).strip("_") or "feature"
    saved_name = f"{safe_name}_{timestamp}.json"
    try:
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        (OUTPUT_DIR / saved_name).write_text(json.dumps(data, indent=2), encoding="utf-8")
    except OSError:
        saved_name = None

    return jsonify(
        {
            "data": data,
            "warnings": result.warnings,
            "low_confidence_story_ids": result.low_confidence_story_ids,
            "duplicate_test_case_ids": result.duplicate_test_case_ids,
            "missing_traceability_count": result.missing_traceability_count,
            "progress": progress,
            "saved_as": saved_name or "requirement-analysis.json",
        }
    )


if __name__ == "__main__":
    app.run(debug=True, use_reloader=False)
