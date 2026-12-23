# Monitoring

The API exposes Prometheus metrics at `GET /metrics`. PROXY does not run Prometheus or Grafana; `ops/monitor.py` reads the
endpoint every 3 seconds and prints an `OK` or `ALERT` line.

```
python3 ops/monitor.py            # API on http://localhost:8787 (the default)
```

Alerts fire when more than 30% of the last 10 or more requests fail, or when the 95th percentile request time is above 2 s.
The signals, thresholds and responses are in section 6 of `documentation/COURSE_SUBMISSION.md`.

Checks that go with the monitor:

- `ops/deployed_checks.py`: functional checks against a running API (and the interface in a headless browser).
- `ops/latency.py`: 20 live Places requests, with the time of each.
- `ops/failure_drill.py`: restarts the API on port 8791 three times (unreachable gateway, bad key, normal settings) while the monitor runs.

The three checks need the gateway key. The Prometheus and Grafana files in `deployment_monitoring/` belong to the Module 8
homework, not to PROXY.
