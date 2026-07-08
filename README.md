# exames-lab

A monorepo for the blood-exam tracking app. It contains two independent applications, laid out
the same way as the `feature-track` project (no root workspace manager — each app is installed and
run from its own folder).

```
exames-lab/
├── frontend/   # Next.js 16 / React 19 dashboard ("Blood Exams UI")
└── backend/    # NestJS 11 + Prisma 7 + PostgreSQL API
```

## How it works

You upload a lab-report **PDF** in the dashboard. The backend extracts the structured exam data
(values, reference ranges, panels, dates), saves it to PostgreSQL, and the dashboard reads it back
and renders the trends. No more hand-writing `exams.json`.

**Two extraction methods**, selectable per upload via a toggle in the UI (so you can A/B them):
- **IA (Claude)** — sends the PDF to Anthropic; handles any lab layout and scanned PDFs. Needs an API key.
- **Sem IA (regras)** — a rules-based parser (`pdf2json` + heuristics), fully offline/free. Works on
  *digital* (text) PDFs and is tuned to the specific labs; expect to refine its rules against real PDFs.

## Frontend

```bash
cd frontend
pnpm install
pnpm dev            # http://localhost:3000
```

- Reads exam data from the backend API (`NEXT_PUBLIC_API_URL`, default
  `http://localhost:3001/api/v1`) and lets you upload PDFs.
- Falls back to a locally-cached copy if the API is unreachable.

> `frontend/` is a customized Next.js build — see `frontend/AGENTS.md` before making changes.

## Backend

A NestJS + Prisma + PostgreSQL service. Uploads a PDF, extracts blood-exam reports via Claude,
stores them, and serves them to the dashboard. Swagger docs at `/api`.

```bash
cd backend
pnpm install
docker compose up -d          # start local PostgreSQL on :5432 (POSTGRES_PORT to change)
cp .env.example .env          # then set DATABASE_URL and ANTHROPIC_API_KEY
pnpm prisma migrate dev       # create the schema + generate the Prisma client
pnpm dev                      # http://localhost:3001
```

**Requires an `ANTHROPIC_API_KEY`** in `backend/.env` (get one at https://console.anthropic.com).
The model is configurable via `ANTHROPIC_MODEL` (default `claude-opus-4-8`; set to
`claude-sonnet-4-6` to cut cost). Uploaded PDFs are kept under `UPLOADS_DIR` (default `./uploads`).

- API base path: `http://localhost:3001/api/v1`
- Swagger UI: `http://localhost:3001/api`

### Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/uploads` | Upload one lab PDF (`multipart/form-data`, field `file`; optional `strategy`=`ai`\|`heuristic`) → extracted reports |
| `GET` | `/reports` | List all exam reports (oldest first) |
| `GET` | `/reports/:id` | Get one report |
| `DELETE` | `/reports/:id` | Delete a report and its items |

### Useful backend scripts

| Script | Description |
| --- | --- |
| `pnpm dev` | Run in watch mode |
| `pnpm build` | Production build |
| `pnpm studio` | Open Prisma Studio |
| `pnpm test` | Unit tests |
| `pnpm test:e2e` | End-to-end tests |
| `pnpm lint` | Lint & auto-fix |
