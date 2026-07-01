# exames-lab

A monorepo for the blood-exam tracking app. It contains two independent applications, laid out
the same way as the `feature-track` project (no root workspace manager — each app is installed and
run from its own folder).

```
exames-lab/
├── frontend/   # Next.js 16 / React 19 dashboard ("Blood Exams UI")
└── backend/    # NestJS 11 + Prisma 7 + PostgreSQL API
```

## Frontend

The dashboard that visualizes blood-exam results. Currently loads its data from a static
`public/exams.json` file.

```bash
cd frontend
pnpm install
pnpm dev            # http://localhost:3000
```

> `frontend/` is a customized Next.js build — see `frontend/AGENTS.md` before making changes.

## Backend

A NestJS + Prisma + PostgreSQL service. Ships with a health check, Swagger docs, and one sample
`exam` module demonstrating the project's module-per-domain conventions (a placeholder to be
replaced when the real exam domain is modeled).

```bash
cd backend
pnpm install
docker compose up -d          # start local PostgreSQL on :5432
cp .env.example .env          # then fill in DATABASE_URL
pnpm prisma migrate dev       # create the schema + generate the Prisma client
pnpm seed                     # (optional) insert placeholder rows
pnpm dev                      # http://localhost:3001
```

- API base path: `http://localhost:3001/api/v1`
- Swagger UI: `http://localhost:3001/api`

### Useful backend scripts

| Script | Description |
| --- | --- |
| `pnpm dev` | Run in watch mode |
| `pnpm build` | Production build |
| `pnpm studio` | Open Prisma Studio |
| `pnpm seed` | Seed placeholder data |
| `pnpm test` | Unit tests |
| `pnpm test:e2e` | End-to-end tests |
| `pnpm lint` | Lint & auto-fix |
