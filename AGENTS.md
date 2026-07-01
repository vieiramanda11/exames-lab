# exames-lab monorepo

This repository is a two-app monorepo, following the same layout as the `feature-track` project.
There is **no root workspace manager** — each app is independent, with its own `package.json`
and lockfile, and is installed/run from its own directory.

```
exames-lab/
├── frontend/   # Next.js app ("Blood Exams UI") — see frontend/AGENTS.md
└── backend/    # NestJS + Prisma + Postgres API
```

## Working in `frontend/`

Next.js 16 / React 19. **Read `frontend/AGENTS.md` before editing** — this is a custom Next.js
build with breaking changes from standard conventions.

```bash
cd frontend && pnpm install && pnpm dev   # http://localhost:3000
```

## Working in `backend/`

NestJS 11 + Prisma 7 + PostgreSQL. Package manager: **pnpm**.

```bash
cd backend
pnpm install
docker compose up -d                 # local Postgres on :5432
cp .env.example .env                 # then set DATABASE_URL
pnpm prisma migrate dev              # apply schema + generate client
pnpm dev                             # http://localhost:3001 (Swagger at /api)
```

The backend mirrors feature-track's conventions: one module per domain
(`module` + `controller` + `service` + `dto/` + `entities/`), a shared `BaseCrudService`,
a global `PrismaExceptionFilter`, env validation via `class-validator`, and Swagger docs.
The `src/exam/` module is a placeholder template — copy its shape to build real domains.
