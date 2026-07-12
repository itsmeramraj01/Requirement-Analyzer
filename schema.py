"""JSON schema for the Feature -> User Stories -> Test Cases output."""

OUTPUT_SCHEMA = {
    "type": "object",
    "required": [
        "project",
        "module",
        "feature",
        "business_summary",
        "assumptions",
        "clarifications_needed",
        "functional_requirements",
        "non_functional_requirements",
        "user_stories",
        "acceptance_criteria",
        "test_cases",
        "traceability_matrix",
        "validation_summary",
    ],
    "properties": {
        "project": {"type": "string"},
        "module": {"type": "string"},
        "feature": {"type": "string"},
        "business_summary": {"type": "string"},
        "assumptions": {"type": "array"},
        "clarifications_needed": {"type": "array"},
        "functional_requirements": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["id"],
                "properties": {"id": {"type": "string"}},
            },
        },
        "non_functional_requirements": {"type": "array"},
        "user_stories": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["id", "requirement_id"],
                "properties": {
                    "id": {"type": "string"},
                    "requirement_id": {"type": "string"},
                    "confidence_score": {"type": "number"},
                },
            },
        },
        "acceptance_criteria": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["id", "user_story_id", "requirement_id"],
                "properties": {
                    "id": {"type": "string"},
                    "user_story_id": {"type": "string"},
                    "requirement_id": {"type": "string"},
                },
            },
        },
        "test_cases": {
            "type": "array",
            "items": {
                "type": "object",
                "required": [
                    "id",
                    "requirement_id",
                    "user_story_id",
                    "acceptance_criteria_id",
                ],
                "properties": {
                    "id": {"type": "string"},
                    "requirement_id": {"type": "string"},
                    "user_story_id": {"type": "string"},
                    "acceptance_criteria_id": {"type": "string"},
                },
            },
        },
        "traceability_matrix": {"type": "array"},
        "validation_summary": {"type": "object"},
    },
}
