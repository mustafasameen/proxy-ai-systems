# Demo video

`system_demo.mp4` is the narrated demo (4 min 52 s, 19 MB). Subtitles are in `system_demo.srt`.

It was recorded on 6 December 2026 from a fresh clone of this repository, with no API key set.

| Time | Part |
|---|---|
| 0:00 | What PROXY does |
| 0:17 | Starting it up: clone, install, then start the API server, the web app and the monitor from a terminal |
| 0:41 | Using it: one question changes the pick, what happens without the question, a confident miss |
| 2:00 | Results on 2,500 held-out decisions |
| 2:44 | How the system fits together |
| 3:13 | Behind the screen: the API log, a health check, the request counters and the monitor |
| 3:35 | Breaking it: a request that is too large (413), a malformed one (422), live mode without a key (the app says it could not reach the model and the monitor raises an alert), and 35 requests in a row (429 after 30, and the app says to wait a minute) |
| 4:13 | What did not work and what comes next |
