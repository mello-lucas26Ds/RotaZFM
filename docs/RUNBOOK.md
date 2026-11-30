# Runbook — RotaZFM

## Produção publicada

- Dashboard e rotas serverless: <https://rotazfm-dashboard.vercel.app/>
- Projeto Vercel: `rotazfm-dashboard`, repositório `mello-lucas26Ds/RotaZFM`, root directory `apps/dashboard`.
- Deploy production usa Next.js 15 no workspace `@rotazfm/dashboard`; as rotas `/api/v1/viabilidade`, `/api/v1/fontes` e `/api/v1/noticias` executam o motor real com catálogo/fixtures embutidos.
- A página é pública; as chamadas `/api/v1/*` exigem Bearer token quando `DASHBOARD_AUTH_TOKEN` está configurado. `DASHBOARD_AUTH_TOKEN` e `IAV_MCP_API_KEYS` ficam como variáveis sensíveis da Vercel, nunca no repositório.
- Rollback: na Vercel, abrir o projeto `rotazfm-dashboard`, selecionar o deployment production anterior e usar **Redeploy/Promote**. Também é possível reverter o merge em `main` e aguardar novo deploy.
- Checklist de demo: abrir a URL, informar o token, consultar 10.000 kg de carga seca para o dia seguinte, alternar mapa 3D/heatmap, verificar 2 rotas, 5/13 fontes, badge IAV PARCIAL, evidências/fontes e radar de notícias.


## Pré-requisitos

- Node.js >= 20 via `nvm`.
- Dependências instaladas com `npm install` na raiz do monorepo.

## Comandos de verificação

```bash
npm run lint
npm run test
npm run build
npm run load:local       # 10 chamadas simultâneas em POST /v1/viabilidade
npm run scenarios:run    # matriz C01–C20; relatório em test-results/e2e-scenarios.json
npm run sources:probe    # probe externo opt-in; saída deve ser redirecionada para docs/source-probes/
```

Estado em 24/11/2026: lint/test/build passam; `load:local` passou 10/10; `scenarios:run` passou 20/20; E2E de browser validou `EMPTY_STATE`; detalhes em `docs/VALIDATION.md` seções 7–9.

## Subir serviços locais

API (porta padrão 3001):

```bash
IAV_MCP_API_KEYS=troque-esta-chave npm run start --workspace @rotazfm/api
```

MCP (porta padrão 3002):

```bash
IAV_MCP_API_KEYS=troque-esta-chave npm run start --workspace @rotazfm/mcp
```

Dashboard (use porta diferente quando MCP estiver no ar; padrão do dashboard é 3002):

```bash
ROTAZFM_API_URL=http://127.0.0.1:3001 DASHBOARD_PORT=3003 npm run start --workspace @rotazfm/dashboard
```

Variáveis relevantes:

- `IAV_MCP_API_KEYS`: chaves Bearer aceitas pela API e pelo MCP; o dashboard reutiliza a primeira chave para o proxy server-side.
- `DASHBOARD_AUTH_TOKEN`: Bearer token opcional que protege `/api/*` do dashboard; sem a variável, o proxy fica aberto apenas para uso local. Os assets estáticos ficam públicos e o front pede o token em memória quando a API responde `DASHBOARD_UNAUTHORIZED`.
- `IAV_WEIGHTS_JSON`: override JSON opcional para experimentos de sensibilidade dos pesos do IAV; API e MCP leem a mesma variável e o `rule_version` ganha fingerprint quando os pesos mudam.
- `FIRECRAWL_API_KEY`: opcional para descoberta/filtro de notícias; sem ela, o sistema usa fixtures e declara fonte indisponível.
- `API_PORT`/`PORT` e `HOST`: escuta da API.
- `MCP_PORT`/`PORT` e `HOST`: escuta do MCP.
- `DASHBOARD_PORT`/`PORT` e `HOST`: escuta do dashboard.
- `ROTAZFM_API_URL`: URL base da API usada pelo proxy do dashboard.

## Endpoints

- API: `POST /v1/viabilidade`, `GET /v1/fontes`, `GET /v1/noticias`.
- MCP: `POST /mcp` com JSON-RPC `initialize`, `tools/list` e `tools/call consultar_viabilidade`.
- Dashboard: `GET /` e proxy `/api/v1/*` para a API.

## Segurança operacional

- API e MCP exigem `Authorization: Bearer <chave>`; rate limit de 60 requisições/minuto por chave e corpo limitado a 64 KiB.
- O dashboard deixa assets estáticos públicos e protege `/api/*` com `DASHBOARD_AUTH_TOKEN` quando configurado; o token fica apenas em memória no navegador e a chave da API continua injetada somente no proxy server-side.
- Não versionar `.env`, tokens ou chaves; em produção, usar variáveis de ambiente do provedor.
- O probe de fontes não persiste payload bruto; grava apenas status, content-type, bytes, SHA-256, duração e parseabilidade/fallback.
- Persistência atual é stateless/em memória com fixtures; PostgreSQL está adiado formalmente em `DEC-023`.

## Limitações conhecidas da Etapa 6

- Matriz C01–C20 está fechada em 20/20; E2E de browser do `EMPTY_STATE` foi validado via Playwright.
- DNIT PNCT/ICM deram timeout/`FETCH_ERROR` a partir da VM; fixtures/fallback permanecem e o probe registra warning por fonte.
- Pesos do IAV são injetáveis por `IAV_WEIGHTS_JSON` na API/MCP e documentados em `docs/pesos.md`; não há runner dedicado de sensibilidade neste PR.
- Nível do rio usa boletim ANA gov.br/PDF via `scripts/extract-ana-boletim.py`; não há credencial ANA.

## Produção exige DASHBOARD_AUTH_TOKEN

Em produção (`NODE_ENV=production` ou `VERCEL_ENV=production`), se nenhum token estiver configurado (`DASHBOARD_AUTH_TOKEN`, `IAV_MCP_API_KEYS` e `DASHBOARD_DEMO_TOKENS` todos vazios), as rotas `/api/v1/*` recusam requests com `503 DASHBOARD_MISCONFIGURED` — fail-open existe apenas em desenvolvimento local, com aviso no log. Confirmar na Vercel que `DASHBOARD_AUTH_TOKEN` está setada para Production antes de qualquer deploy.

## Chave pública de demo

`sk_tester_osboitata2911` é uma credencial pública de demonstração (documentada no README), configurada via env var `DASHBOARD_DEMO_TOKENS` na Vercel — nunca hardcoded. Ela só libera leitura/consulta (`/api/v1/viabilidade`, `/api/v1/fontes`, `/api/v1/noticias`); não existem endpoints de escrita, admin ou ingestão expostos. Rate limit de 60 req/min por chave/IP aplica-se a ela como a qualquer token.

**Como revogar após o hackathon:** remover o valor da env var `DASHBOARD_DEMO_TOKENS` (e/ou `DASHBOARD_AUTH_TOKEN`/`IAV_MCP_API_KEYS` onde também estiver) no painel da Vercel → Deployments → Redeploy. Sem redeploy o valor antigo continua ativo no build anterior.

## Rate limit do dashboard — limitação serverless

O rate limit de 60 req/min por token/IP nas rotas `/api/v1/*` é em memória por instância serverless. Na Vercel, requisições são distribuídas entre múltiplos isolados, então o limite é best-effort: protege contra abuso simples vindo de uma mesma instância, mas não é um limite distribuído rigoroso. Para limite estrito seria necessário store externo (ex.: Upstash) — fora do escopo do MVP, registrado como limitação conhecida.
