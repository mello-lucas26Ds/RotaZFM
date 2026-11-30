# Auditoria de cobertura — malha Santarém/BR-163 (29/11/2026)

Matriz dimensão×segmento por rota. Presente = existe evidência real/datada no fixture; ausente = NAO_AVALIAVEL honesto, sem valor inventado.

## rota-1-br-319 — Via BR-319 (Pelo interior / Centro-Oeste)

| Segmento | Dimensão | Estado | Causa/fonte |
|---|---|---|---|
| r1-s1-balsa-inicial | nivel | presente | ANA boletim diário Rio Amazonas (PDF gov.br) |
| r1-s1-balsa-inicial | chuva | presente | INMET previsão municipal CONFIRMADO |
| r1-s2-floresta-br319 | chuva | presente | INMET previsão municipal CONFIRMADO |
| r1-s2-floresta-br319 | trafego | AUSENTE | DNIT PNCT inalcançável (timeout/anti-bot); modal sem fonte pública |
| r1-s2-floresta-br319 | qualidade | presente | DNIT documental datado |
| r1-s2-floresta-br319 | restricao | presente | portaria DNIT confirmada ou baseline federal CONTRAN 882/2021 |
| r1-s3-portovelho-cuiaba-br364 | chuva | presente | INMET previsão municipal CONFIRMADO |
| r1-s3-portovelho-cuiaba-br364 | trafego | AUSENTE | DNIT PNCT inalcançável (timeout/anti-bot); modal sem fonte pública |
| r1-s3-portovelho-cuiaba-br364 | qualidade | AUSENTE | DNIT ICM sem endpoint acessível; sem fonte pública para o trecho |
| r1-s3-portovelho-cuiaba-br364 | restricao | presente | portaria DNIT confirmada ou baseline federal CONTRAN 882/2021 |
| r1-s4-cuiaba-alto-taquari | chuva | presente | INMET previsão municipal CONFIRMADO |
| r1-s4-cuiaba-alto-taquari | trafego | AUSENTE | DNIT PNCT inalcançável (timeout/anti-bot); modal sem fonte pública |
| r1-s4-cuiaba-alto-taquari | qualidade | AUSENTE | DNIT ICM sem endpoint acessível; sem fonte pública para o trecho |
| r1-s4-cuiaba-alto-taquari | restricao | presente | portaria DNIT confirmada ou baseline federal CONTRAN 882/2021 |
| r1-s5-ms306-br158 | chuva | presente | INMET previsão municipal CONFIRMADO |
| r1-s5-ms306-br158 | trafego | AUSENTE | DNIT PNCT inalcançável (timeout/anti-bot); modal sem fonte pública |
| r1-s5-ms306-br158 | qualidade | AUSENTE | DNIT ICM sem endpoint acessível; sem fonte pública para o trecho |
| r1-s5-ms306-br158 | restricao | presente | portaria DNIT confirmada ou baseline federal CONTRAN 882/2021 |
| r1-s6-sp320-sp348 | chuva | presente | INMET previsão municipal CONFIRMADO |
| r1-s6-sp320-sp348 | trafego | presente | ARTESP contagem diária SP-310/SP-348 |
| r1-s6-sp320-sp348 | qualidade | AUSENTE | DNIT ICM sem endpoint acessível; sem fonte pública para o trecho |
| r1-s6-sp320-sp348 | restricao | presente | portaria DNIT confirmada ou baseline federal CONTRAN 882/2021 |

## rota-2-fluvial-brasilia — Via Balsa até Santarém + BR-163 (Rio Amazonas + Mato Grosso)

| Segmento | Dimensão | Estado | Causa/fonte |
|---|---|---|---|
| r2-s1-fluvial-amazonas | nivel | presente | ANA boletim diário Rio Amazonas (PDF gov.br) |
| r2-s1-fluvial-amazonas | chuva | presente | INMET previsão municipal CONFIRMADO |
| r2-s2-santarem-cuiaba-br163 | chuva | presente | INMET previsão municipal CONFIRMADO |
| r2-s2-santarem-cuiaba-br163 | trafego | AUSENTE | DNIT PNCT inalcançável (timeout/anti-bot); modal sem fonte pública |
| r2-s2-santarem-cuiaba-br163 | qualidade | AUSENTE | DNIT ICM sem endpoint acessível; sem fonte pública para o trecho |
| r2-s2-santarem-cuiaba-br163 | restricao | presente | portaria DNIT confirmada ou baseline federal CONTRAN 882/2021 |
| r2-s3-cuiaba-alto-taquari | chuva | presente | INMET previsão municipal CONFIRMADO |
| r2-s3-cuiaba-alto-taquari | trafego | AUSENTE | DNIT PNCT inalcançável (timeout/anti-bot); modal sem fonte pública |
| r2-s3-cuiaba-alto-taquari | qualidade | AUSENTE | DNIT ICM sem endpoint acessível; sem fonte pública para o trecho |
| r2-s3-cuiaba-alto-taquari | restricao | presente | portaria DNIT confirmada ou baseline federal CONTRAN 882/2021 |
| r2-s4-ms306-br158 | chuva | presente | INMET previsão municipal CONFIRMADO |
| r2-s4-ms306-br158 | trafego | AUSENTE | DNIT PNCT inalcançável (timeout/anti-bot); modal sem fonte pública |
| r2-s4-ms306-br158 | qualidade | AUSENTE | DNIT ICM sem endpoint acessível; sem fonte pública para o trecho |
| r2-s4-ms306-br158 | restricao | presente | portaria DNIT confirmada ou baseline federal CONTRAN 882/2021 |
| r2-s5-sp320-sp348 | chuva | presente | INMET previsão municipal CONFIRMADO |
| r2-s5-sp320-sp348 | trafego | presente | ARTESP contagem diária SP-310/SP-348 |
| r2-s5-sp320-sp348 | qualidade | AUSENTE | DNIT ICM sem endpoint acessível; sem fonte pública para o trecho |
| r2-s5-sp320-sp348 | restricao | presente | portaria DNIT confirmada ou baseline federal CONTRAN 882/2021 |

**Cobertura: 25/40 avaliações dimensão×segmento presentes (62%).**

## 12 fontes

| Fonte | Status | Motivo |
|---|---|---|
| INMET API previsão municipal | CONFIRMADO | via Firecrawl scrape; 12 geocódigos da malha |
| ANA Sala de Situação — boletim Rio Amazonas | CONFIRMADO | PDF diário gov.br extraído com PyMuPDF |
| ARTESP dados abertos — contagem diária | CONFIRMADO | CSV gzip direto; SP-310/SP-348 no trecho final |
| Resolução CONTRAN 882/2021 (DOU) | CONFIRMADO | PDF oficial verificado; baseline federal PBTC |
| Portarias DNIT BR-319 (5.455/2022, 13/2025) | CONFIRMADO | documental datado |
| DNIT qualidade de rodovias BR-319 | CONFIRMADO | documental datado |
| G1 RSS | CONFIRMADO | notícias com filtro de palavra-chave; nunca bloqueante |
| DNIT PNCT tráfego | INDISPONIVEL | timeout na matriz de conectividade; Firecrawl ERR_TUNNEL |
| DNIT ICM qualidade demais rodovias | INDISPONIVEL | sem endpoint acessível |
| Firecrawl | CONFIRMADO | fallback de scraping operante com chave |
| INMET direto (sem Firecrawl) | INDISPONIVEL | host inalcançável da VM; contornado via Firecrawl |
| AET/ANTT | NAO_CONFIRMADO | não bloqueia até cruzamento com portaria específica |

## Diagnóstico da correção final (30/11/2026)

Causas exatas registradas antes da correção:
- **Rio FORA_DE_VIGENCIA**: boletim de 27/11 (sexta) tem `effective_until` = 29/11 (+2 dias); consultas a partir de 30/11 não tinham fato ativo. Última extração real: 27/11/2026 (fixture_version), coletada 29/11. Correção: fallback de vigência só para `nivel` + ressalva de frescor na UI.
- **`—` nos cards**: `formatScore(null)` vira `—` mesmo havendo percentil de indicação calculado. Correção: `displayScoreValue` com fallback de percentil.
- **Consultar reativo**: o `useEffect` dependia de `load`, que era recriado a cada mudança de token/inputs e disparava o motor no mount. Correção: separação loadStatic/consultar.
- **Dimensões 25 vs 21**: rota 1 tem 6 trechos e rota 2 tem 5; fluvial avalia 5 dimensões (com nível), rodoviário 4. Total = dimensões aplicáveis × segmentos — composição correta, agora documentada em tooltip.
- **Heatmap decorativo**: pontos hardcoded cobriam o corredor inteiro. Correção: pontos derivados de blockers/lacunas do snapshot.
- **Caches**: verificados — APIs `force-dynamic`, workflow sem cache de deps; nada obsoleto.
