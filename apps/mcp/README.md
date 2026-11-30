# RotaZFM MCP server

Model Context Protocol access to the deterministic IAV engine for AI agents.

## Public endpoint (Cloudflare)

```
POST https://rotazfm-mcp.rotazfm.workers.dev/mcp
Authorization: Bearer <key>
```

The public server is a thin Cloudflare Worker proxy (`worker/`) that forwards `tools/call consultar_viabilidade` to the engine API on Vercel and returns the snapshot untouched. No engine logic is duplicated: the Vercel API is the single source of truth.

Demo key (read-only, rate-limited, revocable): `sk_tester_osboitata2911`

## Local endpoint

```
npm run dev --workspace @rotazfm/mcp
POST http://localhost:3002/mcp
```

## Contract

JSON-RPC 2.0 over plain POST (no SSE in this MVP). Methods: `initialize`, `ping`, `tools/list`, `tools/call`.

Tool: `consultar_viabilidade` with arguments:

| Parameter | Type | Constraints |
|---|---|---|
| origem | string | required (MANAUS) |
| destino | string | required (SAO_PAULO) |
| data_embarque | string | ISO date, today to today+4 days |
| carga.tipo | string | SECA or CONTEINERIZADA |
| carga.peso_bruto_total_kg | integer | 1 to 60000 (engine contract) |
| carga.quantidade_caminhoes | integer | optional |

Example request:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "consultar_viabilidade",
    "arguments": {
      "origem": "MANAUS",
      "destino": "SAO_PAULO",
      "data_embarque": "2026-12-01",
      "carga": { "tipo": "SECA", "peso_bruto_total_kg": 25000 }
    }
  }
}
```

The response carries the full DecisionSnapshot in `result.structuredContent` (and serialized in `result.content[0].text`): per-route status, IAV or partial indication percentile, five dimensions with source/date/freshness, PBTC blockers per segment and seasonal window, ETA per leg and total, recommended route and coverage. Missing evidence is always dated `NAO_AVALIAVEL`, never invented.

## Errors

| Status/code | Cause |
|---|---|
| 400 / -32700 | body is not valid JSON |
| -32600 | envelope off spec |
| -32601 | unknown method or tool |
| -32602 | invalid tool arguments |
| 401 | missing or invalid bearer key |
| 429 | over 60 requests per minute on the key |
| isError content | upstream engine rejected the query (400/404 surfaced inside the MCP result) |

## Limitations

- POST JSON only, no SSE streaming.
- Rate limit is per isolate in memory (best-effort on serverless).
- The public Worker depends on the Vercel deployment: if Vercel is down, the MCP is down with it.
- Secrets live only in the Worker secret store (`IAV_MCP_API_KEYS`), never in code or `wrangler.toml`.
