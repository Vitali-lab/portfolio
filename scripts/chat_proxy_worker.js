/**
 * Cloudflare Worker proxy for the phone chat (hides the provider API key).
 *
 * Deploy:
 *   1. npm i -g wrangler && wrangler login
 *   2. wrangler secret put OPENROUTER_API_KEY # key from https://openrouter.ai/workspaces/default/keys
 *   3. wrangler deploy chat_proxy_worker.js   # copy the printed https://chat-proxy.<account>.workers.dev URL
 *   4. Put that URL in viewer/chat-config.js as proxyUrl (apiKey can stay empty).
 *
 * Optional vars (wrangler.toml [vars] or dashboard):
 *   ALLOWED_ORIGINS = "https://vitali-lab.github.io,http://localhost:8765"  # comma list; default "*" (no cookies are used)
 *   GROQ_MODEL      = "openrouter/free"               # force a model, ignoring the client
 *
 * Fallback provider: if OPENROUTER_API_KEY is not set but GROQ_API_KEY is,
 * the worker forwards to Groq instead (https://api.groq.com/openai/v1/...).
 *
 * The browser sends the same OpenAI-compatible body as direct calls; the
 * worker whitelists fields, caps message sizes and streams the SSE response back.
 * Rate limiting: add a Cloudflare Rate Limiting rule for /chat (free plan allows one).
 */
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'

export default {
  async fetch(request, env) {
    const allowedList = String(env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || '*')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    const requestOrigin = request.headers.get('Origin') || ''
    const originAllowed = allowedList.includes('*') || !requestOrigin || allowedList.includes(requestOrigin)
    const allowOrigin = allowedList.includes('*') ? '*' : originAllowed ? requestOrigin : 'null'
    const cors = {
      'Access-Control-Allow-Origin': allowOrigin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    }
    if (!originAllowed) return json({ error: { message: 'Origin not allowed' } }, 403, cors)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return json({ error: { message: 'Method not allowed' } }, 405, cors)

    const upstreamUrl = env.OPENROUTER_API_KEY ? OPENROUTER_URL : GROQ_URL
    const apiKey = env.OPENROUTER_API_KEY || env.GROQ_API_KEY
    if (!apiKey) return json({ error: { message: 'OPENROUTER_API_KEY secret is not set' } }, 500, cors)

    let body
    try {
      body = await request.json()
    } catch {
      return json({ error: { message: 'Invalid JSON body' } }, 400, cors)
    }
    if (!body || !Array.isArray(body.messages) || !body.messages.length) {
      return json({ error: { message: 'messages are required' } }, 400, cors)
    }
    const messages = body.messages.slice(-16).map((m) => ({
      role: m && (m.role === 'system' || m.role === 'assistant') ? m.role : 'user',
      content: String((m && m.content) || '').slice(0, 8000),
    }))

    const payload = {
      model: env.GROQ_MODEL || (typeof body.model === 'string' && body.model ? body.model.slice(0, 100) : 'openrouter/free'),
      messages,
      stream: body.stream !== false,
      max_completion_tokens: Math.min(Math.max(Number(body.max_completion_tokens) || 900, 64), 2048),
    }
    if (typeof body.reasoning_effort === 'string' && ['low', 'medium', 'high'].includes(body.reasoning_effort)) {
      payload.reasoning_effort = body.reasoning_effort
    }

    const upstream = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Vitaly portfolio chat',
      },
      body: JSON.stringify(payload),
    })

    const headers = new Headers(cors)
    headers.set('Content-Type', upstream.headers.get('Content-Type') || 'application/json')
    headers.set('Cache-Control', 'no-store')
    return new Response(upstream.body, { status: upstream.status, headers })
  },
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' },
  })
}
