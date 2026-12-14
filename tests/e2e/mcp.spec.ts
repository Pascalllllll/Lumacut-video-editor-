import { spawn } from 'node:child_process'
import { test, expect } from './fixtures'

test('MCP presets, read-only access, token rotation and external review work without a model', async ({
  app,
  page,
}) => {
  await page.getByRole('button', { name: 'Settings' }).click()
  const mcp = page.getByRole('checkbox', { name: /^Let other AI tools edit this project/ })
  await expect(mcp).not.toBeChecked()
  await page.getByRole('checkbox', { name: /^Apply copilot changes without review/ }).check()
  await mcp.check()
  await expect(page.getByText(/^Listening at http:\/\/127\.0\.0\.1:\d+\/mcp$/)).toBeVisible()
  const client = page.getByLabel('Client', { exact: true })
  await expect(client).toHaveValue('desktop')
  await client.selectOption('code')
  await expect(page.getByRole('button', { name: 'Copy command' })).toBeVisible()
  const readOnly = page.getByRole('checkbox', { name: /^Read-only access/ })
  await readOnly.check()
  await expect(readOnly).toBeEnabled()
  const getStatus = () => page.evaluate(() => window.lumacut.invoke('mcp:status'))
  const status = await getStatus()
  const rpc = async (method: string, params: object, headers: Record<string, string> = {}) => {
    const res = await fetch(status.url!, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${status.token}`,
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    return { status: res.status, json: res.ok ? await res.json() : null }
  }
  expect((await rpc('ping', {}, { origin: 'https://example.org' })).status).toBe(403)
  expect((await rpc('ping', {}, { authorization: 'Bearer wrong' })).status).toBe(401)
  const list = await rpc('tools/list', {})
  expect(list.json.result.tools).toHaveLength(7)
  expect(list.json.result.tools).toContainEqual(expect.objectContaining({ name: 'search_assets' }))
  const assets = await rpc('tools/call', {
    name: 'search_assets',
    arguments: { query: 'Dusk Orbit' },
  })
  expect(assets.json.result.content[0].text).toContain('dusk-orbit')
  expect(list.json.result.tools).toContainEqual(expect.objectContaining({ name: 'get_timeline' }))
  const marker = { name: 'add_marker', arguments: { time: 0, name: 'Preview' } }
  const exportRequest = { name: 'export', arguments: { path: 'preview.mp4' } }
  const addAsset = { name: 'add_asset', arguments: { asset_id: 'dusk-orbit', at: 0 } }
  for (const args of [marker, exportRequest, addAsset])
    expect((await rpc('tools/call', args)).json.error.message).toContain('read-only')
  await readOnly.uncheck()
  await expect(readOnly).toBeEnabled()
  await page.keyboard.press('Escape')
  const pending = rpc('tools/call', marker)
  const review = page.getByRole('dialog', { name: 'An AI tool wants to edit the project' })
  await expect(review).toBeVisible()
  expect((await rpc('tools/call', marker)).json.error.message).toContain('pending')
  await review.getByRole('button', { name: 'Apply' }).click()
  expect((await pending).json.result.isError).toBe(false)

  // The client cannot pick an output directory or start an export silently.
  await app.evaluate(({ dialog }) => {
    dialog.showSaveDialog = (async () => ({
      canceled: true,
      filePath: '',
    })) as typeof dialog.showSaveDialog
  })
  expect((await rpc('tools/call', exportRequest)).json.result.content[0].text).toContain(
    'cancelled',
  )

  const bridge = spawn(status.stdio.command, status.stdio.args, {
    env: { ...process.env, ...status.stdio.env },
  })
  const out: string[] = []
  bridge.stdout.on('data', (chunk: Buffer) => out.push(chunk.toString()))
  const request = (id: number, method: string, params: object) =>
    bridge.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  try {
    const _meta = {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
      'io.modelcontextprotocol/clientCapabilities': {},
    }
    request(2, 'server/discover', { _meta })
    await expect.poll(() => out.join(''), { timeout: 15_000 }).toContain('"supportedVersions"')
    await page.evaluate(() => window.lumacut.invoke('mcp:new-token'))
    expect((await getStatus()).token).not.toBe(status.token)
    expect((await rpc('ping', {})).status).toBe(401)
    request(3, 'tools/call', { _meta, name: 'get_timeline', arguments: {} })
    await expect.poll(() => out.join('')).toContain('Preview')
  } finally {
    bridge.stdin.end()
  }
})
