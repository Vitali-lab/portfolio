// Netlify Function: server-side proxy for the portfolio chat.
// Keeps the OpenRouter API key in Netlify env (OPENROUTER_API_KEY), restricts
// CORS to the portfolio origin(s), whitelists fields and caps message sizes.
// Returns a plain OpenAI-compatible JSON response (the chat client has a JSON
// fallback and animates the reply with a typewriter effect).

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
const DEFAULT_ALLOWED_ORIGINS = 'https://vitali-lab.github.io,http://localhost:8765'

function json(statusCode, data, headers) {
  return {
    statusCode,
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    body: JSON.stringify(data),
  }
}

exports.handler = async (event) => {
  const allowed = String(process.env.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  const origin = event.headers?.origin || event.headers?.Origin || ''
  const originAllowed = allowed.includes('*') || !origin || allowed.includes(origin)
  const allowOrigin = allowed.includes('*') ? '*' : originAllowed ? origin : 'null'
  const cors = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
  if (!originAllowed) return json(403, { error: { message: 'Origin not allowed' } }, cors)
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors, body: '' }
  if (event.httpMethod !== 'POST') return json(405, { error: { message: 'Method not allowed' } }, cors)

  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) return json(500, { error: { message: 'OPENROUTER_API_KEY is not set' } }, cors)

  let body
  try {
    body = JSON.parse(event.body || '{}')
  } catch {
    return json(400, { error: { message: 'Invalid JSON body' } }, cors)
  }
  if (!body || !Array.isArray(body.messages) || !body.messages.length) {
    return json(400, { error: { message: 'messages are required' } }, cors)
  }
  const messages = body.messages.slice(-16).map((m) => ({
    role: m && (m.role === 'system' || m.role === 'assistant') ? m.role : 'user',
    content: String((m && m.content) || '').slice(0, 8000),
  }))
  const payload = {
    model: process.env.OPENROUTER_MODEL || (typeof body.model === 'string' && body.model ? body.model.slice(0, 100) : 'openrouter/free'),
    messages,
    stream: false,
    max_completion_tokens: Math.min(Math.max(Number(body.max_completion_tokens) || 900, 64), 2048),
  }
  if (typeof body.reasoning_effort === 'string' && ['low', 'medium', 'high'].includes(body.reasoning_effort)) {
    payload.reasoning_effort = body.reasoning_effort
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 32000)
  try {
    const upstream = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Vitaly portfolio chat',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    const text = await upstream.text()
    return {
      statusCode: upstream.status,
      headers: {
        ...cors,
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
      body: text,
    }
  } catch {
    return json(502, { error: { message: 'Upstream request failed' } }, cors)
  } finally {
    clearTimeout(timer)
  }
}
