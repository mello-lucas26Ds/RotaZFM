# Decisões — RotaZFM

Status: registro vigente  
Data de abertura: 09/11/2026  
Última atualização: 23/11/2026

## DEC-001 — Nome oficial

- Data: 09/11/2026
- Decisão: usar **RotaZFM** em toda comunicação, código, repositório e pitch.
- Motivo: o `Plan.md` identifica inconsistências anteriores entre RotaZFM, RouteZFM e ZFMroute.
- Alternativas descartadas: RouteZFM, ZFMroute.
- Responsável: time.

## DEC-002 — IAV determinístico

- Data: 09/11/2026
- Decisão: o IAV é calculado por regras determinísticas; nenhum LLM calcula score ou escolhe rota.
- Motivo: explicabilidade, reprodutibilidade e menor risco de alucinação.
- Alternativas descartadas: scoring por LLM como núcleo.
- Responsável: backend.

## DEC-003 — Custo separado da viabilidade

- Data: 09/11/2026
- Decisão: custo é camada estimada e secundária, usada apenas para ordenar rotas já viáveis.
- Motivo: evitar misturar viabilidade física/regulatória com estimativa frágil de preço.
- Alternativas descartadas: menor custo total como parte do IAV.
- Responsável: produto/backend.

## DEC-004 — AIHOT como referência estrutural

- Data: 09/11/2026
- Decisão: usar AIHOT.news como referência estrutural oficial; reuso de código depende de spike de até 2 dias e não é caminho crítico.
- Motivo: preservar direcionamento arquitetural sem importar curadoria de notícias/LDM.
- Alternativas descartadas: descarte total do AIHOT ou importação integral sem validação.
- Responsável: Cris + Lucas.

## DEC-005 — Justificativa determinística primeiro

- Data: 09/11/2026
- Decisão: começar com justificativa por template determinístico a partir do JSON do IAV.
- Motivo: elimina dependência de LLM no caminho crítico e reduz risco de alucinação.
- Alternativas descartadas: LLM obrigatório na justificativa.
- Responsável: backend.

## DEC-006 — Distância/duração base via distbrasil

- Data: 09/11/2026
- Decisão: usar `distbrasil`/Zenodo como matriz estática de distância e duração para os pares do MVP, se a cobertura for confirmada.
- Motivo: cobre baseline sem subir OSRM próprio.
- Alternativas descartadas: OSRM próprio no caminho crítico.
- Responsável: dados.

## DEC-007 — Routekit como seed/cache, não por request

- Data: 09/11/2026
- Decisão: usar `routekit-mcp` apenas para gerar/cachear geometria, ETA e alternativas, se o spike validar.
- Motivo: API gratuita limitada e MVP não pode depender de chamada externa por request.
- Alternativas descartadas: routekit como dependência runtime.
- Responsável: dados/backend.

## DEC-008 — INMET direto como fonte primária de chuva

- Data: 09/11/2026
- Decisão: usar API direta do INMET por geocódigo; `brazil_weather_data` fica como fallback/referência.
- Motivo: previsão municipal de 4 dias é a necessidade do MVP.
- Alternativas descartadas: `brazil_weather_data` como fonte principal.
- Responsável: dados.

## DEC-009 — PRF fora do MVP

- Data: 09/11/2026
- Decisão: não usar `tidyprf`/`prf-api` como dimensão do IAV no MVP.
- Motivo: acidentes e infrações não são uma das cinco dimensões.
- Alternativas descartadas: sexta dimensão ou substituir qualidade da via.
- Responsável: produto/dados.

## DEC-010 — Orquestração simples com PostgreSQL

- Data: 09/11/2026
- Decisão: usar worker/cron simples e PostgreSQL; não usar Airflow/Prefect nem DuckDB como banco principal no MVP.
- Motivo: poucas fontes e fluxo determinístico não justificam plataforma pesada.
- Alternativas descartadas: Airflow, Prefect, DuckDB runtime, múltiplos bancos.
- Responsável: backend.

## DEC-011 — ANA gov.br boletim PDF, sem API credenciada

- Data: 24/11/2026 (substitui a decisão de 09/11/2026)
- Decisão: coletar nível do rio pelo boletim diário público da Sala de Situação da ANA em gov.br, com download do PDF e extração por coordenadas/bounding boxes via `scripts/extract-ana-boletim.py`; não usar tokens nem credenciais da ANA HidroWebService.
- Motivo: a nova regra remove a dependência de cadastro/API e usa fonte oficial pública já publicada; SACE/SAH pode continuar como contexto/corroboração.
- Alternativas descartadas: ANA HidroWebService, cadastro/token ANA, score de navegabilidade sem threshold aprovado.
- Responsável: dados.

## DEC-012 — Firecrawl seletivo

- Data: 09/11/2026
- Decisão: usar Firecrawl para SACE, portarias DNIT e descoberta/filtro de notícias quando HTTP direto for frágil; manter HTTP direto/fixtures como fallback.
- Motivo: fontes não estruturadas/PDF e busca de notícias se beneficiam de extração; API direta reduz custo.
- Alternativas descartadas: Firecrawl para todas as fontes ou scraping manual sem schema.
- Responsável: dados.

## DEC-013 — Nome do índice é IAV

- Data: 23/11/2026
- Decisão: o índice oficial é **IAV — Índice de Antecipação de Viabilidade**.
- Motivo: Lucas determinou "O nome sera IAV"; substitui usos ambíguos de IVA/IAV nos documentos novos.
- Alternativas descartadas: IVA, IAV parcial como score numérico sem lastro.
- Responsável: Lucas.

## DEC-014 — Rotas e trechos fixos aprovados

- Data: 23/11/2026
- Decisão: o MVP avalia exatamente as duas rotas descritas por Lucas: `rota-1-br-319` e `rota-2-fluvial-brasilia`, versionadas em `data/routes/mvp-routes.json`.
- Motivo: Lucas forneceu o detalhamento dos trechos para evitar rota caixa-preta.
- Alternativas descartadas: rota única, rota hardcoded no domínio ou mais rotas da ZFM.
- Responsável: Lucas.

## DEC-015 — Perfil mínimo de carga

- Data: 23/11/2026
- Decisão: carga do MVP é seca ou conteinerizada, com `peso_bruto_total_kg` por caminhão e `quantidade_caminhoes` opcional.
- Motivo: Lucas determinou "carga seca/containerizada ... peso bruto total".
- Alternativas descartadas: aceitar JSON livre de carga ou exigir PBTC/eixos no MVP.
- Responsável: Lucas.

## DEC-016 — Dado ausente usa última atualização com alerta

- Data: 23/11/2026
- Decisão: quando uma fonte falhar ou o dado estiver velho, reutilizar a última observação válida com `freshness_hours` e `last_valid_at`; se a dimensão obrigatória continuar ausente, velha além do limite ou conflitante, retornar `NAO_AVALIAVEL` sem IAV numérico.
- Motivo: Lucas pediu "ausenica de dadospuxar ultima atualziar"; a crítica arquitetural exige não publicar score sem lastro.
- Alternativas descartadas: IAV parcial numérico como aprovação implícita.
- Responsável: Lucas.

## DEC-017 — Notícias relacionadas são contextuais

- Data: 23/11/2026
- Decisão: notícias filtradas por rota/trecho aparecem em `related_news[]` com fonte/data/URL; nunca criam bloqueador sem `confirmation_status = CONFIRMADO`.
- Motivo: Lucas pediu filtro de notícias; fontes novas exigem separar notícia de confirmação oficial.
- Alternativas descartadas: notícia como sexta dimensão ou bloqueador automático.
- Responsável: Lucas.

## DEC-018 — Alexandria/Firecrawl como spike controlado

- Data: 23/11/2026
- Decisão: validar Firecrawl/Alexandria para descoberta de fontes e filtro de notícias; Alexandria não é fonte primária de dimensão do IAV sem normalização/confirmação oficial.
- Motivo: Lucas pediu validar Alexandria; a documentação pública indica que Alexandria é biblioteca de providers Firecrawl com créditos e termos por provider.
- Alternativas descartadas: depender de Alexandria no caminho crítico ou ignorar a validação pedida.
- Responsável: Maria + Cris.

## DEC-019 — Deploy final na Vercel

- Data: 23/11/2026
- Decisão: nenhum deploy público antes da etapa final; o deploy final será na Vercel.
- Motivo: Lucas determinou "nosso deploy sera na vercel so no final".
- Alternativas descartadas: deploy incremental na Cloudflare/Vercel durante o build.
- Responsável: Lucas.

## DEC-020 — Monorepo modular, não microserviços

- Data: 23/11/2026
- Decisão: manter monorepo com `apps/` e `packages/`; fronteiras permitem extração futura, mas não criar microserviços reais no MVP.
- Motivo: Lucas pediu arquitetura com formas de adicionar serviços/dados futuros sem virar superprojeto.
- Alternativas descartadas: microserviços reais, filas distribuídas ou múltiplos bancos.
- Responsável: Lucas + Cris.

## DEC-021 — Validação sem entrevistas

- Data: 23/11/2026
- Decisão: eliminar dependência de entrevistas com gestores; usar pesquisa documental, premissas explícitas, fixtures, casos verificáveis e matriz C01..C20.
- Motivo: Lucas determinou que não há gestores do PIM para entrevistar.
- Alternativas descartadas: marcar entrevistas como pendentes ou usar hipótese como fato.
- Responsável: Lucas.

## DEC-022 — Fórmula do IAV no MVP

- Data: 23/11/2026
- Decisão: no MVP, cada trecho usa soma ponderada com gates de dado ausente/conflito; rota consolida por `min` dos trechos; bloqueadores prevalecem. v2 (23/11/2026): dimensões dependem do modo — `hidroviario`/`multimodal` usam as cinco dimensões e `rodoviario` renormaliza chuva/tráfego/qualidade/restrição; em trechos hidroviários/multimodais, `nivel_efetivo = nivel - min(5; 0,10 × max(0; 50 - chuva))` para refletir que chuva forte tenderia a piorar a condição hídrica.
- Motivo: menor solução explicável que preserva rastreabilidade; composição multiplicativa/avançada fica para evolução com calibração. Nível do rio não se aplica a trechos puramente rodoviários.
- Alternativas descartadas: fórmula multiplicativa no MVP sem dados suficientes para calibrar; exigir nível do rio em trechos rodoviários; premiação de estiagem sem fonte.
- Responsável: Cris + Lucas.

## DEC-023 — PostgreSQL adiado neste PR

- Data: 23/11/2026
- Decisão: adiar persistência PostgreSQL neste PR; manter execução stateless/em memória com fixtures versionadas.
- Motivo: Lucas instruiu adiar formalmente PostgreSQL para reduzir superfície e fechar validação E2E primeiro.
- Alternativas descartadas: criar schema/migrations agora ou depender de banco nos testes.
- Responsável: Cris + Lucas.
- TODO arquitetural: implementar `raw_payloads`, `evidences`, `route_condition_facts`, `iav_calculations` e `decision_snapshots` quando houver deploy/staging e fonte de dados real estável.

## DEC-024 — Dashboard serverless com fixtures embutidos

- Data: 25/11/2026
- Decisão: publicar dashboard/API no mesmo projeto Vercel (`apps/dashboard`) com Next.js 15 App Router; as rotas serverless embalam catálogo e fixtures versionados no bundle em vez de depender de filesystem em runtime.
- Motivo: Vercel Functions não garantem acesso aos arquivos fora do tracing de servidor; embutir os dados preserva determinismo, rollback por commit e funcionamento serverless do motor real.
- Alternativas descartadas: API separada em outra plataforma no caminho crítico; leitura direta de `data/` em runtime; score calculado no cliente.
- Responsável: Lucas + Devin.

## Pendências que afetam decisões

- Confirmar regulamento do Hack Brasil 2026 e prazo final.
- Confirmar cobertura do `distbrasil` para os pares necessários.
- Validar spike do `routekit-mcp` para as rotas, se ainda fizer sentido.
- Confirmar payload/cobertura da API direta do INMET.
- Confirmar disponibilidade de série SACE 2023 e contagens DNIT para o caso retrospectivo.
- Validar Firecrawl/Alexandria com fixture e registrar custo/limite de créditos.
- Definir caso retrospectivo e "resultado ruim" antes de analisar dados.
- Obter chaves reais de `.env` somente quando a Etapa 2/5 chegar; nunca commitar valores.

## DEC-025 — Conversões determinísticas da etapa de dados reais

- Data: 29/11/2026
- Decisão: adotar três conversões determinísticas e auditáveis, sempre documentadas no payload: (1) nível do rio = `100 × nível_observado/navigation_threshold_m`, usando o limite do boletim ANA como referência operacional e conservando o pior ponto por segmento; (2) chuva INMET = tabela fixa sobre o campo textual `resumo`, porque o endpoint não publica `precipitation_mm`; (3) qualidade BR-319 não pavimentada = score conservador 20, explicitamente não sendo leitura ICM.
- Motivo: permitir que dados reais entrem no motor sem LLM e sem valor inventado; toda conversão fica marcada por `score_method` e pode ser substituída por fonte primária melhor.
- Alternativas descartadas: deixar todas as dimensões sem score por falta de normalização; usar LLM para interpretar previsão; tratar volume de contagem ARTESP como congestionamento.
- Responsável: dados/backend.

## DEC-026 — Tráfego ARTESP não vira score sem baseline/capacidade

- Data: 29/11/2026
- Decisão: usar CSV ARTESP como evidência real de volume para SP-330, mas não calcular score de tráfego porque somar pontos de contagem double-counta veículos e não existe baseline/capacidade oficial verificada para converter volume em congestionamento.
- Motivo: evitar falso rigor e score inventado.
- Alternativas descartadas: somar todos os pontos como VMD; inferir congestionamento por volume total sem capacidade.
- Responsável: dados/backend.

## DEC-027 — PBTC BR-319 conservador

- Data: 29/11/2026
- Decisão: manter a regra conservadora da Portaria 5.455/2022 combinada à 13/2025: menor limite sazonal vigente no trecho, com 17 t como piso conservador em nov–mai e proibição noturna 18h–06h no km 250,7–679,3. Busca Firecrawl/DOU em 29/11/2026 não localizou revogação posterior da 5.455/2022; isso não é prova absoluta de inexistência.
- Motivo: reduzir risco regulatório; as portarias são complementares e não contraditórias.
- Alternativas descartadas: usar 45 t como liberação geral; tratar conflito documental como falta total de regra.
- Responsável: dados/produto.

## DEC-028 — ETA operacional estimada não é medição

- Data: 29/11/2026
- Decisão: mostrar ETA somente como estimativa operacional (`distância aproximada ÷ velocidade modal-base + manuseio`) com valores versionados em `data/routes/mvp-routes.json`; nunca apresentar como previsão de trânsito, cotação ou promessa de prazo.
- Motivo: atender comparação de trade-off sem inventar precisão.
- Alternativas descartadas: ocultar duração; usar ETA de API externa sem integração validada.
- Responsável: produto/dados.

## DEC-029 — Resposta sobre sustentação do trade-off gerencial

- Data: 29/11/2026
- Decisão/avaliação: **o produto sustenta uma decisão de trade-off apenas parcialmente; não sustenta decisão de viabilidade completa de forma integral.** O dashboard recomenda deterministicamente a melhor rota disponível por bloqueios, cobertura de evidências e IAV quando existir, mas continua honestamente `NAO_AVALIAVEL` quando faltam dimensões obrigatórias.
- Gaps materiais: tráfego federal/hidroviário fresco; ICM/DNIT por km indisponível na sessão; qualidade SP-330; PBTC das demais rodovias; fallback Firecrawl em produção depende de `FIRECRAWL_API_KEY` configurada na Vercel; contador/rate limit persistente serverless ainda não tem banco/edge storage.
- Responsável: produto/backend.

## DEC-030 — PBTC em camadas: baseline federal + portarias específicas

- Contexto: trechos sem portaria específica caíam em `coverage_gaps` sem limite nenhum, o que não sustenta decisão de peso.
- Decisão: toda rodovia sem portaria confirmada recebe o baseline federal da Resolução CONTRAN nº 882/2021 (Art. 6º, DOU 24/12/2021): teto legal sem AET de 57 t para CVC, com `baseline: true` e fonte oficial; portaria específica confirmada do trecho sobrepõe o baseline (implementado em `applyRestrictionPrecedence` na ingestão); sem nenhuma das duas, `NAO_AVALIAVEL` — nunca "sem limite".
- Tabela extraída do PDF oficial (`data/raw_payloads/contran/resolucao-882-2021.pdf`): PBT não articulado 29 t; carreta curta 45 t; tandem triplo/eixos distanciados 54,5 t; carreta 4 eixos ≥17,5 m 58,5 t; caminhão+reboque ≥17,5 m 57 t; CVC >2 unidades até 57 t; acima de 57 t até 74 t somente com AET.
- Como a carga não informa configuração de veículo, o limite efetivo do trecho usa o teto CVC de 57 t — decisão conservadora documentada: nenhum veículo legal sem AET pode excedê-lo.
- Score 70 é conversão determinística documentada (`baseline_federal_sem_restricao_especifica_v1`) para estado legal normal sem restrição adicional, menos severo que a BR-319 sazonal (40).
- Busca de portarias específicas (29/11/2026, Firecrawl): BR-364/AC teve restrição antiga por eixo fora dos segmentos das rotas; Portaria DIOP/PRF nº 26/2026 restringe em feriados apenas veículos que excedam os limites da 882/2021 (contexto, não redução permanente por trecho). Nenhuma portaria permanente específica encontrada para BR-364/BR-153/BR-010/BR-316/BR-365/BR-050/SP-330 — trechos permanecem com baseline federal + nota de cobertura; AET segue `NAO_CONFIRMADO` e não bloqueia.

## DEC-031 — Malha Santarém/BR-163, ETA operacional e percentil de indicação (29/11/2026)

- Rota 2 passa a ser Manaus→Santarém (balsa, ~740 km) + Santarém→Cuiabá (BR-163, ~1.780 km) + Cuiabá→SP; eliminada qualquer associação da Rota 2 ao eixo litorâneo anterior (BR-316/BR-010/BR-153). Motivo: insight operacional do usuário — BR-163 é 100% asfaltada e a balsa longa até Santarém encurta o trecho rodoviário de risco.
- Trecho final Cuiabá→SP é compartilhado pelas duas rotas com segmentos de parâmetros idênticos (BR-364/BR-163 → MS-306/BR-158 → SP-320/SP-310/SP-348); teste de paridade garante mesmos fatos/scores dos dois lados.
- `unpaved_km` da BR-319 é configurável (~200–300 km); nunca fixar os ~400 km antigos como verdade — bases cartográficas podem estar defasadas.
- ETA por trecho e por rota: `eta_hours = Σ(distância_aproximada ÷ velocidade_modal_base + manuseio)`, com faixa min–max onde há `rain_speed_kmh` configurável (BR-319: 35→12 km/h). Valores são estimativa operacional aproximada documentada — não cotação nem previsão de trânsito.
- Nível do rio: `last_valid_at` registra a verificação documental da coleta (mesmo padrão das portarias, DEC-030); a idade do dado em si permanece visível em `observed_at`/`published_at` e a aplicabilidade é limitada por `effective_from/until` (+2 dias da leitura). Sem leitura, o fluvial fica explicitamente não avaliável.
- Percentil de indicação dos cards: função determinística e documentada em `tradeoff.ts` (100 − bloqueios×60 − lacunas críticas×15 − cobertura ausente×0,3 − penalidade relativa de ETA); usa os mesmos insumos do comparativo, nunca valor decorativo.
- Tráfego ARTESP migra de SP-330 para SP-310/SP-348, rodovias do novo trecho final.

## DEC-032 — Boletim seg–sex, faixas de peso e radar ampliado (29/11/2026)

- **Boletim ANA publica de segunda a sexta** (confirmado pelo usuário): a leitura de sexta-feira vale para o fim de semana dentro da vigência (+2 dias); segunda-feira sem boletim novo cai honestamente em FORA_DE_VIGENCIA — nunca inventar nível. Último dado validado: 27/11/2026.
- **Peso da carga**: presets operacionais 10.000/15.000/20.000/30.000 kg no dashboard (entrada manual continua); motor de regras de portarias aplica o menor limite efetivo por trecho e data — portaria específica CONFIRMADO > baseline federal CONTRAN > NAO_AVALIAVEL; o cálculo acontece somente no clique em Consultar. Portarias por estado circulado vigoram como aviso datado no painel de evidências, sem interferir além do menor-limite.
- **Radar de notícias ampliado** para a malha real: BR-163, Santarém, Cuiabá, Sinop, Itaituba, MS-306, BR-158, SP-310/320/348 e municípios do trecho final, além dos termos amazônicos originais; notícia nunca bloqueia (NAO_CONFIRMADO).
- **Pente fino anti-Belém**: eliminadas referências de rota a Belém em catálogo, fixtures, testes e docs operacionais. Exceções deliberadas: `.specs/features/rotazfm-mvp/request.md` (documento histórico do pedido original) e títulos de notícias reais (não se altera fato jornalístico).
- **Testes PBTC completos**: matriz cobre 10t/12t/14t/15t/20t/25t/30t × janelas nov–mai (17t) e jun–out (23t); paridade ampliada compara limite PBTC, vigência, frescor e ETA dos três segmentos compartilhados Cuiabá→SP.

## DEC-033 — Rio sempre com último boletim, excedente pondera restrição, trava Consultar (30/11/2026)

- **Fallback de vigência do rio**: o boletim de sexta expira domingo (+2 dias) e consultas de segunda/futuras caíam em `FORA_DE_VIGENCIA` mesmo havendo boletim válido no histórico. O motor agora usa o último boletim disponível para a dimensão `nivel` com flag `vigencia_fallback`; `FORA_DE_VIGENCIA` só quando não existe boletim algum. A UI mostra a ressalva "Boletim ANA de DD/MM — último disponível (há N dias)" com badge de frescor calculado na data real (≤24h verde / 24–72h âmbar / >72h vermelho), porque `freshness_hours` do fixture é congelado na coleta.
- **Excedente pondera**: peso acima do limite sazonal reduz o score da dimensão restrição proporcionalmente ao excesso (cap 80 pontos), além do bloqueio duro. C02 do runner foi atualizado para o novo valor determinístico (57.428571) — a spec manda atualizar o runner, não a regra.
- **Trava Consultar**: `useEffect` de mount passa a carregar apenas fontes/notícias (estáticos); o motor IAV roda exclusivamente no submit. Guarda estático em `ui-logic.test.js` falha se um `onChange` ou `useEffect` voltar a disparar fetch de viabilidade.
- **Percentil no lugar do `—`**: cards, KPIs e tabela exibem o percentil de indicação com selo "IAV parcial" quando `iav` é null; `—` só quando nem percentil existe. Tabela perde "Não avaliável": coluna Status vira badge "Indicação XX%" verde (maior) / vermelho (menor).
- **Mapa**: antes da primeira consulta nenhuma rota está ativa (cinza neutro); após Consultar, a rota vencedora (primeira sem bloqueio duro) vira a ativa em ciano. Heatmap reescrito: só gargalos reais do snapshot (bloqueio duro ou lacuna crítica), nunca o corredor inteiro — sem gargalo, estado vazio honesto.
- **Radar**: filtro estrito por `published_at`/`collected_at` na data da consulta (hoje, Manaus); sem fallback d-1 — dia vazio exibe "Sem notícias publicadas hoje".
- **Caches verificados (30/11/2026)**: APIs do dashboard são `force-dynamic` (sem cache de CDN obsoleto); workflow diário não usa cache de dependências; dados só ficam velhos se o refresh diário falhar — by design, nada a corrigir.
- **Dimensões 25 vs 21**: o total é dimensões aplicáveis × segmentos da rota (fluvial avalia 5, rodoviário 4; rotas têm 6 e 5 trechos) — tooltip (i) no card de cobertura documenta.

## DEC-034 — MCP público: Worker Cloudflare como proxy fino da API Vercel (30/11/2026)

- **Arquitetura**: o MCP público é um Cloudflare Worker (`apps/mcp/worker`, nome `rotazfm-mcp`) que NÃO porta o motor IAV. Ele valida Bearer (timing-safe via digest SHA-256 + comparação constant-time), aplica rate limit de 60/min por chave, valida os argumentos da tool e repassa `tools/call consultar_viabilidade` intacto para `https://rotazfm-dashboard.vercel.app/api/v1/viabilidade`, devolvendo o snapshot sem transformação. A Vercel é a fonte única de verdade — zero duplicação de lógica.
- **Motivo**: portar o motor para o Worker duplicaria o domínio e criaria risco de divergência de resultados entre MCP e dashboard. Proxy fino garante consistência bit-a-bit (teste de consistência na bateria).
- **Contrato**: mesmo envelope JSON-RPC do MCP local (`initialize`, `ping`, `tools/list`, `tools/call`; erros `-32600/-32601/-32602`, 401/429/405). Resposta inclui `structuredContent` com o snapshot completo.
- **Limitações aceitas**: transporte POST JSON sem SSE; rate limit em memória por isolado (best-effort, igual ao dashboard); dependência da Vercel — se a Vercel cair, o MCP cai junto (documentado no README).
- **Credenciais**: chaves via secret `IAV_MCP_API_KEYS` no Worker (nunca no código nem no wrangler.toml); chave demo pública `sk_tester_osboitata2911` incluída — read-only por design, revogável.
- **Subdomínio**: `rotazfm.workers.dev` criado via API em 30/11/2026; URL pública `https://rotazfm-mcp.rotazfm.workers.dev/mcp`.
