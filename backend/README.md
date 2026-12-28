# Backend

The API routes in `api/` are Vercel serverless functions. Configure the
`GEMINI_API_KEY` environment variable in the Vercel project that serves the API.
The key must remain server-side and must never be added to frontend files.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Reports the default model and whether the server Gemini key is configured |
| `POST` | `/api/ai/ask` | Accepts `{ "prompt", "model", "context" }`; returns `{ "text" }` for AI-mode synthesis |
| `POST` | `/api/assistant/chat` | Accepts `{ "message", "context" }`; returns `{ "reply" }` for Bio-Assistant |
| `POST` | `/api/vision/identify` | Accepts image data and a subject hint; returns identification details |

All Gemini-backed routes use `gemini-3.5-flash-lite`. API routes accept CORS
preflight requests for the separately hosted frontend.
