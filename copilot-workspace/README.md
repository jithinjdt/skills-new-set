# Copilot setup — Selenium locator harvester

Setup guide for using **GitHub Copilot** (in VS Code, agent mode) to extract Selenium locators from the staging Unified App. The contract Copilot follows lives in [.github/copilot-instructions.md](.github/copilot-instructions.md) and is picked up automatically once you open this folder in VS Code.

**Base URL:** `https://cgn04unifiedappwa001stg.azurewebsites.net`

---

## How it works

Copilot drives a real Chromium browser through the **Playwright MCP server**. You log in manually in that browser (Copilot never sees credentials), then ask for locators by element ("the Save button") or in bulk ("all locators on this page"). Copilot returns Selenium 4 Python inline and saves a markdown file with one section per element to the repo root.

## Prerequisites

- **VS Code** — <https://code.visualstudio.com/>
- **GitHub Copilot** extension with **Copilot Chat (agent mode)** — agent mode is what supports MCP tools
- **Bun** (provides `bunx`, used to launch the Playwright MCP) — <https://bun.sh/>
- **Python 3.10+** and `pip` — only needed when you start writing/running the Selenium tests, not for harvesting locators

### Install Bun

| OS | Command | Default `bunx` path |
|---|---|---|
| **macOS / Linux** | `curl -fsSL https://bun.sh/install \| bash` | `~/.bun/bin/bunx` |
| **Windows (PowerShell)** | `powershell -c "irm bun.sh/install.ps1 \| iex"` | `%USERPROFILE%\.bun\bin\bunx.exe` |
| **Windows (winget)** | `winget install Oven-sh.Bun` | same as above |

Open a new terminal so `PATH` updates, then verify:

```bash
bunx --version
```

## 1. Register the Playwright MCP server in VS Code

`.vscode/mcp.json` is already present in this workspace. The Windows version points at `C:\Users\jithi\.bun\bin\bunx.exe` — change `jithi` if your username is different, or run `where bunx` to confirm the path. On macOS/Linux replace the `command` value with `bunx` (no absolute path needed).

For reference, the file looks like this:

**macOS / Linux:**

```json
{
  "servers": {
    "playwright": {
      "type": "stdio",
      "command": "bunx",
      "args": ["@playwright/mcp@latest", "--browser", "chromium", "--isolated"]
    }
  }
}
```

**Windows:**

```json
{
  "servers": {
    "playwright": {
      "type": "stdio",
      "command": "C:\\Users\\<you>\\.bun\\bin\\bunx.exe",
      "args": ["@playwright/mcp@latest", "--browser", "chromium", "--isolated"]
    }
  }
}
```

About `--isolated`: gives a fresh browser profile each time the MCP server starts. Cookies persist within a session but you'll log in again next time the server restarts. Drop the flag if you want the profile to stick across restarts.

## 2. Enable the server in Copilot

1. Reload VS Code (`Cmd/Ctrl+Shift+P` → "Developer: Reload Window").
2. Open Copilot Chat and switch to **Agent** mode (dropdown at the top of the chat panel).
3. Click the **tools** icon. The `playwright` server should be listed — toggle it **on**. The browser tools (`browser_navigate`, `browser_snapshot`, `browser_evaluate`, `browser_take_screenshot`, `browser_wait_for`, `browser_click`) become available.
4. Copilot will read [.github/copilot-instructions.md](.github/copilot-instructions.md) automatically — no extra step.

## 3. Smoke test

In Copilot Chat (agent mode), ask:

> Get me the locators for `/home/cameras` on staging.

What should happen:

1. Copilot calls `browser_navigate` with the staging URL. A Chromium window pops up.
2. Copilot tells you the page is open and asks you to log in.
3. **You log in manually** in that Chromium window.
4. You reply "I'm in" (or similar). Copilot calls `browser_snapshot`, confirms it's past the login screen, then extracts the locators.
5. You get Selenium 4 Python in the chat **and** a saved file `locators-cameras.md` in the repo root.

If the Chromium window doesn't open, the MCP server isn't registered correctly — re-check step 1, reload VS Code, and confirm `playwright` is toggled on in the agent's tools picker.

## 4. Daily workflow

- **More pages, same chat:** just give the next URL. The browser session stays authenticated; no second login.
- **New chat:** because of `--isolated`, you log in again on the first navigation.
- **Bulk dump every interactive element:** ask "all locators on this page" or "every input on the form." Copilot uses [scripts/dom_dump.js](scripts/dom_dump.js) for this.
- **Specific element:** describe it ("the Save button", "the second row's edit icon"). Copilot uses the accessibility snapshot first, then targeted DOM queries if needed.

## Auth handoff (do not violate)

Copilot **never** asks for credentials, fills the login form, or tries to fetch the URL with `requests`/`fetch`/`curl` (those hit the SSO wall and return junk). You log in by hand in the Chromium window every time. This is the entire point of the workflow.

## Locator priority (reference)

The harvester walks this list and stops at the first strategy producing a unique match:

1. `data-testid`
2. `data-cy`
3. `id` (skip autogenerated: `radix-:r\d+:`, `mui-\d+`, long hex hashes)
4. `name`
5. role + `aria-label`
6. Unique CSS (avoid Tailwind soup and CSS-in-JS hash classes)
7. XPath fallback (`//button[normalize-space()="..."]`)

Uniqueness is verified live (`document.querySelectorAll(sel).length === 1`) before a locator is committed.

## Troubleshooting

- **Tools picker doesn't show `playwright`** — Copilot Chat isn't in agent mode, or `.vscode/mcp.json` has a syntax error. Reload the window and check the Output panel → "GitHub Copilot Chat" for MCP errors.
- **Chromium window opens but is blank** — MCP launched but Chromium is still downloading on first run. Give it 30–60s.
- **`bunx: command not found` (macOS/Linux)** — open a new terminal so the shell picks up the updated `PATH`, or use the absolute path `~/.bun/bin/bunx` in `.vscode/mcp.json`.
- **Copilot tries to use `fetch` or `curl` instead of the browser** — the MCP server isn't enabled in the agent tools picker, or the `playwright` toggle is off. Re-enable and try again.

## What's in this folder

```
copilot-workspace/
├── .github/
│   ├── copilot-instructions.md       # auto-loaded contract for Copilot
│   └── prompts/
│       └── locator-harvester.prompt.md   # /locator-harvester slash prompt
├── .vscode/
│   └── mcp.json                      # Playwright MCP server registration
├── scripts/
│   └── dom_dump.js                   # bulk-dump helper for browser_evaluate
└── README.md
```
