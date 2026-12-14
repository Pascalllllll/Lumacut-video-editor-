import type { IncomingHttpHeaders } from 'node:http'
import { z } from 'zod'

export const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
export const MODERN_VERSION = '2026-07-28'
export const VERSIONS = [MODERN_VERSION, ...LEGACY_VERSIONS]

const request = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number().int()]).optional(),
  method: z.string().min(1),
  params: z.looseObject({ _meta: z.looseObject({}).optional() }).optional(),
})

export type RpcRequest = z.infer<typeof request>

function nameHeader(value: string | string[] | undefined) {
  if (typeof value !== 'string') return undefined
  const match = /^=\?base64\?([a-zA-Z0-9+/]*={0,2})\?=$/.exec(value)
  return match ? Buffer.from(match[1]!, 'base64').toString('utf8') : value
}

/** New MCP clients mirror per-request metadata in HTTP headers. Older
 * clients negotiate a version once with initialize and may omit headers. */
export function parseRequest(input: unknown, headers: IncomingHttpHeaders) {
  const parsed = request.safeParse(input)
  const id = parsed.success ? (parsed.data.id ?? null) : null
  const error = (code: number, message: string, data?: unknown) =>
    ({ error: { jsonrpc: '2.0', id, error: { code, message, data } } }) as const
  if (!parsed.success) return error(-32600, 'Invalid Request')
  const msg = parsed.data
  const meta = msg.params?._meta
  const bodyVersion = meta?.['io.modelcontextprotocol/protocolVersion']
  const version = headers['mcp-protocol-version']
  const modern = bodyVersion !== undefined || version === MODERN_VERSION
  if (version !== undefined && (typeof version !== 'string' || !VERSIONS.includes(version)))
    return error(-32022, 'Unsupported protocol version', {
      requested: version,
      supported: VERSIONS,
    })
  if (
    modern &&
    (bodyVersion !== MODERN_VERSION ||
      version !== bodyVersion ||
      headers['mcp-method'] !== msg.method ||
      (msg.method === 'tools/call' &&
        (!headers['mcp-name'] || nameHeader(headers['mcp-name']) !== msg.params?.['name'])))
  )
    return error(-32020, 'Missing or mismatched MCP headers')
  if (
    modern &&
    (!meta?.['io.modelcontextprotocol/clientInfo'] ||
      !meta['io.modelcontextprotocol/clientCapabilities'])
  )
    return error(-32602, 'Missing client metadata')
  return { msg, modern }
}
