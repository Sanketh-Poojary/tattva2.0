# Backend

This repository currently contains no backend implementation. The frontend can
use a backend hosted on the same origin, but it also supports running without
one.

The frontend expects these optional endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Reports `defaultModel` and `hasServerGeminiKey` |
| `POST` | `/api/ai/ask` | Accepts `{ "prompt", "model", "context" }`; returns `{ "text" }` |
| `POST` | `/api/vision/identify` | Accepts `{ "image", "subject", "model" }`; returns `found` and, when found, organism details |

Provider credentials must remain on the server and must not be added to
frontend files.
