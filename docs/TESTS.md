# TESTS.md — registro de testes do RotaZFM

## Suítes
- `npm test --workspace @rotazfm/domain` — 28 testes do motor IAV.
- `npm test --workspace @rotazfm/ingestion` — 34 testes de ingestão real.
- `npm test --workspace @rotazfm/contracts` — 8 testes de contrato.
- `npm test --workspace @rotazfm/api` — 9 testes de API.
- `npm test --workspace @rotazfm/dashboard` — 5 testes de proxy/auth + 6 testes de lógica de UI (`ui-logic.test.js`, via tsx).
- `node scripts/run-scenarios.mjs` — runner C01–C20 end-to-end; **20/20** em 30/11/2026.

## Adicionados nesta correção final (30/11/2026) — provas exigidas pela spec
- **Prova do `—`**: `displayScoreValue(null, 48)` retorna "48%" com selo parcial, nunca `—`; `—` só quando nem percentil existe; badge da tabela é verde na maior indicação.
- **Prova do rio**: 28/11 (sábado), 29/11 (domingo), 30/11 (segunda antes do boletim) e 02/12 (futuro) retornam o boletim de 27/11 com `vigencia_fallback` e score — nunca `FORA_DE_VIGENCIA` havendo boletim no histórico. Badge de frescor: ≤24h verde / 24–72h âmbar / >72h vermelho (`riverCaveat`/`riverFreshnessTone`).
- **PBTC exaustivo**: matriz 12/14/16/17/18/20/23/25 mil kg × nov–mai vs jun–out — 17t passa no limite exato, 18t bloqueia só em nov–mai, 23t passa em jun–out, 25t bloqueia nas duas janelas. Excedente pondera: score de restrição cai proporcionalmente ao excesso (`weight_excess_penalty`).
- **Reatividade**: guarda estático — nenhum `onChange`/`useEffect` dispara fetch de viabilidade; `/api/v1/viabilidade` é chamado exatamente uma vez, dentro de `consultar`; presets de peso só editam o rascunho.
- **Mapa**: `bottleneckPoints` — trecho bloqueado gera calor só na posição do gargalo; snapshot sadio ou ausente produz zero pontos (nunca o corredor inteiro).
- **Notícias**: `filterTodayNews` — só itens do dia passam; d-1 e itens sem data ficam fora; dia vazio é honesto.

## Histórico (29/11/2026)
- ingestion: simulação PBTC 12k/14k/20k/25k kg × janelas sazonais; paridade Cuiabá→SP; baseline federal com precedência.
- Cobertura manual/E2E validada em produção: login por token, consulta com 50.000 kg, bloqueio PBTC 17t na BR-319, baseline federal 57t nos demais, mapa GeoJSON Santarém/BR-163.
