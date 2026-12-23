# PROXY: predicting a person's next new place from their check-in history

These are the course submission notes for EGN 6216. They were the root README until 2026-12-23. Paths are given from the repository root.

## 1. Project overview

PROXY is the semester project for EGN 6216 AI Systems (University of Florida, Fall 2026). It asks how well an AI system that
acts for a person can predict the choice that person would make. Given a person's earlier check-ins, the system picks the new
venue they visit next from five options; the four wrong options are matched to the answer on popularity. The delegate
interface lets the system ask one yes or no question when the answer is likely to change the pick, and it reports how far the
pick can be trusted. A second domain, Shopping, does the same for video-game purchases (Amazon Reviews 2023).

The repository holds the data code, the API (FastAPI), the interface (React), the operations scripts and the tests. The full
write-up is the report, `documentation/PROXY_report.pdf`.

## 2. Repository contents

The course layout is on the left; the right column is where the item lives in this repository.

| Required item | Where it is |
|---|---|
| `src/` with a `main.py` entry point | Not applicable as named, because the system has two servers and no single script. The Python package is `src/proxy/` (data, question building, statistics); the API entry point is `api/app.py` (`python3 -m uvicorn app:app`); the interface entry point is `app/` (`npm run dev`). See section 3. |
| `src/models/` | Not applicable, because no weights are stored. Places and Shopping replay saved scores of the fine-tuned model, and the `Places live` tab calls a hosted model through a gateway. Training and scoring scripts are in `hpc/` and `experiments/`; the model is named with its revision in `documentation/PROJECT_NOTES.md`. |
| `src/utils/` | `src/proxy/` (config, geo, text matching, paired statistics). |
| `src/data/` sample | `app/public/data/places.json` (105 held-out decisions of 12 people) and `app/public/data/shopping.json` (62 decisions of 12 people), anonymised; see `app/public/data/NOTICE.md`. The full dataset is downloaded by `playground.ipynb`. |
| `requirements.txt` | `api/requirements.txt` (API, pinned), `requirements.txt` (notebook and `src/`, pinned), `hpc/requirements_hpc.txt` (cluster), `app/package-lock.json` (interface). |
| `deployment/` | `deployment/README.md`. Not applicable as a container, because no Dockerfile is used (local hybrid, see section 5). |
| `monitoring/` | `monitoring/README.md`. The monitor is `ops/monitor.py`, which reads the API's `/metrics` endpoint (section 6); `ops/deployed_checks.py`, `ops/latency.py` and `ops/failure_drill.py` are the checks. Prometheus and Grafana are not used for PROXY. |
| `documentation/` | The report (`PROXY_report.pdf`), the course template document, `PROJECT_NOTES.md` (data, model, configuration, question building, decoys) and an index of the other documents. Screenshots are in `docs/`. |
| `videos/` | The narrated demo video (`system_demo.mp4`), its subtitles and a list of its parts. |
| `.gitignore` | `.gitignore` at the root and `app/.gitignore`. |
| not part of PROXY | `deployment_monitoring/` is the Module 8 homework (an Iris classifier in Gradio with Prometheus and Grafana). It is a different model and is not used by PROXY. |

Other folders: `tests/` (tests of `src/proxy/` on a small synthetic release), `api/test_api.py`, `app/src/**/*.test.js(x)`,
`experiments/`, `hpc/`, `proposal/milestone3/` (checks for the Milestone 3 document), `results/module7/` (Module 7 homework
outputs), `docs/` (screenshots and the script that captures them).

## 3. Entry point and how to run

Needs Python 3.12 (tested with 3.12.7), Node.js and npm (tested with Node 22.14.0, npm 10.9.2) and git. No GPU is needed.

```
git clone https://github.com/mustafasameen/proxy-ai-systems
cd proxy-ai-systems

# terminal 1: the API (port 8787)
cd api
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt          # pinned: fastapi 0.141.1, pydantic 2.11.7, uvicorn 0.52.4, prometheus-client 0.14.1, httpx 0.28.1, pytest 7.4.4
python3 -m uvicorn app:app --port 8787

# terminal 2: the interface (port 5174)
cd app
npm ci                                    # exact versions from package-lock.json
npm run dev -- --port 5174                # then open http://localhost:5174
```

Use port 5174. The API allows browser calls only from `http://localhost:5174` and `http://127.0.0.1:5174`, and `npm run dev`
alone starts on port 5173, which the API would refuse.

The gateway key. Only the `Places live` tab calls a model. The API reads `PROXY_GATEWAY_URL` and `PROXY_GATEWAY_KEY` from the
environment, or from an ignored file `api/.env` (copy `api/.env.example` to `api/.env` and fill in the two names; the file is
listed in `.gitignore` and must never be committed). The key is a UF NaviGator key, which only the author holds. An instructor
without a key can still run everything else.

What works without a key (checked in the clean-clone test of 2026-12-06):

- the four guided replays on the front page (a question that helps, no question, an honest miss, a shopping pick);
- the Places tab, which replays saved scores of the fine-tuned 8B model;
- the Shopping tab, which replays saved scores;
- `/api/health`, `/api/config`, `/api/context`, `/api/reveal`, `/metrics`.

Without a key the `Places live` tab answers 503 with "Couldn't reach the model." and `/api/health` shows
`"gateway_configured": false`.

Tests and build:

```
cd api && python3 -m pytest -q test_api.py        # 41 passed, 2 skipped
cd app && npm test                                 # 115 tests
cd app && npm run build                            # writes app/dist/
python3 -m unittest                                # 44 tests of src/proxy on a synthetic release (needs requirements.txt at the root)
```


Sample data only. The full check-in file is not stored here; `playground.ipynb` downloads it and checks its SHA-256. No model
weights are stored; Llama-3.1-8B-Instruct is gated on Hugging Face and loaded by name and revision on the cluster.

## 4. Demo video

The narrated demo (4 min 52 s) is [`videos/system_demo.mp4`](../videos/system_demo.mp4), with subtitles in `videos/system_demo.srt`.
It starts the system from a terminal, runs real picks, shows the log and the monitor, then breaks it with bad input.
`videos/README.md` lists the parts with their start times.

## 5. Deployment

PROXY runs locally in a hybrid arrangement: the API and the interface on the author's laptop, with the `Places live` tab
calling the Llama 3.3 70B model on HiPerGator through the UF NaviGator gateway. A laptop service avoids hosting costs and a
public endpoint nobody would watch.

- Container: not applicable, because no Dockerfile or compose file is used for PROXY. (The Dockerfile in `deployment_monitoring/`
  belongs to the Module 8 homework on a different model.)
- Continuous integration: not applicable, because none is used.
- Packages: the API pins its packages in `api/requirements.txt`; the interface pins them in `app/package-lock.json`; the cluster
  stack is pinned in `hpc/requirements_hpc.txt`.

Security controls (from the report, "Deployment and Security"):

- There is no login. Each client is limited to 30 requests a minute (answered with 429), and browsers are admitted only from the configured origins.
- The gateway key is read from an ignored file or the environment. No endpoint returns it, a test checks this, and the log line for a refused key holds the error kind and status only. An environment variable keeps the key out of the repository; it does not protect it from someone who can read the machine.
- The pick endpoints accept no free text: a request names a domain, a demo person of one to four digits, a decision number and a setting from a fixed list.
- The one free-text field is the feedback note, at most 280 characters. It is written to `api/feedback.jsonl` (ignored by git), never logged and never put in a prompt.
- A request body over 2,048 bytes is refused with 413.
- The log holds a request id, path, status and time, and no history, prompt or answer.
- A production service would need authentication, TLS, per-user limits, a secret manager and a dependency scan.

## 6. Monitoring

The API exposes Prometheus metrics at `GET /metrics`. Prometheus and Grafana are not used for PROXY; `ops/monitor.py` reads
the endpoint every 3 seconds, looks at the last 10 requests, ignores requests older than 60 seconds and does not alert below 10
requests.

Run it with the API on port 8787 (the default URL):

```
python3 ops/monitor.py
```

It prints a timestamped `OK` or `ALERT` line. Options: `--interval`, `--window`, `--min-sample`, `--max-error-share`,
`--max-p95`, `--max-age`, `--duration`.

| Signal (metric) | What it tells you | Act when | Response |
|---|---|---|---|
| Error share (`proxy_requests_total`, status 500 or above) | the gateway or the API is failing | more than 30% of the last 10 or more requests (alert rule) | check the key and the gateway; use the replays |
| 95th percentile request time (`proxy_request_seconds`) | the wait a person sees | above 2 s over the window (alert rule) | read the gateway time in the log; report the miss |
| Gateway error kind (`proxy_gateway_errors_total`) | why model calls fail | any auth error (counted, no alert rule) | replace the key, restart the API |
| Ask share per setting (`proxy_questions_total`) | whether the ask rule behaves as measured | more than 10 points from the model card on 100 or more requests (counted; proposed, not tuned) | refit the temperature and thresholds |
| Calibration error on new labelled decisions | whether the confidence is still honest | above 0.06 (planned only, not implemented) | refit, or fall back to the fine-tuned model |

`proxy_model_seconds` (gateway call time) and `proxy_feedback_total` (ratings from the interface feedback box) are also counted
without a rule. Only the first two signals raise an alert. The monitor sends no message to anyone, and no monitoring ran over
days; it was tested in one failure drill on 2026-11-16 (`ops/failure_drill.py`).

Checks that go with it: `ops/deployed_checks.py` (15 functional checks), `ops/latency.py` (20 live Places requests), and
`ops/failure_drill.py` (unreachable gateway and bad key). These were written for the author's machine and need the gateway
key, so an instructor without a key can run the monitor but not these three.

## 7. Documentation links

- Report (PDF): `documentation/PROXY_report.pdf`.
- Course template document: `documentation/AI_Systems_Semester_Project_Master_Template.docx`.
- Data, model, configuration, question building and decoys: `documentation/PROJECT_NOTES.md`.
- `api/README.md`: request flow, endpoints, error codes, security controls, tests.
- `app/README.md` and `app/DESIGN_SPEC.md`: the interface.
- `docs/`: screenshots of the interface and the script that captures them.
- `app/public/data/NOTICE.md`: what is in the public sample and how people are anonymised.
- `deployment_monitoring/README.md`: Module 8 homework (not PROXY).

## 8. Version-control practices

- `main` has 45 commits (2026-10-05 to 2026-12-06), all by the author under two spellings of one name and one e-mail.
- Work was done on short feature branches (for example `m5-live`, `m6-fixes`, `story-mode`) and merged into `main`; the log shows 8 merge commits. Only `main` and `m5-live` exist on GitHub.
- Commit messages are short and lowercase and say what changed (for example "fix error replies, pick wording and settings after pilots and deployed checks").
- Generated data, caches, `.env` and the feedback file are ignored. The public sample files are the only JSON files un-ignored.
- Who helped where: AI coding assistants helped with code and reviews; the author reviewed and ran everything.

## 9. Omissions

- `src/main.py`: not applicable, because the project has an API server and a web app instead of one script; see section 3.
- `src/models/`: not applicable, because no model weights are stored in the repository (hosted model and saved scores).
- `deployment/Dockerfile`: not applicable, because PROXY runs locally without a container; the Dockerfile in `deployment_monitoring/` is the Module 8 homework.
- Prometheus and Grafana for PROXY: not applicable, because the API's `/metrics` endpoint is read by `ops/monitor.py` and no dashboard was built.
- Continuous integration: not applicable, because none is used.
- Full dataset and model weights: not applicable, because they are large and gated; the notebook downloads the data and checks the checksum.
- Authentication, TLS and a hosted deployment: not applicable, because the system is a local prototype.
- Real user feedback and an automated check of the interface in a browser: not applicable, because no study with people took place and the browser flow script needs a local Playwright install.
