/*
 * The client launches Lumacut with ELECTRON_RUN_AS_NODE=1 and this file.
 * Resolve the live port and token for each request so clients survive rotation.
 * Keep stdout exclusively for one-line JSON-RPC responses.
 */
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

type Config = { port: number; token: string }
type Message = {
  id?: number | string
  method: string
  params?: { requestId?: number | string; name?: string; _meta?: Record<string, unknown> }
}

function config(): Config | null {
  try {
    const c = JSON.parse(readFileSync(process.env['LUMACUT_MCP_CONFIG'] ?? '', 'utf8')) as Config
    if (
      Number.isInteger(c.port) &&
      c.port > 0 &&
      c.port <= 65535 &&
      typeof c.token === 'string' &&
      /^[a-f0-9]{48}$/.test(c.token)
    )
      return c
  } catch {
    // The app has not published its address yet.
  }
  return null
}

const unavailable = 'Open Lumacut and enable MCP in Settings > AI.'
const pending = new Map<number | string, AbortController>()

function reply(id: unknown, message: string) {
  if (id === undefined || id === null) return
  process.stdout.write(
    `${JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message } })}\n`,
  )
}

async function forward(line: string, msg: Message) {
  const { id, method, params } = msg
  if (method === 'notifications/cancelled' && params?.requestId !== undefined) {
    pending.get(params.requestId)?.abort()
    return
  }
  const c = config()
  if (!c) return reply(id, unavailable)
  const controller = new AbortController()
  if (id !== undefined) pending.set(id, controller)
  try {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${c.token}`,
    }
    const version = params?._meta?.['io.modelcontextprotocol/protocolVersion']
    if (typeof version === 'string') {
      headers['mcp-protocol-version'] = version
      headers['mcp-method'] = method
      if (method === 'tools/call' && typeof params?.name === 'string')
        headers['mcp-name'] = /^[\w.-]+$/.test(params.name)
          ? params.name
          : `=?base64?${Buffer.from(params.name).toString('base64')}?=`
    }
    const res = await fetch(`http://127.0.0.1:${c.port}/mcp`, {
      method: 'POST',
      redirect: 'error',
      signal: controller.signal,
      headers,
      body: line,
    })
    if (res.status === 202 || id === undefined) return
    if (res.status === 401) return reply(id, 'MCP credentials changed. Reconnect to Lumacut.')
    const response = (await res.json()) as { id?: unknown; jsonrpc?: unknown }
    if (response?.jsonrpc === '2.0' && response.id === id)
      process.stdout.write(`${JSON.stringify(response)}\n`)
    else reply(id, `Unexpected MCP response (HTTP ${res.status}).`)
  } catch {
    if (!controller.signal.aborted) reply(id, unavailable)
  } finally {
    if (id !== undefined && pending.get(id) === controller) pending.delete(id)
  }
}

const lines = createInterface({ input: process.stdin })
lines.on('line', (line) => {
  if (!line.trim()) return
  try {
    const msg = JSON.parse(line) as Message
    if (typeof msg?.method === 'string') void forward(line, msg)
  } catch {
    // No valid request id to answer.
  }
})
lines.on('close', () => {
  for (const controller of pending.values()) controller.abort()
})
