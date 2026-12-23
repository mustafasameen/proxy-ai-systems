# Deployment

PROXY runs locally without a container, so this folder holds no Dockerfile. The API (FastAPI) and the interface (React) run on
one machine, and only the `Places live` tab calls a hosted model (Llama 3.3 70B on HiPerGator, through the UF NaviGator
gateway).

Run commands are in section 3 of `documentation/COURSE_SUBMISSION.md`:

```
cd api && python3 -m uvicorn app:app --port 8787
cd app && npm ci && npm run dev -- --port 5174
```

The API reads two environment variables, `PROXY_GATEWAY_URL` and `PROXY_GATEWAY_KEY`, or an ignored `api/.env` file made from
`api/.env.example`. Without them everything except `Places live` works.

Pinned packages: `api/requirements.txt` (API), `app/package-lock.json` (interface), `hpc/requirements_hpc.txt` (training on
the cluster). Security controls are listed in section 5 of `documentation/COURSE_SUBMISSION.md` and in `api/README.md`.

The Dockerfile in `deployment_monitoring/` belongs to the Module 8 homework on a different model and is not used by PROXY.
