// rotazfm-mcp — thin Cloudflare Worker proxy.
// Validates Bearer auth, rate limits, then forwards consultar_viabilidade
// to the deterministic IAV engine hosted on Vercel. No engine logic lives here:
// the Vercel API is the single source of truth (see docs/DECISIONS.md).

const PROTOCOL_VERSION = '2025-06-18';
const TOOL_NAME = 'consultar_viabilidade';
const DEFAULT_RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;

const IAV_QUERY_INPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['origem', 'destino', 'data_embarque', 'carga'],
  properties: {
    origem: { type: 'string', minLength: 1 },
    destino: { type: 'string', minLength: 1 },
    data_embarque: { type: 'string', format: 'date' },
    carga: {
      type: 'object',
      additionalProperties: false,
      required: ['tipo', 'peso_bruto_total_kg'],
      properties: {
        tipo: { type: 'string', enum: ['SECA', 'CONTEINERIZADA'] },
        peso_bruto_total_kg: { type: 'integer', minimum: 1, maximum: 99999 },
        quantidade_caminhoes: { type: 'integer', minimum: 1 },
      },
    },
  },
};

const TOOLS = [
  {
    name: TOOL_NAME,
    description:
      'Avalia a viabilidade de rotas do Polo Industrial de Manaus para uma consulta IavQuery e retorna o DecisionSnapshot determinístico do RotaZFM.',
    inputSchema: IAV_QUERY_INPUT_SCHEMA,
  },
];

// Strongly consistent fixed-window rate limiting: one Durable Object instance
// per key, so the 60/min budget is global and not per isolate.
export class RateLimiter {
  constructor(state) {
    this.state = state;
  }

  async fetch() {
    const now = Date.now();
    const stored = (await this.state.storage.get('window')) ?? { resetAt: now + RATE_WINDOW_MS, count: 0 };
    let entry = stored;
    if (now >= entry.resetAt) {
      entry = { resetAt: now + RATE_WINDOW_MS, count: 0 };
    }
    if (entry.count + 1 > DEFAULT_RATE_LIMIT) {
      return Response.json({
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      });
    }
    entry.count += 1;
    await this.state.storage.put('window', entry);
    return Response.json({ allowed: true });
  }
}

async function checkRateLimit(env, key) {
  const keyDigest = Array.from(await sha256Bytes(key)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const id = env.RATE_LIMITER.idFromName(keyDigest);
  const stub = env.RATE_LIMITER.get(id);
  const response = await stub.fetch('https://rate-limiter.internal/check');
  return response.json();
}

async function sha256Bytes(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return new Uint8Array(digest);
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

function keyList(env) {
  return (env.IAV_MCP_API_KEYS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

async function authenticate(request, env) {
  const header = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const provided = match?.[1]?.trim();
  if (!provided) return null;
  const providedDigest = await sha256Bytes(provided);
  for (const expected of keyList(env)) {
    const expectedDigest = await sha256Bytes(expected);
    if (constantTimeEqual(providedDigest, expectedDigest)) return provided;
  }
  return null;
}

function jsonResponse(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message, data) {
  return { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateToolArguments(args) {
  const errors = [];
  if (!isPlainObject(args)) {
    return ['arguments deve ser um objeto'];
  }
  if (typeof args.origem !== 'string' || args.origem.trim() === '') errors.push('origem é obrigatória');
  if (typeof args.destino !== 'string' || args.destino.trim() === '') errors.push('destino é obrigatório');
  if (typeof args.data_embarque !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(args.data_embarque)) {
    errors.push('data_embarque deve ser ISO YYYY-MM-DD');
  }
  const carga = args.carga;
  if (!isPlainObject(carga)) {
    errors.push('carga é obrigatória');
  } else {
    if (!['SECA', 'CONTEINERIZADA'].includes(carga.tipo)) errors.push('carga.tipo deve ser SECA ou CONTEINERIZADA');
    if (!Number.isInteger(carga.peso_bruto_total_kg) || carga.peso_bruto_total_kg < 1 || carga.peso_bruto_total_kg > 99999) {
      errors.push('carga.peso_bruto_total_kg deve ser inteiro entre 1 e 99999');
    }
  }
  return errors;
}

async function forwardToVercel(query, bearerKey, env) {
  const url = env.VERCEL_API_URL ?? 'https://rotazfm-dashboard.vercel.app/api/v1/viabilidade';
  const upstream = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${bearerKey}`,
    },
    body: JSON.stringify(query),
  });
  const text = await upstream.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { error: { code: 'UPSTREAM_INVALID', message: 'Resposta upstream não é JSON' } };
  }
  return { status: upstream.status, body };
}

async function handleToolCall(id, params, env, bearerKey) {
  if (!isPlainObject(params) || params.name !== TOOL_NAME) {
    if (isPlainObject(params) && typeof params.name === 'string' && params.name !== TOOL_NAME) {
      return rpcError(id, -32601, `Tool desconhecida: ${params.name}`);
    }
    return rpcError(id, -32602, 'Invalid params');
  }

  const args = isPlainObject(params.arguments) ? params.arguments : {};
  const validationErrors = validateToolArguments(args);
  if (validationErrors.length > 0) {
    return rpcError(id, -32602, 'Invalid params', { details: validationErrors });
  }

  const query = {
    origem: args.origem,
    destino: args.destino,
    data_embarque: args.data_embarque,
    carga: {
      tipo: args.carga.tipo,
      peso_bruto_total_kg: args.carga.peso_bruto_total_kg,
      ...(Number.isInteger(args.carga.quantidade_caminhoes) ? { quantidade_caminhoes: args.carga.quantidade_caminhoes } : {}),
    },
  };

  let upstream;
  try {
    upstream = await forwardToVercel(query, bearerKey, env);
  } catch {
    return rpcResult(id, {
      content: [{ type: 'text', text: JSON.stringify({ error: { code: 'UPSTREAM_UNAVAILABLE', message: 'API da Vercel indisponível' } }) }],
      isError: true,
    });
  }

  if (upstream.status === 200 && isPlainObject(upstream.body) && Array.isArray(upstream.body.routes)) {
    return rpcResult(id, {
      content: [{ type: 'text', text: JSON.stringify(upstream.body) }],
      structuredContent: upstream.body,
    });
  }

  return rpcResult(id, {
    content: [{ type: 'text', text: JSON.stringify(upstream.body) }],
    isError: true,
  });
}

async function handleMessage(message, env, bearerKey) {
  if (!isPlainObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return rpcError(isPlainObject(message) && 'id' in message ? message.id : null, -32600, 'Invalid Request');
  }

  if (!('id' in message) || message.method.startsWith('notifications/')) {
    return null;
  }

  const id = message.id;

  if (message.method === 'initialize') {
    return rpcResult(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'rotazfm-mcp', version: '1.0.0-cloudflare' },
    });
  }

  if (message.method === 'ping') {
    return rpcResult(id, {});
  }

  if (message.method === 'tools/list') {
    return rpcResult(id, { tools: TOOLS });
  }

  if (message.method === 'tools/call') {
    return handleToolCall(id, message.params, env, bearerKey);
  }

  return rpcError(id, -32601, 'Method not found');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/mcp' && url.pathname !== '/') {
      return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Rota não encontrada' } });
    }

    if (request.method !== 'POST') {
      return jsonResponse(405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Apenas POST é suportado' } });
    }

    const bearerKey = await authenticate(request, env);
    if (!bearerKey) {
      return jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'API key ausente ou inválida' } }, { 'www-authenticate': 'Bearer' });
    }

    const verdict = await checkRateLimit(env, bearerKey);
    if (!verdict.allowed) {
      return jsonResponse(
        429,
        { error: { code: 'RATE_LIMITED', message: 'Limite de requisições excedido', retry_after_seconds: verdict.retryAfterSeconds } },
        { 'retry-after': String(verdict.retryAfterSeconds) },
      );
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse(400, rpcError(null, -32700, 'Parse error'));
    }

    const messages = Array.isArray(payload) ? payload : [payload];
    const responses = [];
    for (const message of messages) {
      const response = await handleMessage(message, env, bearerKey);
      if (response !== null) responses.push(response);
    }

    if (responses.length === 0) {
      return new Response(null, { status: 202, headers: { 'cache-control': 'no-store' } });
    }

    return jsonResponse(200, Array.isArray(payload) ? responses : responses[0]);
  },
};
