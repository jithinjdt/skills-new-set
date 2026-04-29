# Selenium locator harvester — Unified App (staging)

Selenium test automation for the staging instance of the Unified App. Two AI assistants are wired up to extract locators from live, authenticated pages — **Claude Code** (via the `selenium-locator-harvester` skill) and **GitHub Copilot** (via [.github/copilot-instructions.md](.github/copilot-instructions.md)). Both drive a real Chromium browser through the **Playwright MCP server** so the user can log in manually and the assistant never sees credentials.

**Base URL:** `https://cgn04unifiedappwa001stg.azurewebsites.net`

> **Copilot-only setup?** See [README-copilot.md](README-copilot.md). This README covers both assistants.

---

## Prerequisites

- **Python 3.10+** — <https://www.python.org/downloads/>
- **Bun** (provides `bunx`, used to launch the Playwright MCP) — <https://bun.sh/>
- **VS Code** with one or both of:
  - **Claude Code** extension (uses [.claude/skills/selenium-locator-harvester/](.claude/skills/selenium-locator-harvester/))
  - **GitHub Copilot** with agent/MCP support (uses [.github/copilot-instructions.md](.github/copilot-instructions.md))

### Install Bun

| OS | Command | Default `bunx` path |
|---|---|---|
| **macOS / Linux** | `curl -fsSL https://bun.sh/install \| bash` | `~/.bun/bin/bunx` |
| **Windows (PowerShell)** | `powershell -c "irm bun.sh/install.ps1 \| iex"` | `%USERPROFILE%\.bun\bin\bunx.exe` |
| **Windows (winget)** | `winget install Oven-sh.Bun` | same as above |

The installer adds Bun to your `PATH`. Open a new terminal and confirm:

```bash
bunx --version
```

## 1. Python test toolchain

```bash
python -m venv .venv
```

Activate it:

| Shell | Command |
|---|---|
| macOS / Linux (bash, zsh) | `source .venv/bin/activate` |
| Windows (cmd) | `.venv\Scripts\activate.bat` |
| Windows (PowerShell) | `.venv\Scripts\Activate.ps1` |
| Windows (Git Bash) | `source .venv/Scripts/activate` |

Then:

```bash
pip install selenium pytest
```

The Selenium tests will use the Page Object Model. Locators live in `pages/{page_name}.py` as class attributes (e.g. `CamerasPage.SAVE_BUTTON = (By.CSS_SELECTOR, '[data-testid="save-camera"]')`). The harvester writes those locators into `locators-{page-slug}.md` files at the repo root — copy them into the page objects from there.

## 2. Playwright MCP server

The MCP server runs as a child process and exposes browser tools (`browser_navigate`, `browser_snapshot`, `browser_evaluate`, ...) to the AI assistant. You don't install it manually — `bunx` fetches and runs the latest version on demand:

```bash
bunx @playwright/mcp@latest --browser chromium --isolated
```

`--isolated` gives a fresh browser profile every time the MCP server starts. Cookies persist within one session, but you'll log in again next time the server restarts. Drop the flag if you want the profile to stick across restarts.

You don't need to run this command yourself — Claude Code / Copilot launches it for you once registered.

## 3. Register the MCP server

### For Claude Code

One-time registration via the `claude` CLI:

| OS | Command |
|---|---|
| **macOS / Linux** | `claude mcp add playwright -- bunx @playwright/mcp@latest --browser chromium --isolated` |
| **Windows** | `claude mcp add playwright -- "C:\Users\<you>\.bun\bin\bunx.exe" @playwright/mcp@latest --browser chromium --isolated` |

Replace `<you>` with your Windows username (or run `where bunx` / `which bunx` to confirm the path).

Verify:

```bash
claude mcp list
```

You should see `playwright` listed. The browser tools (`browser_navigate`, `browser_snapshot`, `browser_evaluate`, etc.) are auto-approved when the skill calls them — no permission prompts mid-session.

### For GitHub Copilot (VS Code)

Create `.vscode/mcp.json` in this workspace.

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

Reload the window. In Copilot Chat (agent mode), the Playwright tools will appear in the tools picker — enable `playwright`. Copilot will pick up [.github/copilot-instructions.md](.github/copilot-instructions.md) automatically.

## 4. First run — smoke test

Open Claude Code or Copilot Chat in this workspace and ask:

> Get me the locators for `/home/cameras` on staging.

Expected behavior:

1. The assistant calls `browser_navigate` to open the staging URL. A Chromium window pops up.
2. It tells you the page is open and asks you to log in.
3. **You log in manually** in that Chromium window.
4. You reply "I'm in" (or similar). The assistant calls `browser_snapshot` to confirm it's past the login screen, then extracts the locators.
5. You get Selenium Python inline in chat **and** a saved `locators-cameras.md` file in the repo root.

If the Chromium window doesn't open, the MCP isn't registered correctly — re-check step 3.

## 5. Daily workflow

- **Same conversation, more pages:** just give the next URL. The browser session stays authenticated; no second login.
- **New conversation:** because of `--isolated`, you log in again on the first navigation.
- **Bulk dump every interactive element:** ask "all locators on this page" or "every input on the form." The harvester runs [.claude/skills/selenium-locator-harvester/scripts/dom_dump.js](.claude/skills/selenium-locator-harvester/scripts/dom_dump.js) under the hood.
- **Specific element:** describe it ("the Save button", "the second row's edit icon"). The assistant uses the accessibility snapshot first, then targeted DOM queries if needed.

## Auth handoff (do not violate)

The assistant **never** asks for credentials, fills the login form, or tries to fetch the URL with `requests`/`fetch`/`curl` (those hit the SSO wall and return junk). You log in by hand in the Chromium window every time. This is the entire point of the workflow.

## Files in this repo

- [README.md](README.md) — this file (covers Claude Code + Copilot)
- [README-copilot.md](README-copilot.md) — Copilot-only setup
- [CLAUDE.md](CLAUDE.md) — project rules for Claude Code
- [.github/copilot-instructions.md](.github/copilot-instructions.md) — project rules for GitHub Copilot
- [.claude/skills/selenium-locator-harvester/SKILL.md](.claude/skills/selenium-locator-harvester/SKILL.md) — the harvester skill (workflow, locator priority, output format)
- [.claude/skills/selenium-locator-harvester/scripts/dom_dump.js](.claude/skills/selenium-locator-harvester/scripts/dom_dump.js) — bulk-dump function passed to `browser_evaluate`
- `locators-*.md` — generated locator inventories (one per page or one combined, your choice)
- `pages/` — Selenium Page Object Model classes (created as you build out tests)
- `tests/` — pytest test cases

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
