import { useEffect, useState } from 'react'
import type { IpcResponse } from '@shared/ipc'
import { t } from '../i18n'
import { mcpConfig, type McpClient } from '../lib/mcp-config'
import { notify } from '../state/notices'
import { useSettings } from '../state/settings'
import styles from './SettingsDialog.module.css'

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify('info', t('ai.copied'))
  } catch {
    notify('error', t('ai.copyFailed'))
  }
}

export function McpSection() {
  const ai = useSettings((s) => s.settings.ai)
  const update = useSettings((s) => s.update)
  const [status, setStatus] = useState<IpcResponse<'mcp:status'> | null>(null)
  const [client, setClient] = useState<McpClient>('desktop')
  const [busy, setBusy] = useState(false)
  const windows = window.lumacut.platform === 'win32'

  useEffect(() => {
    let active = true
    void window.lumacut.invoke('mcp:status').then((s) => {
      if (active) setStatus(s)
    })
    return () => {
      active = false
    }
  }, [])

  const change = async (patch: { mcp?: boolean; mcpReadOnly?: boolean } | 'rotate') => {
    setBusy(true)
    try {
      if (patch === 'rotate') await window.lumacut.invoke('mcp:new-token')
      else await update({ ai: { ...ai, ...patch } })
      setStatus(await window.lumacut.invoke('mcp:status'))
    } catch {
      notify('error', t('ai.mcpFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <label className={styles.checkRow}>
        <input
          type="checkbox"
          checked={ai.mcp}
          disabled={busy}
          onChange={(e) => void change({ mcp: e.target.checked })}
        />
        <span>
          {t('ai.mcp')}
          <span className={styles.modelMeta}>{t('ai.mcpHint')}</span>
        </span>
      </label>
      {ai.mcp && status && !status.running && !busy ? (
        <p role="alert" className={styles.modelError}>
          {t('ai.mcpFailed')}
        </p>
      ) : null}
      {ai.mcp && status?.running && status.url && status.token ? (
        <div className={styles.mcp}>
          <label className={styles.checkRow}>
            <input
              type="checkbox"
              checked={ai.mcpReadOnly}
              disabled={busy}
              onChange={(e) => void change({ mcpReadOnly: e.target.checked })}
            />
            <span>
              {t('ai.mcpReadOnly')}
              <span className={styles.modelMeta}>{t('ai.mcpReadOnlyHint')}</span>
            </span>
          </label>
          <div className={styles.row}>
            <label htmlFor="mcp-client" className={styles.label}>
              {t('ai.mcpClient')}
            </label>
            <select
              id="mcp-client"
              className={styles.select}
              value={client}
              onChange={(e) => setClient(e.target.value as McpClient)}
            >
              <option value="desktop">Claude Desktop / stdio</option>
              <option value="code">Claude Code</option>
              <option value="codex">Codex</option>
              <option value="vscode">VS Code</option>
            </select>
            <button
              type="button"
              className={styles.button}
              onClick={() => void copy(mcpConfig(client, status.stdio, windows))}
            >
              {client === 'code' ? t('ai.copyClaudeCode') : t('ai.copyStdio')}
            </button>
          </div>
          <span className={styles.note}>
            {client === 'code' && windows ? t('ai.mcpPowerShell') : t(`ai.mcpHelp.${client}`)}
          </span>
          <span className={styles.modelMeta}>{t('ai.mcpAt', { url: status.url })}</span>
          <details>
            <summary>{t('ai.mcpManual')}</summary>
            <p className={styles.modelMeta}>{t('ai.mcpTokenHint')}</p>
            <div className={styles.inlineGroup}>
              <button
                type="button"
                className={styles.button}
                onClick={() => void copy(status.url!)}
              >
                {t('ai.copyUrl')}
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={busy}
                onClick={() => void copy(status.token!)}
              >
                {t('ai.copyToken')}
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={busy}
                onClick={() => void change('rotate')}
              >
                {t('ai.newToken')}
              </button>
            </div>
          </details>
        </div>
      ) : null}
    </>
  )
}
