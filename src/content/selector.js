// selector.js - Unique CSS selector + metadata extraction for any DOM element
// Design goals:
//   1. Prefer stable identifiers (id > data-testid) over positional selectors
//   2. Avoid framework-generated class hashes (css-abc123, sc-xxx, jsx-*)
//   3. Only add :nth-of-type when necessary — clean selectors are grep-friendly

export function getUniqueSelector(el) {
  if (!(el instanceof Element)) return '';

  // 1. ID if globally unique
  if (el.id) {
    const s = `#${CSS.escape(el.id)}`;
    if (document.querySelectorAll(s).length === 1) return s;
  }

  // 2. Test-attribute selectors (common in modern apps)
  const testAttrs = ['data-testid', 'data-test', 'data-cy', 'data-qa'];
  for (const attr of testAttrs) {
    const v = el.getAttribute(attr);
    if (v) {
      const s = `[${attr}="${CSS.escape(v)}"]`;
      if (document.querySelectorAll(s).length === 1) return s;
    }
  }

  // 3. Build ancestor path with class-based selectors
  const path = [];
  let cur = el;
  while (cur && cur.nodeType === Node.ELEMENT_NODE) {
    let sel = cur.tagName.toLowerCase();

    if (cur.className && typeof cur.className === 'string') {
      const classes = cur.className.trim().split(/\s+/)
        .filter(c => c && !c.match(/^(css-|sc-|_|jsx-)/))
        .slice(0, 2);
      if (classes.length) sel += '.' + classes.map(c => CSS.escape(c)).join('.');
    }

    // Fast path: if the class-based selector alone is globally unique, return it
    if (path.length === 0 && sel.includes('.') && document.querySelectorAll(sel).length === 1) {
      return sel;
    }

    // Only add :nth-of-type when the current selector doesn't disambiguate among siblings
    const parent = cur.parentElement;
    if (parent) {
      const sameTagSiblings = Array.from(parent.children).filter(c => c.tagName === cur.tagName);
      if (sameTagSiblings.length > 1) {
        const matchingSiblings = sameTagSiblings.filter(s => {
          try { return s.matches(sel); } catch { return false; }
        });
        if (matchingSiblings.length > 1) {
          sel += `:nth-of-type(${sameTagSiblings.indexOf(cur) + 1})`;
        }
      }
    }

    path.unshift(sel);
    if (document.querySelectorAll(path.join(' > ')).length === 1) return path.join(' > ');
    cur = cur.parentElement;
    if (path.length > 6) break; // safety cap
  }
  return path.join(' > ');
}

export function getElementMetadata(el) {
  const rect = el.getBoundingClientRect();
  const c = window.getComputedStyle(el);

  const attrs = {};
  ['id', 'class', 'href', 'src', 'alt', 'aria-label', 'role', 'type', 'name'].forEach(a => {
    const v = el.getAttribute(a);
    if (v) attrs[a] = v;
  });

  // Filter out default/transparent values that add noise without signal
  const rawStyles = {
    display: c.display, color: c.color, 'background-color': c.backgroundColor,
    'font-size': c.fontSize, 'font-weight': c.fontWeight,
    padding: c.padding, margin: c.margin,
    width: c.width, height: c.height,
    border: c.border, 'border-radius': c.borderRadius,
  };
  const noise = new Set([
    'rgba(0, 0, 0, 0)', 'transparent', 'none', 'normal', 'auto', '0px',
    '0px 0px 0px 0px', '400',
  ]);
  const computedStyles = {};
  for (const [k, v] of Object.entries(rawStyles)) {
    if (noise.has(v)) continue;
    if (k === 'border' && v.startsWith('0px none')) continue;
    computedStyles[k] = v;
  }

  return {
    tag: el.tagName.toLowerCase(),
    selector: getUniqueSelector(el),
    text: ((el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200)) || null,
    attributes: attrs,
    computedStyles,
    position: {
      x: Math.round(rect.left), y: Math.round(rect.top),
      width: Math.round(rect.width), height: Math.round(rect.height),
    },
    domPath: getDomPath(el),
  };
}

function getDomPath(el, maxDepth = 5) {
  const path = [];
  let cur = el;
  while (cur && cur.nodeType === Node.ELEMENT_NODE && path.length < maxDepth) {
    let name = cur.tagName.toLowerCase();
    if (cur.id) name += `#${cur.id}`;
    else if (cur.className && typeof cur.className === 'string') {
      const firstClass = cur.className.trim().split(/\s+/)[0];
      if (firstClass) name += `.${firstClass}`;
    }
    path.unshift(name);
    cur = cur.parentElement;
  }
  return path.join(' > ');
}
