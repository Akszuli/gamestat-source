from __future__ import annotations

import json
import os
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .admission import Admission

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_PUBLIC_KEY = os.environ.get("SUPABASE_ANON_KEY", "")
APP_ORIGIN = os.environ.get("APP_ORIGIN", "https://gamestat.eu")
MAX_PAYLOAD_BYTES = 1_000_000

if not SUPABASE_URL:
    raise RuntimeError("SUPABASE_URL is required")

app = FastAPI(title="GameStats CS2 Sync API", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[APP_ORIGIN, "https://www.gamestat.eu", "http://localhost:3000"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "apikey"],
)


# Network-layer DDoS mitigation belongs to the hosting edge. This limits
# expensive application work even when clients bypass the website.
admission = Admission(
    per_minute=int(os.environ.get("SYNC_REQUESTS_PER_MINUTE", "180")),
    total_per_minute=int(os.environ.get("SYNC_TOTAL_REQUESTS_PER_MINUTE", "1200")),
    max_active=int(os.environ.get("SYNC_MAX_ACTIVE", "16")),
)


@app.middleware("http")
async def protect_sync(request: Request, call_next):
    if request.url.path != "/api/v1/cs2/matches/sync" or request.method != "POST":
        return await call_next(request)
    # Use the ASGI peer address. Configure trusted proxies at the server,
    # never trust a client-supplied forwarding header here.
    client = request.client.host if request.client else "unknown"
    if not admission.enter(client):
        return JSONResponse({"detail": "Too many sync requests. Try again later."},
                            status_code=429, headers={"Retry-After": "30"})
    try:
        return await call_next(request)
    finally:
        admission.leave()


@app.on_event("startup")
async def open_client() -> None:
    app.state.http = httpx.AsyncClient(timeout=httpx.Timeout(20, read=45), limits=httpx.Limits(max_connections=30, max_keepalive_connections=10))


@app.on_event("shutdown")
async def close_client() -> None:
    await app.state.http.aclose()


@app.get("/healthz")
async def health() -> dict[str, bool | str]:
    return {"ok": True, "syncProtection": "admission-v1"}


@app.post("/api/v1/cs2/matches/sync")
async def sync_match(request: Request) -> dict[str, Any]:
    if not request.headers.get("content-type", "").lower().startswith("application/json"):
        raise HTTPException(status_code=415, detail="Send normalized match statistics as JSON.")
    authorization = request.headers.get("authorization", "")
    if not authorization.startswith("Bearer ") or len(authorization) > 8192:
        raise HTTPException(status_code=401, detail="Sign in to GameStats first.")
    public_key = request.headers.get("apikey", SUPABASE_PUBLIC_KEY).strip()
    if not public_key or len(public_key) > 4096:
        raise HTTPException(status_code=400, detail="The public Supabase key is missing.")

    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_PAYLOAD_BYTES:
                raise HTTPException(status_code=413, detail="Match statistics payload is too large.")
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid content length.") from None
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_PAYLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Match statistics payload is too large.")
    try:
        payload = json.loads(body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise HTTPException(status_code=400, detail="Invalid JSON payload.") from None
    if not isinstance(payload, dict) or not isinstance(payload.get("match"), dict) or not isinstance(payload.get("rounds"), list):
        raise HTTPException(status_code=422, detail="Expected match metadata and round statistics.")
    if not 1 <= len(payload["rounds"]) <= 100:
        raise HTTPException(status_code=422, detail="A match must contain between 1 and 100 round records.")

    client: httpx.AsyncClient = request.app.state.http
    headers = {"apikey": public_key, "Authorization": authorization, "Content-Type": "application/json"}
    try:
        user = await client.get(f"{SUPABASE_URL}/auth/v1/user", headers=headers)
    except httpx.HTTPError:
        raise HTTPException(status_code=503, detail="GameStats authentication is temporarily unavailable.") from None
    if user.status_code != 200:
        raise HTTPException(status_code=401, detail="Your GameStats session expired. Sign in again.")

    try:
        saved = await client.post(f"{SUPABASE_URL}/functions/v1/cs2-ingest", headers=headers, json=payload)
    except httpx.HTTPError:
        raise HTTPException(status_code=503, detail="Match sync is temporarily unavailable.") from None
    if saved.status_code == 429:
        raise HTTPException(status_code=429, detail="Too many match sync requests. Try again later.", headers={"Retry-After": saved.headers.get("retry-after", "600")})
    if saved.status_code in {401, 403, 409, 422}:
        detail = "Steam account or match data could not be verified."
        try:
            detail = saved.json().get("error", detail)
        except (ValueError, AttributeError):
            pass
        raise HTTPException(status_code=saved.status_code, detail=detail)
    if not saved.is_success:
        raise HTTPException(status_code=502, detail="The match statistics could not be saved.")
    result = saved.json()
    return {"ok": True, "rounds": result.get("rounds", len(payload["rounds"])), "source": result.get("source", "demo")}
