"""Vercel serverless entry point.

Vercel's Python runtime serves the module-level `app`. It must be the ASGI
FastAPI app itself: the runtime classifies `app` by its call signature, and a
Mangum adapter (a sync `(event, context)` callable) would be mis-detected as
WSGI and fail on every request. Mangum is still exported as `lambda_handler`
so the same file deploys unchanged to AWS Lambda / API Gateway.
"""
import sys
from pathlib import Path

from mangum import Mangum

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from reelhouse.app import create_app  # noqa: E402

fastapi_app = create_app()
app = fastapi_app  # Vercel (ASGI)
lambda_handler = Mangum(fastapi_app, lifespan="off")  # AWS Lambda
