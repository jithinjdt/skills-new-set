// dom_dump.js
// A function expression — pass the entire contents as the `function` parameter
// to mcp__playwright__browser_evaluate. Playwright will invoke the function and
// return the result.
//
// Returns a JSON-serializable list describing every interactive element on the
// current page, with the attributes needed to build a stable Selenium locator.

() => {
  const SELECTOR = [
    'input',
    'button',
    'a[href]',
    'select',
    'textarea',
    '[role="button"]',
    '[role="link"]',
    '[role="checkbox"]',
    '[role="radio"]',
    '[role="switch"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[data-testid]',
    '[data-cy]',
    '[data-test]',
  ].join(',');

  // Skip auto-generated ids that change every render. Add patterns here as you
  // encounter new component libraries.
  const AUTO_ID_PATTERNS = [
    /^radix-:r\d+:/i,
    /^:r\d+:/i,
    /^mui-\d+$/i,
    /^headlessui-/i,
    /^[a-f0-9]{8,}$/i, // long hash-only ids
  ];

  const isAutoId = (id) =>
    !!id && AUTO_ID_PATTERNS.some((rx) => rx.test(id));

  const truncate = (s, n) =>
    !s ? '' : s.replace(/\s+/g, ' ').trim().slice(0, n);

  const getLabel = (el) => {
    // Try aria-labelledby -> aria-label -> associated <label> -> placeholder -> text
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const ref = document.getElementById(labelledBy);
      if (ref) return truncate(ref.innerText, 80);
    }
    const aria = el.getAttribute('aria-label');
    if (aria) return truncate(aria, 80);
    if (el.id) {
      const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl) return truncate(lbl.innerText, 80);
    }
    const placeholder = el.getAttribute('placeholder');
    if (placeholder) return truncate(placeholder, 80);
    return truncate(el.innerText || el.value || '', 80);
  };

  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };

  const elements = [...document.querySelectorAll(SELECTOR)];

  return elements.map((el, idx) => {
    const id = el.id || null;
    return {
      idx,
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute('type'),
      role: el.getAttribute('role'),
      label: getLabel(el),
      // Locator candidates, in priority order
      testid: el.getAttribute('data-testid'),
      cy: el.getAttribute('data-cy'),
      dataTest: el.getAttribute('data-test'),
      id: isAutoId(id) ? null : id,
      autoId: isAutoId(id) ? id : null, // surfaced so the model can warn the user
      name: el.getAttribute('name'),
      ariaLabel: el.getAttribute('aria-label'),
      placeholder: el.getAttribute('placeholder'),
      href: el.getAttribute('href'),
      // Context for tiebreakers
      classes: typeof el.className === 'string' ? el.className.slice(0, 200) : null,
      parentTag: el.parentElement ? el.parentElement.tagName.toLowerCase() : null,
      parentId: el.parentElement && el.parentElement.id ? el.parentElement.id : null,
      visible: isVisible(el),
      outerHTML: el.outerHTML.slice(0, 300),
    };
  });
}
