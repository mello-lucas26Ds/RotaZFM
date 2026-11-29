# Matriz de conectividade — 29/11/2026

Executada antes da implementação da ingestão real. Resultado operacional da VM/sessão; não prova indisponibilidade global da fonte.

| Host/fonte | Prova direta | Resultado | Decisão operacional |
|---|---:|---|---|
| `snirh.aplicacoes.epeenergia.com.br` | curl | HTTP 200 | alcançável, mas não usado como primário após decisão ANA gov.br |
| `gov.br/ana` boletim | curl/listagem | HTTP 403 no probe simples, PDF real baixado pelo fluxo com navegação/listagem | primário para nível; fallback último boletim válido |
| `apiprevmet3.inmet.gov.br` | curl | timeout | host direto inalcançável da VM; Firecrawl `/scrape` como fallback primário |
| `servicos.dnit.gov.br` | curl | timeout | ir direto ao fallback/Firecrawl; não insistir em HTTP |
| `servicos.artesp.sp.gov.br` | DNS | falha DNS | host antigo indisponível |
| `dadosabertos.artesp.sp.gov.br` | curl/download | HTTP 200 | primário para SP-330 |
| `g1.globo.com/rss/g1/` | curl/download | HTTP 200 | primário RSS atual; G1 Amazonas respondeu vazio |
| `www.gov.br/dnit` portarias/RIMA | curl | HTTP 403 anti-bot em HEAD/simples | usar verificação documental/Firecrawl/DOU e último valor válido datado |
| `www.in.gov.br` DOU | curl | timeout/indisponível na sessão | fallback Firecrawl/DOU e último valor válido datado |

Controle implementado: `scripts/collect-real-sources.py` persiste contador diário em `data/raw_payloads/rate-limit-state.json`, limita 10 requisições/minuto e 20/dia por fonte, aguarda 6 s entre requisições e sempre reutiliza payload do dia em `raw_payloads` antes de buscar rede.

Limite observado nesta etapa: as coletas INMET/DNIT foram feitas por Firecrawl MCP/manual com orçamento controlado; a chave Firecrawl **não** está disponível como variável reutilizável na Vercel (`FIRECRAWL_API_KEY` ausente), portanto fallback runtime serverless depende de cache embutido e não pode executar novo scrape em produção.
