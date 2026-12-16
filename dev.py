"""Local development server: the same FastAPI app Vercel runs, plus the
static SPA from public/ with the same "everything else -> index.html" rule
as vercel.json. Not used in production.

    pip install -r requirements-dev.txt
    python dev.py            # http://localhost:8000   (PORT=... to change)
"""
import os
from pathlib import Path

import uvicorn
from fastapi.responses import FileResponse

from reelhouse.app import create_app

PUBLIC = Path(__file__).resolve().parent / "public"

app = create_app()


@app.get("/{path:path}", include_in_schema=False)
async def spa(path: str):
    file = (PUBLIC / path).resolve()
    if path and file.is_file() and PUBLIC in file.parents:
        return FileResponse(file)
    return FileResponse(PUBLIC / "index.html")


if __name__ == "__main__":
    uvicorn.run("dev:app", host=os.environ.get("HOST", "0.0.0.0"), port=int(os.environ.get("PORT", 8000)), reload=True)
