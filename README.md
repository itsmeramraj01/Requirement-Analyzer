# Requirement Analyzer

Turns a feature description into a full traceable Agile artifact set — Business
Summary, Functional/Non-Functional Requirements, User Stories, Acceptance
Criteria, Test Cases, and a Requirement Traceability Matrix — using the ChatGPT
API. Includes a CLI and a web UI.

## Setup

```bash
pip install -r requirements.txt
cp .env.example .env   # add your OPENAI_API_KEY
```

## Usage

**Web UI**

```bash
python app.py
```

Open http://127.0.0.1:5000.

**CLI**

```bash
python main.py --project "CRM" --module "Billing" \
  --feature-name "Invoice Export" --domain "FinTech" \
  --feature-description "Users can export invoices as PDF or CSV."
```

## Project layout

- `Requirements.md` — the prompt spec driving generation.
- `prompt_builder.py` — fills the prompt template from user input.
- `openai_client.py` — ChatGPT API wrapper.
- `validator.py` / `schema.py` — backend validation guardrails (schema,
  traceability, duplicates, confidence).
- `generator.py` — shared generate-validate-retry pipeline.
- `app.py` / `templates/` / `static/` — Flask web UI.
- `main.py` — CLI entry point.
