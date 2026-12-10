"""iOS ReMock: FastAPI UI, Project 1-compatible /chat, and live research events."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import time
import uuid
from collections import OrderedDict
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import apple
import research
import memory
import studio
import store

ROOT = Path(__file__).parent
sessions: OrderedDict[str, list[dict]] = OrderedDict()
runs: OrderedDict[str, research.Run] = OrderedDict()
CAPACITY = asyncio.Semaphore(2)


@asynccontextmanager
async def lifespan(app):
    store.initialize()
    yield
    if research.CLIENT:
        await research.CLIENT.aio.aclose()


app = FastAPI(title="iOS ReMock", description="App Store evidence to interactive app prototypes", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=3000)
    session_id: str | None = Field(default=None, max_length=80)
    workflow: Literal["research", "studio"] = "research"


class ChatResponse(BaseModel):
    # Exact field names/types from johnsonhe/surfcheck Project 1.
    response: str
    session_id: str
    tool_calls: list[dict]


@app.middleware("http")
async def response_headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    if request.url.path.startswith("/api/workspace") or request.url.path == "/chat/stream":
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/")
async def index():
    return FileResponse(ROOT / "index.html", headers={"Cache-Control": "no-cache"})


@app.get("/health")
async def health():
    with store.connect() as db:
        count = db.execute("SELECT count(*) FROM reviews").fetchone()[0]
    return {"status": "ok" if count else "no_data", "reviews": count, "model": research.MODEL, "workspace_storage": "gcs" if memory.BUCKET else "local"}


@app.get("/api/overview")
async def overview():
    return store.overview()


@app.get("/api/apps")
async def apps(q: str = Query(default="", max_length=150), category: str = Query(default="", max_length=100)):
    return {"apps": store.search_apps(q, category, limit=30)}


@app.get("/api/discover")
async def discover(q: str = Query(min_length=2, max_length=150), country: str = Query(default="us", pattern="^[a-z]{2}$")):
    try:
        return await apple.discover_apps(q, country)
    except Exception:
        raise HTTPException(502, "Apple search is temporarily unavailable. You can still explore the packaged snapshot.")


@app.get("/api/apps/{app_id}")
async def app_detail(app_id: str):
    item = store.get_app(app_id)
    if not item:
        raise HTTPException(404, "App not found in the loaded catalog.")
    return {"app": item, "reviews": store.search_reviews(app_ids=[app_id], limit=12), "statistics": store.review_stats(app_ids=[app_id])}


@app.get("/api/reports/{run_id}/sources/{source_id}")
async def evidence(run_id: str, source_id: str):
    if not re.fullmatch(r"[a-f0-9]{32}", run_id) or not re.fullmatch(r"S\d+", source_id):
        raise HTTPException(404, "Source not found.")
    item = store.get_evidence(run_id, source_id)
    if not item:
        raise HTTPException(404, "This source snapshot is no longer available on this instance. Rerun the question to retrieve current evidence.")
    return item


def prepare(request: ChatRequest) -> tuple[research.Run, list[dict]]:
    message = request.message.strip()
    if not message:
        raise HTTPException(422, "Enter a research question.")
    sid = request.session_id or str(uuid.uuid4())
    if sid not in sessions:
        sessions[sid] = []
    sessions.move_to_end(sid)
    while len(sessions) > 100:
        sessions.popitem(last=False)
    history = sessions[sid][-6:]
    run = research.Run(message, sid, workflow=request.workflow)
    runs[run.id] = run
    while len(runs) > 60:
        key = next((k for k, r in runs.items() if r.status != "running"), None)
        if key is None:
            break
        runs.pop(key)
    return run, history


def remember(run: research.Run, result: dict):
    sessions.setdefault(run.session_id, []).extend([
        {"role": "user", "content": run.question},
        {"role": "assistant", "content": result["response"][:12000]},
    ])
    sessions[run.session_id] = sessions[run.session_id][-8:]


@app.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    try:
        await asyncio.wait_for(CAPACITY.acquire(), timeout=5)
    except TimeoutError:
        raise HTTPException(429, "Two investigations are already running. Please retry shortly.")
    try:
        run, history = prepare(request)
        result = await research.run_research(run, history)
        remember(run, result)
        return result
    finally:
        CAPACITY.release()


@app.post("/chat/stream")
async def stream_chat(payload: ChatRequest, request: Request):
    try:
        await asyncio.wait_for(CAPACITY.acquire(), timeout=5)
    except TimeoutError:
        raise HTTPException(429, "Two investigations are already running. Please retry shortly.")
    try:
        run, history = prepare(payload)
    except Exception:
        CAPACITY.release()
        raise

    async def events():
        task = asyncio.create_task(research.run_research(run, history))
        try:
            yield "data: " + json.dumps({"type": "start", "session_id": run.session_id, "run_id": run.id}) + "\n\n"
            while True:
                try:
                    event = await asyncio.wait_for(run.queue.get(), timeout=12)
                except TimeoutError:
                    if await request.is_disconnected():
                        break
                    yield ": heartbeat\n\n"
                    continue
                yield "data: " + json.dumps(event, ensure_ascii=False) + "\n\n"
                if event["type"] == "done":
                    result = await task
                    remember(run, result)
                    break
        finally:
            if not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
            CAPACITY.release()

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/clear")
async def clear(session_id: str | None = None):
    if session_id:
        sessions.pop(session_id, None)
    return {"status": "ok"}


class Approval(BaseModel):
    proposal_id: int = Field(ge=1, le=3)
    upgrade: bool = False


class Feedback(BaseModel):
    rating: int = Field(ge=1, le=10)
    proposal_id: int | None = Field(default=None, ge=1, le=3)


def workspace_key(request: Request) -> str:
    header = request.headers.get("Authorization", "")
    scheme, _, key = header.partition(" ")
    if scheme.lower() != "bearer" or not memory.KEY.fullmatch(key):
        raise HTTPException(404, "Workspace not found.")
    return key


async def load_workspace(key):
    try:
        saved, generation = await memory.read(key)
        return memory.upgrade_workspace(saved), generation
    except FileNotFoundError as exc:
        raise HTTPException(404, "Workspace not found.") from exc
    except Exception as exc:
        logging.getLogger("uvicorn.error").warning("workspace_read_failed=%s", type(exc).__name__)
        raise HTTPException(503, "Workspace storage is temporarily unavailable.") from exc


async def update_workspace(key, data, generation):
    try:
        return await memory.write(key, data, generation)
    except memory.Conflict as exc:
        raise HTTPException(409, "The workspace changed. Reopen it and try again.") from exc
    except Exception as exc:
        logging.getLogger("uvicorn.error").warning("workspace_write_failed=%s", type(exc).__name__)
        raise HTTPException(503, "Workspace storage is temporarily unavailable.") from exc


@app.get("/api/workspace")
async def get_workspace(request: Request):
    saved, _ = await load_workspace(workspace_key(request))
    return saved


def mockup_in_progress(saved):
    cutoff = time.time() - studio.PROTOTYPE_TIMEOUT - 20
    return any(
        approval.get("started_at", 0) > cutoff
        and (proposal_id not in saved["prototypes"] or approval.get("upgrading"))
        for proposal_id, approval in saved["approvals"].items()
    )


@app.post("/api/workspace/prototype")
async def generate_prototype(request: Request, approval: Approval):
    key = workspace_key(request)
    saved, generation = await load_workspace(key)
    selected = next((p for p in saved["proposals"] if p["id"] == approval.proposal_id), None)
    if not selected:
        raise HTTPException(422, "Choose a proposal in this workspace.")
    proposal_id = str(selected["id"])
    existing = saved["prototypes"].get(proposal_id)
    if existing and (not approval.upgrade or existing["spec"].get("format") == studio.MOCKUP_FORMAT):
        return saved
    if mockup_in_progress(saved):
        raise HTTPException(409, "A mockup is already generating in this workspace. Try again shortly.")
    try:
        await asyncio.wait_for(CAPACITY.acquire(), timeout=3)
    except TimeoutError:
        raise HTTPException(429, "The service is busy. Try again shortly.")
    start = time.monotonic()
    usage = research.USAGE.set({})
    try:
        # Persist the human decision before making any mockup model call.
        decision = {"proposal_id": selected["id"], "started_at": time.time()}
        if existing:
            decision["upgrading"] = True
        saved["approvals"][proposal_id] = decision
        generation = await update_workspace(key, saved, generation)
        try:
            used_layouts = [
                item["spec"]["screens"][0]["layout"]
                for other_id, item in saved["prototypes"].items()
                if other_id != proposal_id and item["spec"].get("format") == studio.MOCKUP_FORMAT
            ]
            spec = await studio.prototype(selected, used_layouts)
        except Exception as exc:
            decision["started_at"] = 0
            decision.pop("upgrading", None)
            await update_workspace(key, saved, generation)
            raise HTTPException(502, "Mockup generation could not finish. Retry the approved proposal.") from exc
        prototype = {"proposal_id": selected["id"], "spec": spec, "usage": research.usage_snapshot(),
                     "elapsed": round(time.monotonic() - start, 2)}
        if existing and "rating" in existing:
            prototype["rating"] = existing["rating"]
        decision.pop("upgrading", None)
        saved["prototypes"][proposal_id] = prototype
        # Keep the singular fields pointing to the latest completed mockup for older clients.
        saved["approval"] = decision
        saved["prototype"] = prototype
        saved.pop("rating", None)
        if "rating" in prototype:
            saved["rating"] = prototype["rating"]
        await update_workspace(key, saved, generation)
        logging.getLogger("uvicorn.error").info("studio_stage=prototype_ready recommended_selected=%s elapsed_ms=%s",
                                                selected["id"] == saved["recommended_id"], round((time.monotonic() - start) * 1000))
        return saved
    finally:
        research.USAGE.reset(usage)
        CAPACITY.release()


@app.post("/api/workspace/feedback")
async def workspace_feedback(request: Request, feedback: Feedback):
    key = workspace_key(request)
    saved, generation = await load_workspace(key)
    if mockup_in_progress(saved):
        raise HTTPException(409, "Wait for the current mockup to finish before saving a rating.")
    latest_id = (saved.get("prototype") or {}).get("proposal_id")
    proposal_id = feedback.proposal_id if feedback.proposal_id is not None else latest_id
    prototype = saved["prototypes"].get(str(proposal_id))
    if not prototype:
        raise HTTPException(409, "Generate this proposal's mockup before rating it.")
    prototype["rating"] = feedback.rating
    if proposal_id == latest_id:
        saved["rating"] = feedback.rating
    await update_workspace(key, saved, generation)
    return {"rating": feedback.rating}


if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=int(os.getenv("PORT", "8080")), workers=1)
