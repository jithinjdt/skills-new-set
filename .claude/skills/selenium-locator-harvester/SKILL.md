---
name: selenium-locator-harvester
description: Extract Selenium locators (CSS selectors, XPath, By.id, By.name, By.cssSelector) from web pages opened in a Playwright-driven Chromium browser. Use this skill whenever the user wants to get locators, selectors, or test identifiers from any web page — especially internal or authenticated apps where the user logs in manually before extraction. Triggers on phrases like "find the locator for", "get me the selector", "extract Selenium locators", "what's the XPath for", "I'm logged in now, get me locators", "generate locators for the form", or any time the user pastes a URL and asks for element identifiers. Also use when the user wants to bulk-dump every interactive element (inputs, buttons, links, selects) on a page for test automation.
---

# Selenium Locator Harvester

Extracts Selenium-friendly locators from live web pages running in a Playwright MCP browser. The user opens the browser to an authenticated app, logs in themselves (so credentials never touch the agent), and then asks for locators — either by describing a specific element or by requesting a bulk dump of everything interactive on the page.

## Required tools

This skill depends on the **Playwright MCP server** (`@playwright/mcp`). The relevant tools:

- `mcp__playwright__browser_navigate` — open a URL in the browser
- `mcp__playwright__browser_snapshot` — accessibility/ARIA tree of the current page (use this for the "structured view" — preferred for finding elements by role and visible label)
- `mcp__playwright__browser_evaluate` — run JS in the page; the workhorse for querying the DOM and reading attributes. Takes a `function` parameter that must be a function expression like `() => { ... }`, **not** an IIFE.
- `mcp__playwright__browser_take_screenshot` — fallback when the snapshot misses a visual element
- `mcp__playwright__browser_wait_for` — wait for content to appear before extraction

If the Playwright MCP isn't connected, ask the user to start it (it's typically launched as `bunx @playwright/mcp@latest --browser chromium --headed`) before continuing. Do not substitute `WebFetch` — it cannot reach authenticated pages and won't see the live DOM.

**Profile note.** If Playwright is running with `--isolated`, the browser profile resets each time the MCP server restarts, so the user has to log in again at the start of each conversation. Inside a single conversation, cookies persist across navigations.

## The workflow at a glance

1. User gives a URL or names a page.
2. Navigate the browser to that URL.
3. **Pause** and ask the user to log in. Wait for them to confirm.
4. Verify the page actually loaded past the login wall.
5. Find the target element(s) — either a specific one the user described, or every interactive element on the page.
6. Build the most stable locator for each (priority list below).
7. Verify each locator is unique.
8. Output: print Selenium Python inline AND save a markdown file to the user's workspace.

## Step 1 — Navigate and hand off auth

When the user provides a URL, navigate to it directly. Do not try to fill credentials, do not ask for credentials, do not assume the user wants you to. The auth handoff is the entire point of this skill.

```
mcp__playwright__browser_navigate({ url: "<user-url>" })
```

Then say something like:

> I've opened {URL}. Please log in in that browser window, then tell me when you're ready and which element(s) you'd like locators for. The browser session will stay authenticated for the rest of our conversation, so you only need to log in once.

Wait for the user. Don't poll the page repeatedly hoping to detect login — they'll tell you.

## Step 2 — Verify you're past the login wall

Before extracting, sanity-check the page. Call `browser_snapshot` and look at the URL/title/main heading. If it still looks like a login screen, ask the user to confirm login before proceeding.

## Step 3 — Find the target element(s)

There are two modes. Detect which based on what the user said.

### Mode A — Specific element by description

The user says "the Save button", "the camera name input", "the second row's edit icon". Steps:

1. Use `browser_snapshot` first — it gives you accessibility roles and labels and is faster than scraping the DOM.
2. If that's not enough, use `browser_evaluate` to query the DOM. A targeted snippet is better than dumping everything:

   ```
   mcp__playwright__browser_evaluate({
     function: `() => {
       const candidates = [...document.querySelectorAll('button, [role=button]')]
         .filter(el => /save/i.test(el.innerText) || /save/i.test(el.getAttribute('aria-label') || ''));
       return candidates.map(el => ({
         outerHTML: el.outerHTML.slice(0, 200),
         id: el.id, testid: el.getAttribute('data-testid'),
         cy: el.getAttribute('data-cy'), name: el.getAttribute('name'),
         aria: el.getAttribute('aria-label'),
       }));
     }`
   })
   ```

3. If multiple candidates come back, ask the user which one — don't guess.

### Mode B — Bulk dump of every interactive element

The user says "all locators on this page", "every input on the form", "everything I can interact with". Run the bundled script — it's already shaped as a function expression so it can be passed directly to `browser_evaluate`:

```
mcp__playwright__browser_evaluate({ function: <contents of scripts/dom_dump.js> })
```

See `scripts/dom_dump.js` — it returns a JSON array describing every input, button, link, select, textarea, plus any element with `role="button"`, `data-testid`, or `data-cy`. Use the array to build locators for each.

## Step 4 — Build the locator (priority order)

Walk this list top-to-bottom and stop at the first strategy that produces a **unique** match. Picking the most stable available identifier is the whole game — it's why your locators won't break next sprint.

1. **`data-testid`** → `By.CSS_SELECTOR, '[data-testid="save-camera"]'`
2. **`data-cy`** → `By.CSS_SELECTOR, '[data-cy="save-camera"]'`
3. **`id`** → `By.ID, "save-camera"` — only if the id is stable. Skip auto-generated ids that look like `radix-:r0:`, `mui-12345`, `:react-:r3:`, or contain hashes.
4. **`name`** → `By.NAME, "cameraName"` — common on form inputs.
5. **Role + accessible name** → `By.CSS_SELECTOR, '[role="button"][aria-label="Save"]'` — works well for ARIA-marked controls.
6. **Unique CSS selector** — combine tag + a stable class or attribute. Avoid utility-CSS soup (`px-4 py-2 bg-blue-500 …`) and CSS-in-JS hash classes (`_jss123`, `css-1q2w3e4`). Walk up the DOM until you have a unique anchor (e.g., `form#camera-form button[type="submit"]`).
7. **XPath fallback** — `//button[normalize-space()="Save Camera"]` for text matches, or a positional path like `(//table[@id="cameras"]//tr)[2]//button[@aria-label="Edit"]`. Use only when nothing else works.

**Why this order:** `data-testid`/`data-cy` are intentional test hooks placed by the dev team — they survive UI redesigns. `id` and `name` are usually stable but apps often autogenerate them. CSS classes from styling frameworks change every build. XPath with text content works on otherwise-unmarked elements but breaks when copy changes.

## Step 5 — Verify uniqueness

Before committing a locator, verify it matches exactly one element. The model is tempted to skip this; don't.

```
mcp__playwright__browser_evaluate({
  function: `() => document.querySelectorAll('[data-testid="save-camera"]').length`
})
// expect 1
```

```
mcp__playwright__browser_evaluate({
  function: `() => document.evaluate('//button[normalize-space()="Save"]', document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null).snapshotLength`
})
// expect 1
```

If the count is > 1, narrow the selector (add a parent class, an `nth-of-type`, an attribute) or fall through to the next strategy. If the count is 0, you have a bad selector — recheck.

## Step 6 — Output

Provide **both** an inline view in chat and a saved file in the user's workspace. Saving a file matters because locators are usually copy-pasted into a test suite — the user shouldn't have to re-format them.

### Inline format — Selenium Python

```python
from selenium.webdriver.common.by import By

# Save Camera button
save_btn = driver.find_element(By.CSS_SELECTOR, '[data-testid="save-camera"]')

# Camera name input
name_input = driver.find_element(By.ID, "camera-name")

# Camera type dropdown
type_select = driver.find_element(By.NAME, "cameraType")
```

### File format — markdown, one section per element

Filename: `locators-{page-slug}.md` (e.g., `locators-cameras.md`). Save to the user's outputs/workspace folder.

```markdown
# Locators — /home/cameras
URL: https://example.com/home/cameras
Captured: YYYY-MM-DD

## Save Camera button
- **By**: CSS_SELECTOR
- **Selector**: `[data-testid="save-camera"]`
- **Strategy**: data-testid (preferred)
- **Selenium**: `driver.find_element(By.CSS_SELECTOR, '[data-testid="save-camera"]')`
- **Verified unique**: yes (1 match)

## Camera name input
- **By**: ID
- **Selector**: `camera-name`
- **Strategy**: id
- **Selenium**: `driver.find_element(By.ID, "camera-name")`
- **Verified unique**: yes (1 match)
```

End the response with a link to the saved file.

If the user prefers JSON for programmatic consumption, switch to a `.json` file with a list of `{name, by, selector, selenium, strategy, unique}` records. Default to `.md`.

## Step 7 — Multi-page sessions

The browser session stays authenticated across requests within a conversation. If the user gives a new URL after the first one, just navigate to it — don't ask them to log in again. Append to the same locator file under a new `# Locators — {path}` heading, or open a new file per page (ask the user once on the first multi-page request and remember).

## Edge cases

**iframes.** `browser_snapshot` may miss elements inside iframes. If the user says "I see the button but you can't find it", check for iframes:

```
mcp__playwright__browser_evaluate({
  function: `() => document.querySelectorAll('iframe').length`
})
```

Inspect inside via `document.querySelector('iframe').contentDocument.querySelector(...)` (same-origin only). Note the iframe context in the output so the user knows to switch driver context with `driver.switch_to.frame(...)`.

**Shadow DOM.** Common in Web Components and some component libraries. Standard CSS selectors don't pierce shadow roots. Detect with:

```
mcp__playwright__browser_evaluate({
  function: `() => [...document.querySelectorAll('*')].filter(el => el.shadowRoot).length`
})
```

If shadow DOM is present, surface this to the user and recommend Selenium's shadow root API (`element.shadow_root.find_element(...)`).

**Dynamic content.** If the element only appears after a click, scroll, or async load, ask the user to bring it into view first, then re-run the extraction. `browser_wait_for` can also help wait for specific text to appear.

**Autogenerated ids.** Skip ids matching patterns like `radix-:r\d+:`, `mui-\d+`, `:r\d+:`, or anything containing a long hex/hash. They change on every render.

**Class soup from utility CSS.** `class="px-4 py-2 bg-blue-500 hover:bg-blue-600 rounded ..."` is not a stable selector. Don't use it as the primary anchor. Use it only as a tiebreaker combined with a more stable parent.

## Don'ts

- Don't ever ask the user for credentials, store them, or attempt to fill login forms. The auth handoff is the entire point.
- Don't return locators you haven't verified are unique on the live page.
- Don't invent `data-testid` values that aren't actually in the DOM. If they're not there, fall through and report which strategy you used.
- Don't use `WebFetch` instead of the Playwright MCP — it can't reach authenticated pages and won't give you the live DOM.
- Don't pass an IIFE (`(() => { ... })()`) to `browser_evaluate`. Playwright wants a function expression (`() => { ... }`) and invokes it itself.
