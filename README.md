# PROXY

PROXY is an LLM delegate that chooses for one person. It reads the person's history, picks one of five new options, and asks a yes/no question first when the answer is likely to improve its pick.

[Live demo](https://mustafasameen.github.io/proxy-demo/) · [Report (PDF)](documentation/PROXY_report.pdf) · [Video, 5 min](videos/system_demo.mp4)

Correction to the video: it says the model never saw the 300 test people in training. In fact, 247 of them have earlier check-ins in the training data (see Results).

![PROXY asks one question before it picks](docs/screenshots/02_question.png)

## Results

Each decision is a real visit to a place the person had never been. The four wrong options are matched to the real one on popularity.

| System | Picks that match the person's real choice |
|---|---:|
| Random pick | 20% |
| Llama 3.1 8B, prompted | 34% |
| PROXY, never asks | 50% |
| PROXY, asks on half of the decisions (simulated answers) | 66% |

The test set has 2,502 later decisions of 300 people in New York. Of these people, 247 have earlier check-ins in the training data. A model retrained without any of the 300 scored about the same. The answers to PROXY's questions are simulated from the recorded choice, so the 66% still has to be tested with real users.

## How it works

1. **Read.** PROXY takes the person's last 30 places and five new options.
2. **Score.** Llama 3.1 8B, trained with supervised fine-tuning and then DPO, scores the five options. Temperature scaling brings its confidence close to its accuracy.
3. **Ask.** PROXY asks a yes/no question if the expected gain in accuracy is large enough. The person sets how often it may ask.
4. **Pick.** It picks the top option and shows how often it is right at that confidence.

PROXY also predicts video game purchases, using Amazon Reviews 2023.

## Run it

You need Python 3.12, Node.js and npm. You don't need a GPU or a key: the demo replays saved scores of the fine-tuned model.

```bash
git clone https://github.com/mustafasameen/proxy-ai-systems
cd proxy-ai-systems

# terminal 1: the API
cd api
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python3 -m uvicorn app:app --port 8787

# terminal 2: the interface, from the repository root
cd app
npm ci
npm run dev -- --port 5174
```

Open http://localhost:5174. Use port 5174, because the API refuses browser calls from other ports.

The `Places live` tab calls a hosted Llama 3.3 70B and needs a gateway key in `api/.env` (see `api/.env.example`). Without a key it says the model can't be reached, and everything else still works.

## Tests

```bash
# run each line from the repository root
(cd api && python3 -m pytest -q test_api.py)   # API
(cd app && npm test)                           # interface
pip install -r requirements.txt && python3 -m unittest   # data code
```

## What is in the repository

| Folder | Contents |
|---|---|
| `src/proxy/` | data loading, question building, statistics |
| `hpc/`, `experiments/` | training and scoring scripts |
| `api/` | FastAPI service, with its model cards and tests |
| `app/` | React interface |
| `ops/` | monitor, latency check and failure drill |
| `documentation/` | report, [project notes](documentation/PROJECT_NOTES.md) and [course submission notes](documentation/COURSE_SUBMISSION.md) |

No model weights are stored here. The sample data covers 12 anonymised people per domain ([data notice](app/public/data/NOTICE.md)).

## Limits

- The live tab missed its 2-second target: the slowest 5% of requests took 6.8 seconds or more, and the median was 0.51.
- Recorded choices are a noisy sign of what a person wants. A match means PROXY predicted the choice, not that the person would have approved it.

## Research

PROXY began as my project for EGN 6216 AI Systems at the University of Florida. The research version decides when PROXY can act alone, with a statistical guarantee on how often its choices are wrong, averaged over people.

## License

MIT. See [LICENSE](LICENSE). The data keep their own licenses ([data notice](app/public/data/NOTICE.md)).
