# TESTS.md — registro auditável de testes do RotaZFM

Formato obrigatório por entrada: ID, data/ambiente, comando, esperado vs obtido, veredito. Falhas corrigidas mantêm as duas execuções (FAIL → PASS).

## Suítes automatizadas (como rodar)

- `npm test --workspace @rotazfm/domain` — 28 testes do motor IAV.
- `npm test --workspace @rotazfm/ingestion` — 34 testes de ingestão real.
- `npm test --workspace @rotazfm/contracts` — 8 testes de contrato.
- `npm test --workspace @rotazfm/api` — 9 testes de API.
- `npm test --workspace @rotazfm/dashboard` — 5 testes de proxy/auth + 6 testes de lógica de UI (`ui-logic.test.js`, via tsx).
- `node scripts/run-scenarios.mjs` — runner C01–C20 end-to-end.

---

## Execuções de 30/11/2026

### UNIT-DOMAIN-01 — motor IAV completo
- Data/ambiente: 30/11/2026 18:00, local (Node 24, ubuntu VM)
- Comando: `npm test --workspace @rotazfm/domain`
- Esperado: 28/28 passando, incluindo fallback de boletim do rio e pesos renormais por modal
- Obtido: 28/28 PASS, 0 falhas
- Veredito: **PASS**

### UNIT-INGEST-01 — ingestão, PBTC e rio
- Data/ambiente: 30/11/2026 18:00, local
- Comando: `npm test --workspace @rotazfm/ingestion`
- Esperado: 34/34 — matriz PBTC exaustiva (12/14/16/17/18/20/23/25 mil kg × nov–mai vs jun–out), rio em sábado/domingo/segunda/02-12 nunca FORA_DE_VIGENCIA havendo boletim, paridade do trecho compartilhado
- Obtido: 34/34 PASS. Casos-chave: 17t passa no limite exato; 18t bloqueia só nov–mai; 25t bloqueia nas duas janelas; excedente pondera score de restrição
- Veredito: **PASS**

### UNIT-CONTRACTS-01 — validação de contrato
- Data/ambiente: 30/11/2026 18:00, local
- Comando: `npm test --workspace @rotazfm/contracts`
- Esperado: 8/8 — peso fora da faixa, data malformada e tipo inválido rejeitados
- Obtido: 8/8 PASS
- Veredito: **PASS**

### UNIT-API-01 — API serverless
- Data/ambiente: 30/11/2026 18:00, local
- Comando: `npm test --workspace @rotazfm/api`
- Esperado: 9/9 com assertivas estruturais honestas (sem fixture rígida de mundo vazio)
- Obtido: 9/9 PASS
- Veredito: **PASS** (histórico: FAIL → PASS — a suíte antiga esperava catálogo fixo `2026-11-23` e todo mundo NAO_AVALIAVEL, quebrada desde a malha real; corrigida no commit `f619b3c`)

### UNIT-DASH-01 — proxy, auth e lógica de UI
- Data/ambiente: 30/11/2026 18:00, local
- Comando: `npm test --workspace @rotazfm/dashboard`
- Esperado: 11/11 — prova do `—` (percentil vira IAV parcial), radar estrito por dia, frescor do rio, heatmap só em gargalos, guarda estático de reatividade (inputs não disparam fetch)
- Obtido: 11/11 PASS
- Veredito: **PASS**

### E2E-C01C20 — runner de cenários
- Data/ambiente: 30/11/2026 18:05, local
- Comando: `node scripts/run-scenarios.mjs`
- Esperado: 20/20
- Obtido: 20/20 PASS, relatório em `test-results/e2e-scenarios.json`
- Veredito: **PASS** (histórico: C02 FAIL → PASS — a regra nova de excedente ponderando a restrição mudou o IAV esperado de 58 para 57.428571; expectativa do cenário atualizada no commit `e02aaa2`, conforme spec)

### SEC-GITLEAKS-01 — scan de segredos no histórico
- Data/ambiente: 30/11/2026 18:07, local (gitleaks 8.24.3)
- Comando: `gitleaks detect --config .gitleaks.toml`
- Esperado: zero vazamentos em todo o histórico
- Obtido: 108 commits escaneados, ~6 MB, "no leaks found". Única exceção documentada: chave demo pública intencional
- Veredito: **PASS**

### SEC-AUTH-01 — API sem token recusa
- Data/ambiente: 30/11/2026 18:10, produção (https://rotazfm-dashboard.vercel.app)
- Comando: `curl -X POST /api/v1/viabilidade` sem header Authorization, payload válido
- Esperado: 401
- Obtido: HTTP 401
- Veredito: **PASS**

### SEC-AUTH-02 — chave demo autentica
- Data/ambiente: 30/11/2026 18:10, produção
- Comando: mesmo POST com `Authorization: Bearer sk_tester_osboitata2911`, origem MANAUS destino SAO_PAULO, 25.000 kg, 02/12/2026
- Esperado: 200 com snapshot real
- Obtido: HTTP 200, payload com `rule_version iav-mvp-2026-11-23-r2`, rotas avaliadas, bloqueio PBTC na BR-319
- Veredito: **PASS**

### SEC-AUTH-03 — origem/destino fora do catálogo
- Data/ambiente: 30/11/2026 18:10, produção
- Comando: POST com origem "Manaus" (fora do id canônico MANAUS)
- Esperado: 404 ROUTE_NOT_FOUND
- Obtido: HTTP 404 `{"error":{"code":"ROUTE_NOT_FOUND"}}`
- Veredito: **PASS**

### SEC-INPUT-01 — peso inválido rejeitado
- Data/ambiente: 30/11/2026 18:10, produção
- Comando: POST com `peso_bruto_total_kg: -5`
- Esperado: 400 com detalhe do campo
- Obtido: HTTP 400 `OUT_OF_RANGE: carga.peso_bruto_total_kg deve ser inteiro entre 1 e 60000`
- Veredito: **PASS**

### SEC-INPUT-02 — data malformada rejeitada
- Data/ambiente: 30/11/2026 18:10, produção
- Comando: POST com `data_embarque: "not-a-date"`
- Esperado: 400
- Obtido: HTTP 400
- Veredito: **PASS**

### SEC-INPUT-03 — tipo de carga arbitrário rejeitado
- Data/ambiente: 30/11/2026 18:10, produção
- Comando: POST com `tipo: "EXPLOSIVOS"`
- Esperado: 400 (whitelist SECA/CONTEINERIZADA)
- Obtido: HTTP 400
- Veredito: **PASS**

### SEC-HEADERS-01 — headers de segurança ativos
- Data/ambiente: 30/11/2026 18:12, produção
- Comando: `curl -sI https://rotazfm-dashboard.vercel.app/`
- Esperado: 5 headers presentes
- Obtido: `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: strict-origin-when-cross-origin`, `permissions-policy: camera=(), microphone=(), geolocation=()`, `strict-transport-security: max-age=63072000; includeSubDomains`
- Veredito: **PASS**

### SEC-RATE-01 — rate limit do dashboard
- Data/ambiente: 30/11/2026 18:14, produção
- Comando: 70 requests sequenciais autenticadas ao endpoint de viabilidade
- Esperado: 429 após estourar 60/min na mesma instância
- Obtido: 59× HTTP 200 seguidos de 11× HTTP 429. Limitação conhecida: em memória por instância serverless (best-effort, documentada no RUNBOOK)
- Veredito: **PASS**

### E2E-PROD-01 — fluxo completo login + consulta em produção
- Data/ambiente: 30/11/2026 18:19, produção via browser (playwright CDP)
- Passo: login com chave demo → peso 10.000 kg → Consultar
- Esperado: cards com percentis, selo IAV parcial, boletim ANA 27/11 com ressalva, PBTC por trecho
- Obtido: screenshot evidência — 48%/42% com "IAV parcial", "Boletim ANA de 27/11 — último disponível (há 3 dias)", recomendação BR-319 com 10t (passa na janela 17t)
- Veredito: **PASS**

### E2E-PROD-02 — vídeo PoC 26s em produção
- Data/ambiente: 30/11/2026 18:55, produção, gravação x11grab 25fps
- Passo: peso 12.000 → 25.000 sem recalcular (KPIs "aguardando consulta" estáveis) → Consultar → scroll por tabela/evidências → sidebar
- Esperado: trava do Consultar visível, bloqueio duro BR-319 com 25t, Santarém recomendada (Indicação 42% verde vs 3% vermelho), mapa com vencedora em ciano
- Obtido: `docs/assets/poc.mp4` (26s, H.264, 1920x1440) — todos os quadros verificados
- Veredito: **PASS**

---

## Provas implementadas na correção final (suítes permanentes)

- **Prova do `—`**: `displayScoreValue(null, 48)` retorna "48%" com selo parcial, nunca `—`; `—` só quando nem percentil existe; badge da tabela é verde na maior indicação.
- **Prova do rio**: 28/11 (sábado), 29/11 (domingo), 30/11 (segunda antes do boletim) e 02/12 (futuro) retornam o boletim de 27/11 com `vigencia_fallback` e score — nunca `FORA_DE_VIGENCIA` havendo boletim no histórico. Badge de frescor: ≤24h verde / 24–72h âmbar / >72h vermelho.
- **PBTC exaustivo**: matriz 12/14/16/17/18/20/23/25 mil kg × nov–mai vs jun–out — 17t passa no limite exato, 18t bloqueia só em nov–mai, 23t passa em jun–out, 25t bloqueia nas duas janelas. Excedente pondera: score de restrição cai proporcionalmente ao excesso.
- **Reatividade**: guarda estático — nenhum `onChange`/`useEffect` dispara fetch de viabilidade; `/api/v1/viabilidade` é chamado exatamente uma vez, dentro de `consultar`.
- **Mapa**: `bottleneckPoints` — trecho bloqueado gera calor só na posição do gargalo; snapshot sadio produz zero pontos.
- **Notícias**: `filterTodayNews` — só itens do dia passam; dia vazio é honesto.

## Histórico (29/11/2026)

- ingestion: simulação PBTC 12k/14k/20k/25k kg × janelas sazonais; paridade Cuiabá→SP; baseline federal com precedência.
- Cobertura manual/E2E validada em produção: login por token, consulta com 50.000 kg, bloqueio PBTC 17t na BR-319, baseline federal 57t nos demais, mapa GeoJSON Santarém/BR-163.

---

## Bateria MCP Cloudflare (30/11/2026) — URL pública https://rotazfm-mcp.rotazfm.workers.dev/mcp

### MCP-AUTH-01 — 401 sem Bearer
- Data/ambiente: 30/11/2026 19:05, Cloudflare URL pública
- Comando: `curl -X POST .../mcp` com envelope `initialize`, sem header Authorization
- Esperado: 401 | Obtido: HTTP 401
- Veredito: **PASS**

### MCP-AUTH-02 — 401 com key inválida
- Data/ambiente: 30/11/2026 19:05, Cloudflare URL pública
- Comando: mesmo envelope com `Bearer wrong-key`
- Esperado: 401 | Obtido: HTTP 401
- Veredito: **PASS**

### MCP-AUTH-03 — 200 com chave demo
- Data/ambiente: 30/11/2026 19:05, Cloudflare URL pública
- Comando: `initialize` com `Bearer sk_tester_osboitata2911`
- Esperado: 200 com protocolVersion e serverInfo
- Obtido: HTTP 200 `{"protocolVersion":"2025-06-18","serverInfo":{"name":"rotazfm-mcp","version":"1.0.0-cloudflare"}}`
- Veredito: **PASS**

### MCP-TOOLS-01 — tools/list expõe consultar_viabilidade
- Data/ambiente: 30/11/2026 19:05, Cloudflare URL pública
- Comando: `tools/list` autenticado
- Esperado: schema completo da tool | Obtido: `['consultar_viabilidade']` com inputSchema IavQuery
- Veredito: **PASS**

### MCP-ERR-01/02/03 — erros de protocolo
- Data/ambiente: 30/11/2026 19:05, Cloudflare URL pública
- Comandos: método desconhecido `foo/bar`; tool desconhecida `nope`; params inválidos (data "bad", tipo "X", peso -1)
- Esperado: -32601 / -32601 / -32602 | Obtido: -32601 / -32601 / -32602 com 3 detalhes de validação
- Veredito: **PASS**

### MCP-PBTC-01 — 12.000 kg passa nas duas rotas
- Data/ambiente: 30/11/2026 19:06, Cloudflare URL pública, embarque 01/12 (janela nov–mai, 17t)
- Comando: `tools/call consultar_viabilidade` com 12.000 kg
- Esperado: zero bloqueios PBTC | Obtido: blockers=0 nas duas rotas
- Veredito: **PASS**

### MCP-PBTC-02 — 20.000 kg bloqueia BR-319 em nov–mai
- Data/ambiente: 30/11/2026 19:06, mesma janela
- Comando: idem com 20.000 kg
- Esperado: bloqueio na BR-319, rota fluvial sem bloqueio | Obtido: rota-1 NAO_VIAVEL com 1 blocker (PESO excede 17t), rota-2 sem bloqueio
- Veredito: **PASS**. Nota de cobertura: a janela jun–out não é consultável em produção porque o contrato limita embarque a hoje+4 dias; o caso 20t jun–out passa está provado na matriz unitária exaustiva (UNIT-INGEST-01)

### MCP-PBTC-03 — 25.000 kg bloqueia BR-319
- Data/ambiente: 30/11/2026 19:06, mesma janela
- Esperado: bloqueio independente da janela | Obtido: rota-1 NAO_VIAVEL com blocker
- Veredito: **PASS**

### MCP-CONSISTENCY-01 — proxy fiel à API Vercel
- Data/ambiente: 30/11/2026 19:07, Cloudflare vs Vercel direto
- Comando: mesma query (25.000 kg, 01/12) via MCP e via POST direto na Vercel
- Esperado: respostas idênticas | Obtido: byte-a-byte idênticas — 183.934 bytes, `identical: True`
- Veredito: **PASS**

### MCP-RATE-01 — 429 no estouro de 60/min
- Data/ambiente: 30/11/2026 19:10, Cloudflare URL pública
- Comando: 71 requests `ping` sequenciais na mesma chave
- Esperado: 429 a partir da 61ª na janela | Obtido: 59× HTTP 200 + sanity 1×200 = 60 na janela, depois 11× HTTP 429 com `retry-after`
- Veredito: **PASS** (histórico: FAIL → PASS — primeira versão em memória por isolado retornou 70×200; corrigido com Durable Object de contagem global no deploy `33091e97`, reexecutado com PASS)

### MCP-INSPECTOR-01 — MCP Inspector oficial na URL pública
- Data/ambiente: 30/11/2026 19:13, inspector CLI (@modelcontextprotocol/inspector) contra a URL pública
- Comando: `--cli <url> --transport http --header "Authorization: Bearer sk_tester_osboitata2911" --method tools/list` e `--method tools/call`
- Esperado: handshake + schema + snapshot real
- Obtido: `tools/list` retornou consultar_viabilidade com schema completo; `tools/call` retornou snapshot real com 2 rotas, evidências de notícias reais datadas e frescor. Evidências: `docs/assets/mcp-inspector-tools-list.json` e `docs/assets/mcp-inspector-tools-call.json`
- Veredito: **PASS** (histórico: primeira tentativa recebeu 429 do rate limit da bateria anterior — evidência incidental de que o limiter funciona; reexecutado após a janela com PASS)
