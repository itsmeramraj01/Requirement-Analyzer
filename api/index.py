"""Vercel serverless entry point — exposes the Flask app as a WSGI callable."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import app  # noqa: E402
