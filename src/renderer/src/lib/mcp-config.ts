import type { IpcResponse } from '@shared/ipc'

export type McpClient = 'desktop' | 'code' | 'codex' | 'vscode'

/** All presets launch the local bridge. The bearer token never enters the
 * generated settings, shell arguments or terminal history. */
export function mcpConfig(
  client: McpClient,
  stdio: IpcResponse<'mcp:status'>['stdio'],
  windows: boolean,
) {
  if (client === 'code') {
    const quote = (s: string) => "'" + s.replaceAll("'", windows ? "''" : "'\\''") + "'"
    const env = Object.entries(stdio.env).map(([key, value]) => quote(`${key}=${value}`))
    const run = [stdio.command, ...stdio.args].map(quote)
    return `claude mcp add --env ${env.join(' ')} --transport stdio lumacut -- ${run.join(' ')}`
  }
  if (client === 'codex')
    return [
      '[mcp_servers.lumacut]',
      `command = ${JSON.stringify(stdio.command)}`,
      `args = ${JSON.stringify(stdio.args)}`,
      '',
      '[mcp_servers.lumacut.env]',
      ...Object.entries(stdio.env).map(([key, value]) => `${key} = ${JSON.stringify(value)}`),
    ].join('\n')
  return JSON.stringify(
    client === 'vscode'
      ? { servers: { lumacut: { type: 'stdio', ...stdio } } }
      : { mcpServers: { lumacut: stdio } },
    null,
    2,
  )
}
