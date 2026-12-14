# Connect an AI client to Lumacut

Open a project, then go to **Settings → AI** and turn on **Let other AI tools edit this project (MCP)**. Keep Lumacut open. No API key or model is needed in Lumacut for this connection. Your client may require an account, model or subscription.

For a first connection, turn on **Read-only access**. The client can inspect the timeline, captions, clip details, project summary, media list, built-in assets and sample frames. It cannot edit or export in this mode. Refresh the client’s tools after changing this setting.

## Choose your client

Use the **Client** menu in Lumacut. Each preset launches Lumacut’s bundled [stdio bridge](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) on the same computer. It reads the current address and token locally. The generated snippets contain local paths. Keep them in your personal client settings.

| Client                                                                               | Where to put the copied settings                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Claude Desktop](https://modelcontextprotocol.io/docs/develop/connect-local-servers) | Choose **Claude Desktop / stdio → Copy config**. In the desktop app, open **Settings → Developer → Edit Config**. Paste the JSON into an empty config, or merge just the `lumacut` entry into the existing `mcpServers` object. Save, fully quit Claude and restart it. |
| [Claude Code](https://code.claude.com/docs/en/mcp)                                   | Choose **Claude Code → Copy command**. Run it in the terminal for your project, using PowerShell on Windows or a POSIX shell on macOS or Linux. Check with `claude mcp get lumacut`. The command uses the CLI’s default local scope.                                    |
| [Codex](https://developers.openai.com/codex/mcp/)                                    | Choose **Codex → Copy config**. Add the two TOML sections to `~/.codex/config.toml`. Replace existing Lumacut sections if present. Restart Codex and check `/mcp`.                                                                                                      |
| [VS Code](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)     | Choose **VS Code → Copy config**. Merge the `lumacut` entry into `servers` in your user `mcp.json`. Start the server in VS Code.                                                                                                                                        |
| Other desktop clients                                                                | For clients that use `mcpServers`, use the Claude Desktop preset. For a form, copy its command, arguments and both environment variables exactly.                                                                                                                       |

Try asking your client to **use Lumacut to list the tracks, total duration and any muted audio tracks**. It can call `get_timeline` to answer.

## Review edits

Turn off **Read-only access**, reconnect the client and try **add a marker called Intro at 2 seconds**. Review the change in Lumacut and choose **Apply** or decline it. Each approved edit is one undo step. Changing the project or active timeline while a proposal is pending invalidates it. Wait for one edit to finish before requesting another.

External edits always need review, even when automatic changes are enabled for the built-in copilot. For MP4 exports, the client suggests a filename. You choose the destination in Lumacut, which checks for an existing file before queuing the export.

## Music and motion graphics

Try **find cinematic music and add it at 0 seconds, trimming it to the video**. The client can call `search_assets` with a query and optional kind (`music`, `sfx`, or `motion`), then `add_asset` with the returned `asset_id`, `at` in seconds and optional `trim_music`. Music trimming fades the end of shortened tracks. The weekly music ID changes each Monday UTC. Only the current catalog is available for new placements.

## Privacy and troubleshooting

- MCP starts disabled. Once enabled, it follows whichever project you open. Turn it off before opening sensitive material. The server listens on `127.0.0.1` only. Avoid port forwarding.
- A connected client may send project contents to its model provider. **Local only** controls Lumacut’s built-in copilot. Check your external client’s privacy settings separately.
- If the client supports only [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http), open **Manual HTTP connection**. Use **Copy URL** and configure the `Authorization` header with `Bearer ` followed by the value from **Copy token**. Store it in the client’s secret store. Keep it out of chats, screenshots, shared files and shell history.
- **New token** revokes the previous HTTP token. Update direct HTTP clients. Stdio clients reread the token for each request. To remove their access, remove the client configuration and disable MCP in Lumacut.
- If a client cannot launch the bridge, check that Lumacut is open and MCP shows a listening address. Copy the preset again after moving or updating the app. Portable builds may use a temporary application path that changes on restart. Use direct HTTP if your client supports it.
