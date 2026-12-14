import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { app } from 'electron'
import type { Command } from '@engine/commands'
import type { Project } from '@engine/model'
import { runTool, toolSpecs, type ToolSession } from '../../ai/tools'
import { mainServices } from './agent'
import { LEGACY_VERSIONS, parseRequest, VERSIONS, type RpcRequest } from './mcp-request'

/** Local MCP server. Every edit from an external client needs review. */
export type McpHost = {
  readOnly(): boolean
  snapshot(signal: AbortSignal): Promise<{ project: Project; sequenceId: string; revision: string }>
  apply(commands: Command[], label: string, revision: string, signal: AbortSignal): Promise<boolean>
  exportTo(project: Project, sequenceId: string, path: string, signal: AbortSignal): Promise<string>
}

export type McpConfig = { port: number; token: string }

const configFile = () => join(app.getPath('userData'), 'mcp.json')
const readTools = new Set([
  'get_project_summary',
  'get_timeline',
  'get_clip',
  'get_transcript',
  'search_media',
  'search_assets',
  'sample_frames',
])

export async function loadMcpConfig(): Promise<McpConfig> {
  try {
    const c = JSON.parse(await readFile(configFile(), 'utf8')) as McpConfig
    if (
      Number.isInteger(c.port) &&
      c.port >= 0 &&
      c.port <= 65535 &&
      typeof c.token === 'string' &&
      /^[a-f0-9]{48}$/.test(c.token)
    )
      return c
  } catch {
    // Rewritten below.
  }
  return saveMcpConfig({ port: 0, token: randomBytes(24).toString('hex') })
}

async function saveMcpConfig(c: McpConfig): Promise<McpConfig> {
  const tmp = `${configFile()}.${randomBytes(8).toString('hex')}.tmp`
  await writeFile(tmp, JSON.stringify(c), { flag: 'wx', mode: 0o600 })
  await rename(tmp, configFile())
  return c
}

export async function newMcpToken(): Promise<McpConfig> {
  const c = await loadMcpConfig()
  return saveMcpConfig({ ...c, token: randomBytes(24).toString('hex') })
}

let server: Server | null = null
let current: McpConfig | null = null

export function mcpAddress(): McpConfig | null {
  return server ? current : null
}

export async function startMcp(host: McpHost): Promise<McpConfig> {
  if (server && current) return current
  const config = await loadMcpConfig()
  const srv = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
    if (server !== srv) return send(res, 503)
    void handle(req, res, host).catch(() => {
      if (!res.headersSent) send(res, 500)
    })
  })
  srv.maxConnections = 32
  const listen = (port: number) =>
    new Promise<number>((resolve, reject) => {
      srv.once('error', reject)
      srv.listen(port, '127.0.0.1', () => {
        srv.off('error', reject)
        resolve((srv.address() as AddressInfo).port)
      })
    })
  try {
    const port = await listen(config.port).catch(() => listen(0))
    current = await saveMcpConfig({ port, token: config.token })
    server = srv
    return current
  } catch (error) {
    srv.close()
    throw error
  }
}

export async function stopMcp() {
  const srv = server
  server = null
  current = null
  if (srv)
    await new Promise<void>((resolve) => {
      srv.close(() => resolve())
      srv.closeAllConnections()
    })
}

function send(res: ServerResponse, status: number, body?: unknown) {
  if (res.destroyed) return
  res.setHeader('cache-control', 'no-store')
  res.writeHead(status, body === undefined ? {} : { 'content-type': 'application/json' })
  res.end(body === undefined ? undefined : JSON.stringify(body))
}

function authorized(req: IncomingMessage): boolean {
  const header = req.headers.authorization ?? ''
  const given = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '')
  const expected = Buffer.from(current?.token ?? '')
  return given.length === expected.length && expected.length > 0 && timingSafeEqual(given, expected)
}

/** Native clients have no Origin. Restrict browser requests to the server's own origin. */
function originAllowed(req: IncomingMessage): boolean {
  const { origin, host } = req.headers
  const port = req.socket.localPort
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false
  return origin === undefined || origin === `http://${host}`
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length
    if (size > 8 * 1024 * 1024) throw new Error('too large')
    chunks.push(c)
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function handle(req: IncomingMessage, res: ServerResponse, host: McpHost) {
  if (!originAllowed(req)) return send(res, 403)
  if (req.url !== '/mcp') return send(res, 404)
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST')
    return send(res, 405)
  }
  if (!authorized(req)) return send(res, 401, { error: 'unauthorized' })
  if (req.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
    return send(res, 415)
  let input: unknown
  try {
    input = JSON.parse(await readBody(req))
  } catch {
    return send(res, 400, {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' },
    })
  }
  const parsed = parseRequest(input, req.headers)
  if ('error' in parsed) return send(res, 400, parsed.error)
  const { msg, modern } = parsed
  if (msg.id === undefined) return send(res, 202)
  const controller = new AbortController()
  res.once('close', () => controller.abort())
  if (res.destroyed || !authorized(req)) return send(res, 401)
  try {
    const result = await dispatch(msg, host, controller.signal)
    if (modern) {
      Object.assign(result, {
        resultType: 'complete',
        _meta: { 'io.modelcontextprotocol/serverInfo': serverInfo() },
      })
    }
    send(res, 200, { jsonrpc: '2.0', id: msg.id, result })
  } catch (error) {
    const code = error instanceof RpcError ? error.code : -32603
    const message =
      error instanceof RpcError ? error.message : 'Lumacut could not complete the request.'
    send(res, modern && code === -32601 ? 404 : 200, {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code, message },
    })
  }
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message)
  }
}

const serverInfo = () => ({ name: 'lumacut', version: app.getVersion() })
const instructions =
  'Lumacut works with the project open in the editor. Call get_timeline first for clip ids. Times are seconds. Send one edit at a time and wait for the user to review it in Lumacut.'

let editing = false
let activeCalls = 0

async function dispatch(msg: RpcRequest, host: McpHost, signal: AbortSignal) {
  switch (msg.method) {
    case 'server/discover':
      return { supportedVersions: VERSIONS, capabilities: { tools: {} }, instructions }
    case 'initialize': {
      const asked = msg.params?.['protocolVersion']
      return {
        protocolVersion:
          typeof asked === 'string' && LEGACY_VERSIONS.includes(asked) ? asked : LEGACY_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: serverInfo(),
        instructions,
      }
    }
    case 'ping':
      return {}
    case 'tools/list':
      return {
        tools: toolSpecs()
          .filter((t) => !host.readOnly() || readTools.has(t.name))
          .map((t) => ({
            name: t.name,
            description:
              t.name === 'export'
                ? 'Ask the user where to export an MP4. Supply a suggested filename in path.'
                : t.description,
            inputSchema: t.parameters,
            annotations: { readOnlyHint: readTools.has(t.name) },
          })),
      }
    case 'tools/call': {
      const name = msg.params?.['name']
      if (typeof name !== 'string' || !name) throw new RpcError(-32602, 'A tool name is required.')
      const read = readTools.has(name)
      if (!read && host.readOnly()) throw new RpcError(-32602, 'Lumacut MCP is read-only.')
      if (!read && editing) throw new RpcError(-32602, 'Wait for the pending edit to finish.')
      // Snapshots clone the entire timeline. Bound both memory use and the
      // number of concurrent frame extraction jobs on large projects.
      if (activeCalls >= 4) throw new RpcError(-32000, 'Lumacut is busy. Try again shortly.')
      activeCalls++
      if (!read) editing = true
      try {
        const { project, sequenceId, revision } = await host.snapshot(signal)
        signal.throwIfAborted()
        const session: ToolSession = {
          project,
          sequenceId,
          commands: [],
          services: {
            ...mainServices(),
            exportTo: (p, s, path) => host.exportTo(p, s, path, signal),
          },
          exportAfterApply: false,
        }
        const r = await runTool(session, name, msg.params?.['arguments'] ?? {})
        signal.throwIfAborted()
        if (!r.error && session.commands.length) {
          if (
            read ||
            host.readOnly() ||
            !(await host.apply(session.commands, name.replace(/_/g, ' '), revision, signal))
          ) {
            return {
              content: [
                {
                  type: 'text',
                  text: 'This edit was declined or the project changed. Nothing was applied.',
                },
              ],
              isError: true,
            }
          }
        }
        return {
          content: [
            { type: 'text', text: r.text },
            ...(r.images ?? []).map((data) => ({ type: 'image', data, mimeType: 'image/jpeg' })),
          ],
          isError: r.error ?? false,
        }
      } finally {
        activeCalls--
        if (!read) editing = false
      }
    }
    default:
      throw new RpcError(-32601, 'Method not found')
  }
}
