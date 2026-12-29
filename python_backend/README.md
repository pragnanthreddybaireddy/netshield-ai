# NetShield AI — Python Backend (FastAPI + SQLite)

Standalone Python backend mirroring the full NetShield AI autonomous agent:
- **5 Knowledge Base Rules (`R1`–`R5`)** with Forward & Backward Chaining
- **State-Space Planning** using Uniform Cost Search (UCS) and A\*
- **Constraint Satisfaction (CSP)** policy checks (`C1`–`C3`)
- **Frame Representation** (`SecurityIncidentFrame`)
- **Bayesian Threat Risk %** (`P(Threat | Evidence)`)
- **Location-aware** login & export monitoring (`sourceGeoId`)

## Where Your Data Is Stored
Everything is stored directly inside this `python_backend/` folder:
- `netshield.db` — SQLite database (`events`, `blocked_ips`, `console_logs`, `meta` tables)
- `events_log.json` — readable JSON mirror updated automatically on every event, block, unblock, or reset

Open `events_log.json` in VS Code (or open `netshield.db` in DB Browser for SQLite / VS Code SQLite Viewer) to show stored data.

## Run Locally
```bash
cd python_backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Interactive API docs will be available at `http://localhost:8000/docs`.

## Connect the Frontend to Python (Optional)
In `vite.config.ts`, proxy `/api` requests to the Python server:
```ts
server: {
  proxy: {
    '/api': 'http://localhost:8000',
  },
}
```
Then run `npm run dev` in the project root while `uvicorn` runs on port `8000`.
