# Deploy na Azure — backend + frontend (custo zero)

Plano pra colocar os dois apps do exames-lab no ar usando só free tier da Azure.
Contexto: a Vercel (plano Hobby) bloqueia deploy de commits de outros colaboradores
do repo, então o projeto inteiro vai pra Azure.

## Arquitetura alvo

```
┌─────────────────────────────┐      ┌─────────────────────────────┐
│ exames-lab-web              │      │ exames-lab-api              │
│ App Service (Linux, F1)     │─────▶│ App Service (Linux, F1)     │
│ Next.js 16 standalone       │ CORS │ NestJS (node dist/main.js)  │
│ https://…-web.azurewebsites │      │ https://…-api.azurewebsites │
└──────────────┬──────────────┘      └──────────────┬──────────────┘
               │                                    │
        Auth0 (mesmo tenant,                 PostgreSQL
        URLs de prod adicionadas)     (Flexible free 12 meses OU Neon)
```

- **App Service F1 (Free)**: grátis pra sempre — 60 min de CPU/dia, 1 GB RAM,
  1 GB de disco, sem Always On (cold start após inatividade). Um único App
  Service Plan F1 hospeda os dois apps.
- **Banco** — escolher UM:
  - **Opção A — Azure Database for PostgreSQL Flexible Server**: grátis com
    conta free da Azure (750 h/mês de B1ms + 32 GB por **12 meses**). Depois
    disso vira ~US$ 13/mês. Se sua conta free ainda está no período, use essa.
  - **Opção B — Neon (neon.tech, free tier)**: grátis pra sempre, sem firewall
    pra configurar, connection string direto. **Recomendada** se o período free
    da Azure já passou (ou pra não ter surpresa no 13º mês).
- **CI/CD**: GitHub Actions com publish profile — funciona com commits de
  qualquer colaborador.

---

## Parte 0 — Pré-requisitos

- Azure CLI logada: `az login`
- Repo no GitHub com acesso a Settings → Secrets
- Acesso ao dashboard do Auth0 (tenant `dev-nug5gdkpda8t3lyp.us.auth0.com`)
- `ANTHROPIC_API_KEY` real

Variáveis usadas nos comandos (ajuste os nomes — precisam ser únicos globalmente):

```bash
RG=exames-lab-rg
LOC=brazilsouth              # ou eastus2 se algo não estiver disponível
PLAN=exames-lab-plan
API=exames-lab-api           # vira exames-lab-api.azurewebsites.net
WEB=exames-lab-web           # vira exames-lab-web.azurewebsites.net
```

---

## Parte 1 — Banco de dados

### Opção A — Postgres Flexible Server (free 12 meses)

```bash
az group create -n $RG -l $LOC

az postgres flexible-server create \
  -g $RG -n exames-lab-db -l $LOC \
  --tier Burstable --sku-name Standard_B1ms \
  --storage-size 32 \
  --version 16 \
  --admin-user exameslab --admin-password '<senha-forte>' \
  --public-access 0.0.0.0   # permite serviços Azure; seu IP é perguntado no wizard

az postgres flexible-server db create -g $RG -s exames-lab-db -d exameslab
```

`DATABASE_URL` fica:
`postgresql://exameslab:<senha>@exames-lab-db.postgres.database.azure.com:5432/exameslab?sslmode=require`

> ⚠️ No portal, confirme que criou como **Burstable B1ms com ≤ 32 GB** — é o que
> se qualifica pro free tier da conta gratuita.

### Opção B — Neon

1. Criar projeto em neon.tech (região AWS São Paulo se disponível).
2. Copiar a connection string (já vem com `sslmode=require`).

### Migrações (qualquer opção)

Rodar da sua máquina, apontando pro banco de prod:

```bash
cd backend
DATABASE_URL='<url-de-prod>' pnpm prisma migrate deploy
```

(Depois dá pra automatizar no workflow — ver Parte 5.)

---

## Parte 2 — Backend (App Service)

### 2.1 Criar o plano e o app

```bash
az appservice plan create -g $RG -n $PLAN --is-linux --sku F1

az webapp create -g $RG -p $PLAN -n $API --runtime "NODE:22-lts"

az webapp config set -g $RG -n $API --startup-file "node dist/main.js"
```

### 2.2 App settings (env vars)

```bash
az webapp config appsettings set -g $RG -n $API --settings \
  DATABASE_URL='<url-de-prod>' \
  FRONTEND_URL="https://$WEB.azurewebsites.net" \
  AUTH0_DOMAIN='dev-nug5gdkpda8t3lyp.us.auth0.com' \
  AUTH0_AUDIENCE='https://api.exames-lab.com' \
  ANTHROPIC_API_KEY='<sua-chave>' \
  ANTHROPIC_MODEL='claude-opus-4-8' \
  UPLOADS_DIR='/home/uploads' \
  DEFAULT_EXTRACTOR='ai' \
  SCM_DO_BUILD_DURING_DEPLOYMENT=false \
  WEBSITE_RUN_FROM_PACKAGE=0
```

Notas:
- **`PORT` não precisa setar** — o App Service injeta e o `main.ts` já usa
  `process.env.PORT`.
- **`UPLOADS_DIR=/home/uploads`**: no App Service Linux, só `/home` persiste
  entre restarts. F1 tem 1 GB — suficiente pra PDFs de exame por um bom tempo.
- `SCM_DO_BUILD_DURING_DEPLOYMENT=false` porque o build acontece no GitHub
  Actions (deploy já vai compilado).

### 2.3 O que vai no zip de deploy

`dist/` + `node_modules/` + `package.json`. O Prisma 7 com `@prisma/adapter-pg`
não precisa de engine binário, e o client gerado (`src/generated/prisma`) já sai
compilado dentro de `dist/`.

---

## Parte 3 — Frontend (App Service)

### 3.1 Mudança de código necessária (uma linha)

Em `frontend/next.config.ts`, habilitar o build standalone:

```ts
const nextConfig: NextConfig = {
  output: "standalone",
};
```

Isso faz o `next build` gerar `.next/standalone/server.js` — um servidor Node
autocontido, bem menor que subir `node_modules` inteiro.

### 3.2 Criar o app (mesmo plano F1)

```bash
az webapp create -g $RG -p $PLAN -n $WEB --runtime "NODE:22-lts"

az webapp config set -g $RG -n $WEB --startup-file "node server.js"
```

### 3.3 App settings

```bash
az webapp config appsettings set -g $RG -n $WEB --settings \
  AUTH0_SECRET="$(openssl rand -hex 32)" \
  APP_BASE_URL="https://$WEB.azurewebsites.net" \
  AUTH0_DOMAIN='dev-nug5gdkpda8t3lyp.us.auth0.com' \
  AUTH0_CLIENT_ID='<client id do app Auth0>' \
  AUTH0_CLIENT_SECRET='<client secret>' \
  AUTH0_AUDIENCE='https://api.exames-lab.com' \
  SCM_DO_BUILD_DURING_DEPLOYMENT=false
```

> ⚠️ **`NEXT_PUBLIC_API_URL` não é app setting** — variáveis `NEXT_PUBLIC_*`
> são embutidas no bundle **na hora do build**. Ela é definida no workflow do
> GitHub Actions (Parte 5), como
> `https://exames-lab-api.azurewebsites.net/api/v1`.
> Já as `AUTH0_*` acima são lidas em **runtime** pelo proxy/SDK, então ficam
> aqui. Use um `AUTH0_SECRET` novo (não o do `.env.local`).

---

## Parte 4 — Auth0 (URLs de produção)

No dashboard, no app **Regular Web Application** do exames-lab, adicionar às
listas existentes (separado por vírgula, mantendo as de localhost):

- **Allowed Callback URLs**: `https://exames-lab-web.azurewebsites.net/auth/callback`
- **Allowed Logout URLs**: `https://exames-lab-web.azurewebsites.net`
- **Allowed Web Origins**: `https://exames-lab-web.azurewebsites.net`

A API (`https://api.exames-lab.com`) não muda nada — audience é só um
identificador, não precisa existir como domínio.

---

## Parte 5 — GitHub Actions

Baixar os publish profiles e guardar como secrets do repo:

```bash
az webapp deployment list-publishing-profiles -g $RG -n $API --xml   # → secret AZURE_PUBLISH_PROFILE_API
az webapp deployment list-publishing-profiles -g $RG -n $WEB --xml   # → secret AZURE_PUBLISH_PROFILE_WEB
```

Criar também o secret `DATABASE_URL` (pra migração automática).

### `.github/workflows/deploy-backend.yml`

```yaml
name: deploy-backend
on:
  push:
    branches: [main]
    paths: ['backend/**']

jobs:
  deploy:
    runs-on: ubuntu-latest
    defaults: { run: { working-directory: backend } }
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 10 }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm, cache-dependency-path: backend/pnpm-lock.yaml }

      - run: pnpm install --frozen-lockfile
      - run: pnpm prisma generate
      - run: pnpm build
      - run: pnpm test

      # Migração antes do deploy (Neon aceita direto; Flexible Server precisa
      # da regra de firewall "Allow Azure services" OU rode manualmente)
      - run: pnpm prisma migrate deploy
        env: { DATABASE_URL: '${{ secrets.DATABASE_URL }}' }

      - run: pnpm prune --prod   # node_modules só com deps de produção

      - uses: azure/webapps-deploy@v3
        with:
          app-name: exames-lab-api
          publish-profile: ${{ secrets.AZURE_PUBLISH_PROFILE_API }}
          package: backend
```

### `.github/workflows/deploy-frontend.yml`

```yaml
name: deploy-frontend
on:
  push:
    branches: [main]
    paths: ['frontend/**']

jobs:
  deploy:
    runs-on: ubuntu-latest
    defaults: { run: { working-directory: frontend } }
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with: { version: 10 }
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm, cache-dependency-path: frontend/pnpm-lock.yaml }

      - run: pnpm install --frozen-lockfile

      - run: pnpm build
        env:
          NEXT_PUBLIC_API_URL: https://exames-lab-api.azurewebsites.net/api/v1

      # Monta o pacote standalone (server.js + estáticos)
      - run: |
          cp -r .next/static .next/standalone/.next/static
          cp -r public .next/standalone/public

      - uses: azure/webapps-deploy@v3
        with:
          app-name: exames-lab-web
          publish-profile: ${{ secrets.AZURE_PUBLISH_PROFILE_WEB }}
          package: frontend/.next/standalone
```

---

## Parte 6 — Verificação pós-deploy

1. `curl -i https://exames-lab-api.azurewebsites.net/api/v1/reports` → **401**
   (backend no ar e protegido).
2. `https://exames-lab-api.azurewebsites.net/api` → Swagger abre.
3. Abrir `https://exames-lab-web.azurewebsites.net` → redireciona pro login do
   Auth0 → logar → onboarding → dashboard.
4. Subir um PDF e conferir o exame na tela.
5. Logar com o segundo usuário (a outra pessoa do projeto) e confirmar que cada
   um vê só os próprios exames.
6. Logs, se algo falhar:
   `az webapp log tail -g $RG -n $API` (ou `-n $WEB`).

---

## Limites e pegadinhas do free tier

| Item | Impacto |
|---|---|
| **Cold start** (sem Always On no F1) | Primeira request após ~20 min parado demora alguns segundos. Normal. |
| **60 min de CPU/dia por app** | A extração via Claude é I/O (espera a API), consome pouco CPU. Se estourar, o app responde 403 até o dia seguinte. |
| **1 GB de disco** | PDFs em `/home/uploads` contam. Se crescer, migrar pra Azure Blob (tem free tier de 5 GB/12 meses). |
| **Postgres free = 12 meses** (opção A) | Pôr um lembrete pro 11º mês: migrar pra Neon (dump/restore) ou aceitar ~US$ 13/mês. |
| **`NEXT_PUBLIC_*` é build-time** | Mudou a URL da API? Tem que **rebuildar** o frontend, não adianta mudar app setting. |
| **CORS** | O backend só aceita a origin de `FRONTEND_URL`. Se renomear o app web, atualize esse setting na API. |
| **Nomes globais** | `*.azurewebsites.net` é namespace global — se `exames-lab-api` estiver tomado, use um sufixo e ajuste em TODOS os lugares (workflows, FRONTEND_URL, NEXT_PUBLIC_API_URL, Auth0). |

## Alternativa (se o F1 incomodar)

**Azure Container Apps** tem free grant permanente e generoso (180 mil
vCPU-segundos + 2 M requests/mês) com scale-to-zero — aguenta muito mais que o
F1, mas exige Dockerfile pros dois apps e registry (ghcr.io grátis). Se o painel
virar uso diário com mais gente, essa é a migração natural.

## Referências

- [Azure App Service pricing (F1/Free)](https://azure.microsoft.com/en-us/pricing/details/app-service/linux/)
- [Postgres Flexible Server na conta free](https://learn.microsoft.com/en-us/azure/postgresql/configure-maintain/how-to-deploy-on-azure-free-account)
- [Limites de quota do App Service](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits)
