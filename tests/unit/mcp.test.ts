import { describe, expect, it } from 'vitest'
import { MODERN_VERSION, parseRequest } from '../../src/main/copilot/mcp-request'
import { mcpConfig } from '../../src/renderer/src/lib/mcp-config'
import { settingsSchema } from '@shared/settings'

const stdio = {
  command: "/Applications/Sam's Studio/Lumacut",
  args: ['/app/out/main/mcp-stdio.js'],
  env: {
    ELECTRON_RUN_AS_NODE: '1',
    LUMACUT_MCP_CONFIG: "/Users/Sam's Studio/mcp.json",
  },
}

describe('MCP client setup', () => {
  it('keeps access off by default and supports older settings files', () => {
    expect(settingsSchema.parse({}).ai.mcp).toBe(false)
    expect(settingsSchema.parse({ ai: { mcp: true } }).ai.mcpReadOnly).toBe(false)
    expect(settingsSchema.parse({ ai: { mcp: true, mcpReadOnly: true } }).ai.mcpReadOnly).toBe(true)
  })

  it('builds the correct stdio envelopes for Claude Desktop and VS Code', () => {
    expect(JSON.parse(mcpConfig('desktop', stdio, false))).toEqual({
      mcpServers: { lumacut: stdio },
    })
    expect(JSON.parse(mcpConfig('vscode', stdio, false))).toEqual({
      servers: { lumacut: { type: 'stdio', ...stdio } },
    })
  })

  it('quotes paths in Claude Code for POSIX shells and PowerShell', () => {
    const command = mcpConfig('code', stdio, false)
    expect(command).toContain("claude mcp add --env 'ELECTRON_RUN_AS_NODE=1'")
    expect(command).toContain(
      "--transport stdio lumacut -- '/Applications/Sam'\\''s Studio/Lumacut'",
    )
    expect(mcpConfig('code', stdio, true)).toContain(
      "'LUMACUT_MCP_CONFIG=/Users/Sam''s Studio/mcp.json'",
    )
    expect(command).not.toContain('Bearer')
  })

  it('escapes paths in the Codex TOML sections', () => {
    const config = mcpConfig('codex', { ...stdio, command: 'C:\\Apps\\Lumacut.exe' }, true)
    expect(config).toContain('[mcp_servers.lumacut]\ncommand = "C:\\\\Apps\\\\Lumacut.exe"')
    expect(config).toContain('[mcp_servers.lumacut.env]\nELECTRON_RUN_AS_NODE = "1"')
  })
})

describe('MCP request validation', () => {
  const request = { jsonrpc: '2.0', id: 0, method: 'tools/call', params: { name: 'get_timeline' } }
  const modern = {
    ...request,
    params: {
      ...request.params,
      _meta: {
        'io.modelcontextprotocol/protocolVersion': MODERN_VERSION,
        'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
        'io.modelcontextprotocol/clientCapabilities': {},
      },
    },
  }
  const headers = {
    'mcp-protocol-version': MODERN_VERSION,
    'mcp-method': 'tools/call',
    'mcp-name': 'get_timeline',
  }

  it('validates older clients with or without a protocol header', () => {
    expect(parseRequest(request, {})).toEqual({ msg: request, modern: false })
    expect(parseRequest(request, { 'mcp-protocol-version': '2025-11-25' })).toEqual({
      msg: request,
      modern: false,
    })
  })

  it('rejects invalid JSON-RPC payloads before they reach the editor', () => {
    for (const value of [
      null,
      false,
      [],
      { ...request, id: {} },
      { ...request, method: 9 },
      { ...request, jsonrpc: '1.0' },
    ]) {
      expect(parseRequest(value, {})).toMatchObject({ error: { error: { code: -32600 } } })
    }
  })

  it('mirrors the current protocol method and tool name, including encoded names', () => {
    expect(parseRequest(modern, headers)).toEqual({ msg: modern, modern: true })
    const encoded = '=?base64?' + Buffer.from('get_timeline').toString('base64') + '?='
    expect(parseRequest(modern, { ...headers, 'mcp-name': encoded })).toEqual({
      msg: modern,
      modern: true,
    })
  })

  it('rejects header mismatches and returns supported versions to unfamiliar clients', () => {
    for (const patch of [
      { 'mcp-name': 'add_marker' },
      { 'mcp-method': 'initialize' },
      { 'mcp-protocol-version': undefined },
    ])
      expect(parseRequest(modern, { ...headers, ...patch })).toMatchObject({
        error: { id: 0, error: { code: -32020 } },
      })
    expect(parseRequest(modern, { ...headers, 'mcp-protocol-version': 'invalid' })).toMatchObject({
      error: {
        id: 0,
        error: {
          code: -32022,
          data: { supported: expect.arrayContaining([MODERN_VERSION]), requested: 'invalid' },
        },
      },
    })
  })
})
