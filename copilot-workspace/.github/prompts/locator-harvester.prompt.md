---
description: Extract Selenium locators (CSS selectors, XPath, By.id, By.name, By.cssSelector) from web page HTML the user pastes. Use whenever the user wants locators, selectors, or test identifiers — especially from internal/authenticated apps. Triggers on phrases like "find the locator for", "get me the selector", "extract Selenium locators", "what's the XPath for", "generate locators for the form", or any time the user pastes HTML and asks for element identifiers.
mode: agent
---

# Selenium Locator Harvester (Copilot edition)

Extract Selenium-friendly locators from web page HTML the user provides. The user inspects an element in their browser DevTools (or copies the page source / `outerHTML`) and pastes it into chat. You then walk the locator priority list, build the most stable identifier, and emit Selenium 4 Python + a saved markdown file.

> **Note on environment.** The original Claude Code skill drove the browser directly via the Claude in Chrome MCP server. Copilot does not have that capability. In Copilot, the user must paste DOM snippets or element outerHTML — you cannot navigate, read the live page, or verify uniqueness against the running DOM. Be honest about that limitation when relevant.

## The workflow at a glance

1. User describes the page and pastes HTML (full page source, a relevant fragment, or one element's `outerHTML`).
2. Identify the target element(s) — either a specific one the user described, or every interactive element in the pasted HTML.
3. Build the most stable locator for each (priority list below).
4. Note that uniqueness can only be checked against what the user pasted — flag this.
5. Output: print Selenium Python inline AND save a markdown file to the user's workspace.

## Step 1 — Get the HTML

Ask the user to paste one of:

- The element's `outerHTML` (right-click element in DevTools → Copy → Copy outerHTML). Best for single-element requests.
- A fragment of the surrounding DOM (a form, a table, a panel). Best when you need to find unique parents.
- The whole page source (`view-source:`). Best for bulk dumps of every interactive element.

Do not try to fetch the page yourself — authenticated pages are unreachable and live-DOM state (post-login, post-render) won't match the static source.

## Step 2 — Find the target element(s)

Two modes:

**Mode A — Specific element by description.** User says "the Save button", "the camera name input". Scan the pasted HTML for matching elements (text content, `aria-label`, `name`, `placeholder`). If multiple candidates match, ask which one — don't guess.

**Mode B — Bulk dump.** User says "every input on the form", "all locators on this page". Enumerate every `<input>`, `<button>`, `<a>`, `<select>`, `<textarea>`, plus any element with `role="button"`, `data-testid`, or `data-cy`.

## Step 3 — Build the locator (priority order)

Walk this list top-to-bottom and stop at the first strategy that produces a stable, ideally unique match in the pasted HTML.

1. **`data-testid`** → `By.CSS_SELECTOR, '[data-testid="save-camera"]'`
2. **`data-cy`** → `By.CSS_SELECTOR, '[data-cy="save-camera"]'`
3. **`id`** → `By.ID, "save-camera"` — only if the id looks stable. Skip auto-generated ids matching `radix-:r\d+:`, `mui-\d+`, `:r\d+:`, or anything with a long hex/hash.
4. **`name`** → `By.NAME, "cameraName"` — common on form inputs.
5. **Role + accessible name** → `By.CSS_SELECTOR, '[role="button"][aria-label="Save"]'` — works well for ARIA-marked controls.
6. **Unique CSS selector** — combine tag + a stable class or attribute. Avoid utility-CSS soup (`px-4 py-2 bg-blue-500 …`) and CSS-in-JS hash classes (`_jss123`, `css-1q2w3e4`). Walk up the DOM until you have a unique anchor (e.g., `form#camera-form button[type="submit"]`).
7. **XPath fallback** — `//button[normalize-space()="Save Camera"]` for text matches, or a positional path like `(//table[@id="cameras"]//tr)[2]//button[@aria-label="Edit"]`. Use only when nothing else works.

**Why this order:** `data-testid`/`data-cy` are intentional test hooks placed by the dev team — they survive UI redesigns. `id` and `name` are usually stable but apps often autogenerate them. CSS classes from styling frameworks change every build. XPath with text content works on otherwise-unmarked elements but breaks when copy changes.

## Step 4 — Uniqueness (caveat)

In the original skill, uniqueness was verified against the live DOM via JavaScript. Here, you can only check against the pasted HTML. So:

- Count occurrences of the chosen selector inside the pasted fragment.
- If there's only one match in the fragment, mark it as "unique-in-fragment" — not "unique on live page."
- Tell the user explicitly: *"I can't verify against the live DOM from Copilot. Run `document.querySelectorAll('<selector>').length` in your browser console to confirm it matches exactly 1 element."*

If multiple matches appear in the fragment, narrow the selector (add a parent class, an `nth-of-type`, an attribute) or fall through to the next strategy.

## Step 5 — Output

Provide **both** an inline view in chat and a saved file in the user's workspace.

### Inline format — Selenium 4 Python

```python
from selenium.webdriver.common.by import By

# Save Camera button
save_btn = driver.find_element(By.CSS_SELECTOR, '[data-testid="save-camera"]')

# Camera name input
name_input = driver.find_element(By.ID, "camera-name")

# Camera type dropdown
type_select = driver.find_element(By.NAME, "cameraType")
```

If the user is using a Page Object Model (this project does — see `CLAUDE.md`), also offer the class-attribute form:

```python
class CamerasPage:
    SAVE_BUTTON = (By.CSS_SELECTOR, '[data-testid="save-camera"]')
    NAME_INPUT = (By.ID, "camera-name")
```

### File format — markdown, one section per element

Filename: `locators-{page-slug}.md` (e.g., `locators-cameras.md`). Save into the workspace root.

```markdown
# Locators — /home/cameras
URL: https://example.com/home/cameras
Captured: YYYY-MM-DD

## Save Camera button
- **By**: CSS_SELECTOR
- **Selector**: `[data-testid="save-camera"]`
- **Strategy**: data-testid (preferred)
- **Selenium**: `driver.find_element(By.CSS_SELECTOR, '[data-testid="save-camera"]')`
- **Verified unique**: unique-in-fragment (live-DOM check pending)

## Camera name input
- **By**: ID
- **Selector**: `camera-name`
- **Strategy**: id
- **Selenium**: `driver.find_element(By.ID, "camera-name")`
- **Verified unique**: unique-in-fragment (live-DOM check pending)
```

If the user prefers JSON, switch to a `.json` file with `{name, by, selector, selenium, strategy, unique}` records. Default is markdown.

## Step 6 — Multi-page sessions

If the user works through multiple pages in one session, append to the same locator file under a new `# Locators — {path}` heading, or open a new file per page (ask once on the first multi-page request and stick with the answer).

## Edge cases — flag, don't silently fix

**iframes.** If the pasted HTML contains `<iframe>` elements, call it out. The pasted source likely doesn't include the iframe's inner document, and at runtime the test code needs `driver.switch_to.frame(...)` before the locator works. Ask the user to paste the iframe's content separately.

**Shadow DOM.** If you spot Web Components or `<template shadowroot>` markers, surface this. Standard CSS selectors don't pierce shadow roots — recommend Selenium's shadow root API (`element.shadow_root.find_element(...)`).

**Dynamic content.** If the user describes an element ("the dropdown options") that doesn't appear in the pasted HTML, it's probably rendered after a click/scroll/async load. Ask them to trigger that interaction in the browser, then paste the updated HTML.

**Autogenerated ids.** Skip ids matching `radix-:r\d+:`, `mui-\d+`, `:r\d+:`, or anything containing a long hex/hash. They change on every render. Use the next strategy and say so.

**Class soup from utility CSS.** `class="px-4 py-2 bg-blue-500 hover:bg-blue-600 rounded ..."` is not a stable selector. Don't use it as the primary anchor. Use it only as a tiebreaker combined with a more stable parent.

## Don'ts

- Don't ask the user for credentials, ever. The auth handoff is the entire point — they log in, they paste the post-login HTML.
- Don't fabricate `data-testid` values that aren't actually in the pasted HTML. If they're not there, fall through and report which strategy you used.
- Don't try to fetch the URL yourself — authenticated pages are unreachable and the static source won't match the live DOM.
- Don't claim a locator is "verified unique" when you only checked a fragment. Use "unique-in-fragment" and prompt the user to confirm in their browser console.
