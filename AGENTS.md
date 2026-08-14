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
docker compose up -d                 # local Postgres (port from POSTGRES_PORT in .env)
cp .env.example .env                 # then set DATABASE_URL, ANTHROPIC_API_KEY and Auth0 vars
pnpm prisma migrate dev              # apply schema + generate client
pnpm dev                             # http://localhost:3001 (Swagger at /api)
```

Requires an `ANTHROPIC_API_KEY` (PDF extraction runs Claude server-side). The backend mirrors
feature-track's conventions: one module per domain (`module` + `controller` + `service` +
`dto/` + `entities/`), a global `PrismaExceptionFilter`, env validation via `class-validator`,
and Swagger docs. Domains: `extraction` (`POST /uploads` → Claude → parsed reports), `reports`
(read/delete), `users` (`GET/PATCH /users/me`), `auth` (Auth0 JWT strategy + `@Auth()` /
`@GetUser()` decorators), and `anthropic` (SDK wrapper).

## Authentication (Auth0)

Both apps use the same Auth0 tenant as feature-track. All API routes except Swagger require a
Bearer access token (`AUTH0_DOMAIN`/`AUTH0_AUDIENCE` in `backend/.env`); the local `User` row is
created automatically on the first valid request (open signup — no invite gate). Exams belong to
the user who uploaded them; queries are scoped by `userId`. The frontend uses
`@auth0/nextjs-auth0` v4: `src/proxy.ts` guards every route (this Next.js build renamed
`middleware` to `proxy`), `src/lib/auth0.ts` configures the client, and `src/lib/api.ts#apiFetch`
attaches the token to backend calls. First login shows a role-selection onboarding
(patient/doctor + optional CRM, self-declared). The schema already reserves `ShareInvite` and
`ExamAccess` for phase 2 (share-by-link: invited users — doctors or not — can view all of the
owner's exams).
