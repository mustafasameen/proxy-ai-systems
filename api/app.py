"""PROXY API: serves one pick at a time for the demo people, calling the hosted model live on each new decision.

Run:  uvicorn app:app --port 8787   (from this folder, with PROXY_GATEWAY_URL and PROXY_GATEWAY_KEY set; see .env.example)
"""
import json
import logging
import os
import time
import uuid
from collections import OrderedDict, defaultdict, deque
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from pydantic import BaseModel, Field

import proxy_core as core

HERE = os.path.dirname(os.path.abspath(__file__))


def _load_env(path):
    """KEY=VALUE lines from a local .env (never committed); real environment variables win."""
    if not os.path.exists(path):
        return
    for line in open(path):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


if not os.environ.get("PROXY_SKIP_DOTENV"):
    _load_env(os.path.join(HERE, ".env"))
DATA_DIR = os.environ.get("PROXY_DATA_DIR", os.path.join(HERE, "..", "app", "public", "data"))
GATEWAY_URL = os.environ.get("PROXY_GATEWAY_URL", "")
GATEWAY_KEY = os.environ.get("PROXY_GATEWAY_KEY", "")
MODEL = os.environ.get("PROXY_MODEL", "llama-3.3-70b-instruct")
TIMEOUT_S = float(os.environ.get("PROXY_TIMEOUT_S", "12"))
ORIGINS = [o for o in os.environ.get("PROXY_ALLOWED_ORIGINS", "http://localhost:5174,http://127.0.0.1:5174").split(",") if o]
RATE_PER_MIN = int(os.environ.get("PROXY_RATE_PER_MIN", "30"))
MAX_BODY = 2048
LIMITED = {"/api/pick", "/api/reveal", "/api/feedback"}   # rate-limited; /api/context makes no model call
# Feedback from the interface: one JSON line per submission, no names; the file is ignored by git (*.jsonl).
FEEDBACK_FILE = os.environ.get("PROXY_FEEDBACK_FILE", os.path.join(HERE, "feedback.jsonl"))
NOTE_MAX = 280

log = logging.getLogger("proxy")
logging.basicConfig(level=logging.INFO, format="%(message)s")

REQS = Counter("proxy_requests_total", "API requests", ["endpoint", "status"])
LAT = Histogram("proxy_request_seconds", "End-to-end API latency", ["endpoint"], buckets=(0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8, 16))
MODEL_LAT = Histogram("proxy_model_seconds", "Gateway call latency", buckets=(0.1, 0.25, 0.5, 1, 2, 4, 8, 16))
GW_ERR = Counter("proxy_gateway_errors_total", "Gateway failures", ["kind"])
ASKED = Counter("proxy_questions_total", "Decisions where PROXY asked", ["setting"])
FEEDBACK = Counter("proxy_feedback_total", "Feedback submitted from the interface", ["where", "rating"])

# Places calls the hosted model live for each new decision. Shopping replays the fine-tuned model's saved scores, so it
# makes no model call.
DOMAINS = {
    # Places defaults to the fine-tuned 8B's saved scores (no model call); places_live calls the hosted 70B per decision.
    "places": {"data": "places.json", "card": None, "live": False},
    "places_live": {"data": "places.json", "card": "model_card_places.json", "live": True},
    "shopping": {"data": "shopping.json", "card": "model_card_shopping.json", "live": False},
}
DEFAULT_SETTING = "When unsure"


def card_from_summary(d):
    """The fine-tuned 8B's card, from the held-out summary shipped in places.json (no intervals are stored there)."""
    s, a = d["summary"], d["about"]
    rename = {"Sometimes": "When unsure"}
    settings = [dict(x, label=rename.get(x["label"], x["label"]), accuracy_ci=None) for x in s["settings"]]
    return {"model": "Llama 3.1 8B, fine-tuned (saved scores)", "gateway": None, "temperature": None,
            "split": {"report_rows": a["n_decisions"], "report_users": a["n_people"]},
            "act_now_accuracy": s["act_now_accuracy"], "act_now_ci": None,
            "always_ask_accuracy": s["always_ask_accuracy"], "always_ask_ci": None, "ece_report": s["ece"],
            "reliability": s["reliability"], "reliability_after_answer": None, "settings": settings, "latency_s": None}


def load():
    for name, dom in DOMAINS.items():
        d = json.load(open(os.path.join(DATA_DIR, dom["data"])))
        dom["people"] = {str(i): p["decisions"] for i, p in enumerate(d["people"], 1)}
        dom.setdefault("card_file", dom["card"])
        dom["card"] = json.load(open(os.path.join(HERE, dom["card_file"]))) if dom["card_file"] else card_from_summary(d)
        dom["settings"] = {s["label"]: s for s in dom["card"]["settings"]}
        dom["geo"] = {}
    geo_path = os.path.join(DATA_DIR, "places_geo.json")
    if os.path.exists(geo_path):
        g = json.load(open(geo_path))
        for name in ("places", "places_live"):
            DOMAINS[name]["geo"] = g["decisions"]
            DOMAINS[name]["bounds"] = g["bounds"]


load()
PEOPLE = DOMAINS["places"]["people"]       # kept for tests and the health check
CARD_DATA = DOMAINS["places_live"]["card"]

app = FastAPI(title="PROXY API", docs_url=None, redoc_url=None, openapi_url=None)

_hits = defaultdict(deque)
_cache = OrderedDict()   # (domain, person, decision) -> (time, probs, model latency)
CACHE_S, CACHE_MAX = 900, 256


@app.middleware("http")
async def guard(request: Request, call_next):
    rid = uuid.uuid4().hex[:12]
    t0 = time.time()
    endpoint = request.url.path
    if request.method == "POST":
        if int(request.headers.get("content-length") or 0) > MAX_BODY:
            REQS.labels(endpoint, "413").inc()
            return JSONResponse({"error": "too_large", "message": "Request too large."}, status_code=413)
    if request.method == "POST" and endpoint in LIMITED:
        ip = request.client.host if request.client else "?"
        q = _hits[ip]
        while q and q[0] < t0 - 60:
            q.popleft()
        if len(q) >= RATE_PER_MIN:
            REQS.labels(endpoint, "429").inc()
            return JSONResponse({"error": "rate_limited", "message": "Too many requests. Wait a minute and try again."},
                                status_code=429)
        q.append(t0)
    request.state.rid = rid
    response = await call_next(request)
    dt = time.time() - t0
    if endpoint.startswith("/api/"):
        REQS.labels(endpoint, str(response.status_code)).inc()
        LAT.labels(endpoint).observe(dt)
        # one line per request: ids and timings only, never the person's history or the prompt
        log.info(json.dumps({"rid": rid, "path": endpoint, "status": response.status_code, "ms": round(dt * 1000)}))
    response.headers["X-Request-Id"] = rid
    return response


# Added after the guard, so it is the outermost layer: the guard's own 413 and 429 replies also carry CORS headers,
# and the browser app can read them instead of reporting a network failure.
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


Domain = Literal["places", "places_live", "shopping"]


class PickIn(BaseModel):
    domain: Domain = "places"
    person: str = Field(min_length=1, max_length=4, pattern=r"^[0-9]+$")
    decision: int = Field(ge=0, le=999)
    setting: Literal["Never ask", "Rarely", "When unsure", "Often", "Always ask"] = DEFAULT_SETTING
    answer: Optional[Literal["yes", "no", "skip"]] = None


class RevealIn(BaseModel):
    domain: Domain = "places"
    person: str = Field(min_length=1, max_length=4, pattern=r"^[0-9]+$")
    decision: int = Field(ge=0, le=999)


class FeedbackIn(BaseModel):
    where: Literal["story", "workspace"]
    item: Optional[str] = Field(default=None, max_length=40, pattern=r"^[a-z0-9-]+$")
    rating: Literal["clear", "unclear"]
    note: Optional[str] = Field(default=None, max_length=NOTE_MAX)


def get_decision(domain, person, idx):
    ds = DOMAINS[domain]["people"].get(person)
    if ds is None:
        raise HTTPException(404, {"error": "unknown_person", "message": "There is no such demo person."})
    if idx >= len(ds):
        raise HTTPException(404, {"error": "no_more_decisions", "message": "That's all the decisions for this person."})
    return ds[idx]


def model_probs(domain, person, idx, decision, rid=None):
    if not DOMAINS[domain]["live"]:
        saved = decision.get("probs") or [c["prob"] for c in decision["candidates"]]
        return list(saved), None, False
    key = (domain, person, idx)
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_S:
        return hit[1], hit[2], True
    if not GATEWAY_URL or not GATEWAY_KEY:
        GW_ERR.labels("not_configured").inc()
        raise HTTPException(503, {"error": "model_unavailable", "message": "Couldn't reach the model."})
    try:
        lp, lat = core.score_options(core.build_prompt(decision), base_url=GATEWAY_URL, api_key=GATEWAY_KEY,
                                     model=MODEL, timeout_s=TIMEOUT_S)
    except core.GatewayError as e:
        GW_ERR.labels(e.kind).inc()
        # one line per gateway failure: the kind and the HTTP status only, never the key or the prompt
        log.warning(json.dumps({"rid": rid, "event": "gateway_error", "kind": e.kind, "detail": e.detail}))
        if e.kind == "auth":
            raise HTTPException(503, {"error": "gateway_auth", "message": "PROXY is not set up correctly."})
        if e.kind == "timeout":
            raise HTTPException(504, {"error": "timeout", "message": "PROXY couldn't finish this request."})
        if e.kind == "busy":
            raise HTTPException(503, {"error": "busy", "message": "The model is busy. Try again in a moment."})
        raise HTTPException(503, {"error": "model_unavailable", "message": "Couldn't reach the model."})
    MODEL_LAT.observe(lat)
    probs = core.softmax(lp, DOMAINS[domain]["card"]["temperature"])
    _cache[key] = (time.time(), probs, lat)
    while len(_cache) > CACHE_MAX:
        _cache.popitem(last=False)
    return probs, lat, False


def reason_of(domain, decision, i):
    c = decision["candidates"][i]
    return c.get("reason") if domain == "shopping" else core.reason_line(c, decision["history"])


def option(domain, decision, i, probs=None):
    c = decision["candidates"][i]
    return {"index": i, "name": c["name"] or c.get("category") or "", "category": c.get("category") or None,
            "reason": reason_of(domain, decision, i)}


def question_of(domain, probs, decision):
    """(gain, question dict, yes indexes) for the best question, or None."""
    if domain == "shopping":
        q = core.best_menu_question(probs, decision.get("menu"))
        if q is None:
            return None
        gain, item, S = q
        kind, value = item["label"].split(":", 1)
        return gain, {"text": item["text"], "category": value, "kind": kind, "yes_idx": S}, S
    q = core.best_question(probs, decision["candidates"])
    if q is None:
        return None
    gain, cat, S = q
    return gain, {"text": core.question_text(cat), "category": cat, "kind": "category", "yes_idx": S}, S


def context(domain, person, idx, d):
    """What the person can see before PROXY picks: the five options and the shown history, with map points for places."""
    geo = DOMAINS[domain]["geo"].get(d["id"], {})
    hp, cp = geo.get("history", []), geo.get("candidates", [])
    options = []
    for i, c in enumerate(d["candidates"]):
        options.append({"index": i, "name": c["name"] or c.get("category") or "", "category": c.get("category") or None,
                        "point": cp[i] if i < len(cp) else None})
    hist = [{"name": h["name"] or h.get("category") or "", "category": h.get("category") or None,
             "point": hp[i] if i < len(hp) else None} for i, h in enumerate(d["history"])]
    return {"options": options, "history": hist[::-1], "history_total": len(d["history"]),
            "history_summary": core.history_summary(d["history"]),
            # the exact text the model scores, so the interface can show what the model reads
            "model_input": core.build_prompt_shopping(d) if domain == "shopping" else core.build_prompt(d)}


@app.get("/api/health")
def health():
    return {"ok": True, "model": MODEL, "gateway_configured": bool(GATEWAY_URL and GATEWAY_KEY),
            "people": {k: len(v["people"]) for k, v in DOMAINS.items()}}


@app.get("/api/config")
def config(domain: Domain = "places"):
    dom = DOMAINS[domain]
    c = dom["card"]
    return {
        "domain": domain, "domains": list(DOMAINS), "live": dom["live"],
        "model": MODEL if dom["live"] else c["model"], "gateway": c["gateway"],
        "map": {"bounds": dom["bounds"], "outline": "data/nyc_boroughs.json"} if dom.get("bounds") else None,
        "people": [{"id": k, "decisions": len(v)} for k, v in dom["people"].items()],
        "settings": [{"label": s["label"], "ask_rate": s["ask_rate"], "accuracy": s["accuracy"],
                      "accuracy_ci": s["accuracy_ci"]} for s in c["settings"]],
        "default_setting": DEFAULT_SETTING,
        "evaluation": {"act_now_accuracy": c["act_now_accuracy"], "act_now_ci": c["act_now_ci"],
                       "always_ask_accuracy": c["always_ask_accuracy"], "always_ask_ci": c["always_ask_ci"],
                       "report_rows": c["split"]["report_rows"], "report_users": c["split"]["report_users"],
                       "options_per_decision": 5, "ece": c["ece_report"], "latency_s": c["latency_s"],
                       "temperature": c["temperature"]},
    }


@app.post("/api/pick")
def pick(body: PickIn, request: Request):
    dom = DOMAINS[body.domain]
    d = get_decision(body.domain, body.person, body.decision)
    probs, lat, cached = model_probs(body.domain, body.person, body.decision, d, request.state.rid)
    setting = dom["settings"][body.setting]
    q = question_of(body.domain, probs, d)
    ask = q is not None and core.should_ask(q[0], setting)
    out = {"request_id": request.state.rid, "domain": body.domain, "live": dom["live"], "person": body.person,
           "decision": body.decision, "n_decisions": len(dom["people"][body.person]),
           "model": MODEL if dom["live"] else dom["card"]["model"], "model_latency_s": lat, "cached": cached}
    out.update(context(body.domain, body.person, body.decision, d))
    if ask and body.answer is None:
        ASKED.labels(body.setting).inc()
        out.update(stage="question", question=q[1], leading=option(body.domain, d, core.ranked(probs)[0]))
        return out
    answered = ask and body.answer in ("yes", "no")
    now = core.after_answer(probs, q[2], body.answer) if answered else probs
    order = core.ranked(now)
    if not order:
        raise HTTPException(422, {"error": "no_options", "message": "There are no places to choose from in this set."})
    conf = now[order[0]]
    bins = dom["card"]["reliability_after_answer"] if answered else dom["card"]["reliability"]
    # after an answer that leaves one option, the held-out record is 100% only because simulated answers are truthful;
    # that says nothing about a real person's answer, so no track record is shown
    tr = None if bins is None or (answered and len(order) == 1) else core.track_record(conf, bins)
    out.update(
        stage="pick",
        question=q[1] if ask else None,
        answer=body.answer if ask else None,
        ranking=[option(body.domain, d, i) for i in order],
        ruled_out=[option(body.domain, d, i) for i in range(len(now)) if now[i] == 0],
        confidence=None if tr is None else {"label": core.confidence_label(tr[0]), "matched_out_of_10": round(tr[0] * 10),
                                            "similar_picks": tr[1]},
        without_answer=option(body.domain, d, core.ranked(probs)[0]) if answered else None,
    )
    return out


@app.post("/api/context")
def decision_context(body: RevealIn):
    """The five options and the person's shown history for one decision, without calling the model."""
    dom = DOMAINS[body.domain]
    d = get_decision(body.domain, body.person, body.decision)
    out = {"domain": body.domain, "live": dom["live"], "person": body.person, "decision": body.decision,
           "n_decisions": len(dom["people"][body.person])}
    out.update(context(body.domain, body.person, body.decision, d))
    return out


@app.post("/api/reveal")
def reveal(body: RevealIn):
    """The option the person actually chose, shown after a choice is made and in the developer view."""
    d = get_decision(body.domain, body.person, body.decision)
    return {"answer_index": d["answer_idx"], "name": option(body.domain, d, d["answer_idx"])["name"]}


@app.post("/api/feedback")
def feedback(body: FeedbackIn, request: Request):
    """Stores one rating, with an optional short note, from the interface. The note is never logged, never shown to
    the model and never returned; the request log keeps only the id, path, status and time."""
    note = " ".join((body.note or "").split())[:NOTE_MAX] or None
    row = {"time": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "rid": request.state.rid, "where": body.where,
           "item": body.item, "rating": body.rating, "note": note}
    with open(FEEDBACK_FILE, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(row) + "\n")
    FEEDBACK.labels(body.where, body.rating).inc()
    return {"ok": True, "request_id": request.state.rid}


@app.get("/metrics")
def metrics():
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)
