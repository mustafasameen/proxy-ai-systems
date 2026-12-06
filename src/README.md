# src

`src/proxy/` is the Python package: data loading, the per-user split, the five-option questions, their prompts, and paired
per-user statistics. Its defaults come from `src/proxy/config.py`.

There is no `main.py`, because the system has two servers instead of one script. The API entry point is `../api/app.py`
(`python3 -m uvicorn app:app --port 8787` from `api/`), and the interface entry point is `../app/` (`npm run dev -- --port 5174`).
Model weights are not stored; helpers live in `src/proxy/`.
