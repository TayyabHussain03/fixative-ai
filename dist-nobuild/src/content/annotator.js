// annotator.js - Pre-bundled, self-contained content script (v0.2)
// For dev with HMR use `npm run dev` (Vite build). This file is the no-build
// distribution — modular sources at src/content/{selector,markdown}.js are
// inlined here so Chrome can load-unpack the folder directly.

// selector.js - Unique CSS selector + metadata extraction for any DOM element
// Design goals:
//   1. Prefer stable identifiers (id > data-testid) over positional selectors
//   2. Avoid framework-generated class hashes (css-abc123, sc-xxx, jsx-*)
//   3. Only add :nth-of-type when necessary — clean selectors are grep-friendly

function getUniqueSelector(el) {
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

function getElementMetadata(el) {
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


// markdown.js - Format annotations as structured markdown for AI coding agents
// Handles v0.2 annotation shape: elements[] + optional textSelection + optional screenshot

function formatAnnotationsAsMarkdown(annotations, pageUrl) {
  if (!annotations.length) return '';

  const header = `# UI Feedback\n\n**Page:** ${pageUrl}\n**Annotations:** ${annotations.length}\n\n---\n\n`;
  const body = annotations
    .map((a, i) => formatSingleAnnotation(a, i + 1))
    .join('\n\n---\n\n');

  return header + body;
}

function formatSingleAnnotation(a, index) {
  const { elements, note, intent, textSelection, screenshot, viewport } = a;

  let out = `## Annotation ${index}`;
  if (intent) out += ` [${intent.toUpperCase()}]`;
  if (elements.length > 1) out += ` (${elements.length} elements)`;
  out += '\n\n';

  out += `**Feedback:** ${note}\n\n`;

  // Text selection block (if user annotated a specific text range)
  if (textSelection) {
    out += `**Text Range Selected:**\n> "${textSelection.text}"\n\n`;
    out += `_Selected characters ${textSelection.startOffset}-${textSelection.endOffset} within the target element._\n\n`;
  }

  // Elements — one block per element in multi-select
  if (elements.length === 1) {
    out += formatElement(elements[0], null);
  } else {
    elements.forEach((el, i) => {
      out += formatElement(el, i + 1);
      if (i < elements.length - 1) out += '\n';
    });
  }

  // Viewport info (useful for responsive bug context)
  if (viewport) {
    out += `\n**Captured at viewport:** ${viewport.width}×${viewport.height}px\n`;
  }

  // Screenshot (embedded as data URL — renders in GitHub issues, VS Code preview, etc.)
  if (screenshot) {
    out += `\n**Screenshot:**\n\n![Annotation ${index} screenshot](${screenshot})\n`;
  }

  return out;
}

function formatElement(meta, elementIndex) {
  let out = elementIndex ? `**Element ${elementIndex}**\n` : `**Target**\n`;
  out += `- Selector: \`${meta.selector}\`\n`;
  out += `- Tag: \`<${meta.tag}>\`\n`;
  out += `- DOM path: \`${meta.domPath}\`\n`;
  if (meta.text) out += `- Text: "${meta.text}"\n`;

  const attrEntries = Object.entries(meta.attributes);
  if (attrEntries.length) {
    out += `\n_Attributes:_\n`;
    attrEntries.forEach(([k, v]) => {
      out += `- \`${k}="${v}"\`\n`;
    });
  }

  out += `\n_Position:_ ${meta.position.width}×${meta.position.height}px at (${meta.position.x}, ${meta.position.y})\n`;

  const styleEntries = Object.entries(meta.computedStyles);
  if (styleEntries.length) {
    out += `\n_Styles:_\n\`\`\`css\n`;
    styleEntries.forEach(([k, v]) => out += `${k}: ${v};\n`);
    out += `\`\`\`\n`;
  }

  return out;
}


// annotator.js - Main content script (v0.2 with Phase 1 features)
// - Dark/light mode (auto-detect + manual toggle)
// - Multi-select (Shift+Click to add to selection)
// - Text selection annotations (annotate specific text ranges)
// - Screenshot capture (via background service worker + canvas crop)


(function() {
  'use strict';

  if (window.__fixativeAiInjected) return;
  window.__fixativeAiInjected = true;

  // ============================================================
  // STATE
  // ============================================================
  const state = {
    active: false,
    hoveredEl: null,
    selectedEls: [],           // multi-select — array of elements
    modalOpen: false,
    annotations: [],
    theme: 'auto',             // 'auto' | 'light' | 'dark'
    pendingTextSelection: null, // { text, startOffset, endOffset, containerEl }
  };

  // ============================================================
  // SHADOW DOM - isolated UI, position:fixed for viewport-relative rendering
  // ============================================================
  const host = document.createElement('div');
  host.id = '__fixative-ai-host';
  host.style.cssText = 'all: initial; position: fixed; z-index: 2147483647; top: 0; left: 0; pointer-events: none;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const styles = document.createElement('style');
  styles.textContent = `
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }

    /* Theme tokens — light mode defaults */
    :host, .theme-light {
      --bg: #ffffff;
      --bg-secondary: #f9fafb;
      --text: #111827;
      --text-secondary: #6b7280;
      --border: #e5e7eb;
      --accent: #4f46e5;
      --accent-hover: #4338ca;
      --toolbar-bg: #1f2937;
      --toolbar-text: #ffffff;
      --shadow: 0 10px 25px rgba(0,0,0,0.15);
    }

    .theme-dark {
      --bg: #1f2937;
      --bg-secondary: #111827;
      --text: #f9fafb;
      --text-secondary: #9ca3af;
      --border: #374151;
      --accent: #6366f1;
      --accent-hover: #818cf8;
      --toolbar-bg: #111827;
      --toolbar-text: #f9fafb;
      --shadow: 0 10px 25px rgba(0,0,0,0.5);
    }

    .highlight {
      position: fixed;
      border: 2px solid var(--accent);
      background: rgba(79, 70, 229, 0.08);
      pointer-events: none;
      transition: all 0.05s ease-out;
      z-index: 2147483646;
    }

    /* Persistent highlight for multi-selected elements (until modal saves/cancels) */
    .highlight-selected {
      position: fixed;
      border: 2px solid #10b981;
      background: rgba(16, 185, 129, 0.1);
      pointer-events: none;
      z-index: 2147483645;
    }

    .label {
      position: fixed;
      background: var(--accent);
      color: white;
      font-size: 11px;
      padding: 3px 8px;
      border-radius: 4px;
      pointer-events: none;
      z-index: 2147483647;
      font-family: monospace;
      max-width: 300px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .modal {
      position: fixed;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      box-shadow: var(--shadow);
      z-index: 2147483647;
      pointer-events: auto;
      width: 340px;
      font-size: 13px;
    }

    .modal-title {
      font-weight: 600;
      margin-bottom: 4px;
      font-size: 12px;
      color: var(--text-secondary);
      font-family: monospace;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .modal-selection-info {
      font-size: 11px;
      color: var(--text-secondary);
      margin-bottom: 8px;
      padding: 4px 8px;
      background: var(--bg-secondary);
      border-radius: 4px;
    }

    .modal-text-preview {
      font-size: 11px;
      color: var(--text);
      background: rgba(250, 204, 21, 0.15);
      border-left: 3px solid #eab308;
      padding: 6px 8px;
      margin-bottom: 8px;
      border-radius: 3px;
      font-style: italic;
      max-height: 60px;
      overflow-y: auto;
    }

    .modal textarea {
      width: 100%;
      min-height: 60px;
      padding: 8px;
      border: 1px solid var(--border);
      border-radius: 4px;
      font-size: 13px;
      font-family: inherit;
      resize: vertical;
      background: var(--bg);
      color: var(--text);
    }

    .modal-intents {
      display: flex;
      gap: 6px;
      margin: 8px 0;
    }

    .intent-btn {
      padding: 4px 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      border-radius: 4px;
      cursor: pointer;
      font-size: 11px;
    }

    .intent-btn.active {
      background: var(--accent);
      color: white;
      border-color: var(--accent);
    }

    .modal-options {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 8px 0;
      font-size: 11px;
      color: var(--text-secondary);
    }

    .modal-options label {
      display: flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
    }

    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
      margin-top: 8px;
    }

    .btn {
      padding: 6px 12px;
      border-radius: 4px;
      font-size: 12px;
      cursor: pointer;
      border: none;
    }

    .btn-primary { background: var(--accent); color: white; }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-secondary { background: var(--bg-secondary); color: var(--text); border: 1px solid var(--border); }

    .toolbar {
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: var(--toolbar-bg);
      color: var(--toolbar-text);
      padding: 10px 14px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      gap: 10px;
      pointer-events: auto;
      font-size: 12px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
    }

    .toolbar-count {
      background: var(--accent);
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 11px;
    }

    .toolbar button {
      background: transparent;
      border: 1px solid rgba(255,255,255,0.2);
      color: var(--toolbar-text);
      padding: 4px 10px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 11px;
    }

    .toolbar button:hover { background: rgba(255,255,255,0.1); }

    .theme-toggle {
      background: transparent;
      border: 1px solid rgba(255,255,255,0.2);
      color: var(--toolbar-text);
      width: 26px;
      height: 26px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 13px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }

    .marker {
      position: fixed;
      width: 24px;
      height: 24px;
      background: var(--accent);
      color: white;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 600;
      pointer-events: auto;
      cursor: pointer;
      z-index: 2147483645;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    }

    .hint {
      position: fixed;
      bottom: 70px;
      right: 20px;
      background: var(--toolbar-bg);
      color: var(--toolbar-text);
      padding: 6px 12px;
      border-radius: 6px;
      font-size: 11px;
      pointer-events: none;
      opacity: 0.9;
    }
  `;
  shadow.appendChild(styles);

  const highlight = document.createElement('div');
  highlight.className = 'highlight';
  highlight.style.display = 'none';
  shadow.appendChild(highlight);

  const label = document.createElement('div');
  label.className = 'label';
  label.style.display = 'none';
  shadow.appendChild(label);

  document.documentElement.appendChild(host);

  // ============================================================
  // THEME - auto-detect from OS + host page hints, or manual override
  // ============================================================
  function detectPageTheme() {
    // Check common patterns: data-theme, class="dark", data-mode
    const html = document.documentElement;
    const body = document.body;
    const check = (el) => {
      if (!el) return null;
      if (el.classList.contains('dark') || el.classList.contains('theme-dark')) return 'dark';
      if (el.classList.contains('light') || el.classList.contains('theme-light')) return 'light';
      const t = el.dataset.theme || el.dataset.mode;
      if (t === 'dark' || t === 'light') return t;
      return null;
    };
    return check(html) || check(body) || null;
  }

  function resolveTheme() {
    if (state.theme === 'light' || state.theme === 'dark') return state.theme;
    // auto: page hint > OS preference
    const pageTheme = detectPageTheme();
    if (pageTheme) return pageTheme;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme() {
    const resolved = resolveTheme();
    // Apply to shadow root's host so CSS variables cascade correctly
    const root = shadow.host;
    root.classList.remove('theme-light', 'theme-dark');
    root.classList.add(resolved === 'dark' ? 'theme-dark' : 'theme-light');
    // Also apply to shadow's inner wrapper for the CSS var scope
    Array.from(shadow.children).forEach(el => {
      if (el.tagName !== 'STYLE') {
        el.classList.remove('theme-light', 'theme-dark');
        el.classList.add(resolved === 'dark' ? 'theme-dark' : 'theme-light');
      }
    });
  }

  // Re-apply on OS preference change
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  // ============================================================
  // EVENT HANDLERS
  // ============================================================
  function isOurElement(el) {
    return el && (el.id === '__fixative-ai-host' || host.contains(el));
  }

  function onMouseMove(e) {
    // Early exit is the most CPU-efficient approach; passive:true has no
    // benefit for mousemove (that flag applies only to wheel/touch events).
    if (!state.active || state.modalOpen) return;
    const el = e.target;
    if (isOurElement(el)) {
      highlight.style.display = 'none';
      label.style.display = 'none';
      return;
    }
    state.hoveredEl = el;
    const rect = el.getBoundingClientRect();
    highlight.style.display = 'block';
    highlight.style.top = rect.top + 'px';
    highlight.style.left = rect.left + 'px';
    highlight.style.width = rect.width + 'px';
    highlight.style.height = rect.height + 'px';

    label.style.display = 'block';
    const selCount = state.selectedEls.length;
    const shiftHint = selCount > 0 ? ` [Shift+Click to add (${selCount} selected)]` : '';
    label.textContent = getUniqueSelector(el) + shiftHint;
    label.style.top = Math.max(0, rect.top - 24) + 'px';
    label.style.left = rect.left + 'px';
  }

  function onClick(e) {
    if (!state.active) return;
    if (isOurElement(e.target)) return;
    e.preventDefault();
    e.stopPropagation();

    // Check for text selection first — if user has selected text, that takes priority
    const textSel = captureTextSelection();
    if (textSel) {
      state.pendingTextSelection = textSel;
      state.selectedEls = [textSel.containerEl];
      openAnnotationModal();
      return;
    }

    if (e.shiftKey) {
      // Multi-select: add to selection (or remove if already selected)
      const idx = state.selectedEls.indexOf(e.target);
      if (idx === -1) {
        state.selectedEls.push(e.target);
      } else {
        state.selectedEls.splice(idx, 1);
      }
      renderSelectedHighlights();
      // Don't open modal yet — let user keep shift-clicking
      return;
    }

    // Regular click: single selection, open modal immediately
    state.selectedEls = [e.target];
    openAnnotationModal();
  }

  // When user has multi-selected via shift, they need a way to "commit" and open modal.
  // Enter key on non-input focus opens the modal for current selection.
  function onKeyDown(e) {
    if (!state.active) return;
    if (state.modalOpen) return;
    if (e.key === 'Enter' && state.selectedEls.length > 0) {
      // Don't hijack Enter in form fields
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      openAnnotationModal();
    }
    if (e.key === 'Escape' && state.selectedEls.length > 0) {
      // Cancel multi-selection
      state.selectedEls = [];
      renderSelectedHighlights();
    }
  }

  // ============================================================
  // TEXT SELECTION CAPTURE
  // ============================================================
  function captureTextSelection() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const text = sel.toString().trim();
    if (!text || text.length < 2) return null;

    const range = sel.getRangeAt(0);
    // startContainer may be a text node — walk up to its parent element
    let containerEl = range.startContainer;
    if (containerEl.nodeType !== Node.ELEMENT_NODE) {
      containerEl = containerEl.parentElement;
    }
    if (isOurElement(containerEl)) return null;

    return {
      text: text.slice(0, 300),
      startOffset: range.startOffset,
      endOffset: range.endOffset,
      containerEl,
    };
  }

  // ============================================================
  // MULTI-SELECT HIGHLIGHTS - green persistent borders on selected elements
  // ============================================================
  function renderSelectedHighlights() {
    shadow.querySelectorAll('.highlight-selected').forEach(h => h.remove());
    if (state.modalOpen) return; // suppress while modal is open
    state.selectedEls.forEach(el => {
      const rect = el.getBoundingClientRect();
      const h = document.createElement('div');
      h.className = 'highlight-selected';
      h.style.top = rect.top + 'px';
      h.style.left = rect.left + 'px';
      h.style.width = rect.width + 'px';
      h.style.height = rect.height + 'px';
      shadow.appendChild(h);
    });
  }

  // ============================================================
  // MODAL
  // ============================================================
  function openAnnotationModal() {
    state.modalOpen = true;
    highlight.style.display = 'none';
    label.style.display = 'none';
    shadow.querySelectorAll('.highlight-selected').forEach(h => h.remove());

    const existing = shadow.querySelector('.modal');
    if (existing) existing.remove();

    // Position modal near the first selected element
    const firstEl = state.selectedEls[0];
    const rect = firstEl.getBoundingClientRect();
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.classList.add(resolveTheme() === 'dark' ? 'theme-dark' : 'theme-light');

    const top = Math.min(window.innerHeight - 340, Math.max(10, rect.bottom + 10));
    const left = Math.min(window.innerWidth - 360, Math.max(10, rect.left));
    modal.style.top = top + 'px';
    modal.style.left = left + 'px';

    const isMulti = state.selectedEls.length > 1;
    const primarySelector = getUniqueSelector(firstEl);
    const textSel = state.pendingTextSelection;

    let selectionInfoHtml = '';
    if (isMulti) {
      const others = state.selectedEls.slice(1).map(el => getUniqueSelector(el));
      selectionInfoHtml = `<div class="modal-selection-info">${state.selectedEls.length} elements selected · +${others.length} more</div>`;
    }

    let textPreviewHtml = '';
    if (textSel) {
      textPreviewHtml = `<div class="modal-text-preview">"${escapeHtml(textSel.text)}"</div>`;
    }

    modal.innerHTML = `
      <div class="modal-title">${primarySelector}</div>
      ${selectionInfoHtml}
      ${textPreviewHtml}
      <textarea placeholder="What needs to change here?" autofocus></textarea>
      <div class="modal-intents">
        <button class="intent-btn" data-intent="bug">🐛 Bug</button>
        <button class="intent-btn" data-intent="style">🎨 Style</button>
        <button class="intent-btn" data-intent="content">📝 Content</button>
        <button class="intent-btn" data-intent="feature">✨ Feature</button>
      </div>
      <div class="modal-options">
        <label>
          <input type="checkbox" id="capture-screenshot" checked />
          <span>📸 Capture screenshot</span>
        </label>
      </div>
      <div class="modal-actions">
        <button class="btn btn-secondary" data-action="cancel">Cancel</button>
        <button class="btn btn-primary" data-action="save">Add annotation</button>
      </div>
    `;
    shadow.appendChild(modal);

    let selectedIntent = null;
    modal.querySelectorAll('.intent-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('.intent-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedIntent = btn.dataset.intent;
      });
    });

    const textarea = modal.querySelector('textarea');
    setTimeout(() => textarea.focus(), 50);

    const closeModal = () => {
      modal.remove();
      state.modalOpen = false;
      state.selectedEls = [];
      state.pendingTextSelection = null;
      document.removeEventListener('keydown', onDocKeyDown, true);
    };

    const onDocKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
      }
    };
    document.addEventListener('keydown', onDocKeyDown, true);

    modal.querySelector('[data-action="cancel"]').addEventListener('click', closeModal);

    modal.querySelector('[data-action="save"]').addEventListener('click', async () => {
      const note = textarea.value.trim();
      if (!note) return;

      const wantScreenshot = modal.querySelector('#capture-screenshot').checked;

      // Save button loading state during screenshot capture
      const saveBtn = modal.querySelector('[data-action="save"]');
      if (wantScreenshot) {
        saveBtn.textContent = 'Capturing...';
        saveBtn.disabled = true;
      }

      let screenshot = null;
      if (wantScreenshot) {
        screenshot = await captureScreenshot(state.selectedEls);
      }

      const elementsMeta = state.selectedEls.map(el => getElementMetadata(el));

      state.annotations.push({
        id: crypto.randomUUID(),
        elements: elementsMeta,
        note,
        intent: selectedIntent,
        textSelection: state.pendingTextSelection ? {
          text: state.pendingTextSelection.text,
          startOffset: state.pendingTextSelection.startOffset,
          endOffset: state.pendingTextSelection.endOffset,
        } : null,
        screenshot,
        timestamp: new Date().toISOString(),
        viewport: { width: window.innerWidth, height: window.innerHeight },
      });
      persist();
      closeModal();
      renderMarkers();
      renderToolbar();
    });

    textarea.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        modal.querySelector('[data-action="save"]').click();
      }
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ============================================================
  // SCREENSHOT CAPTURE
  // Content scripts can't call chrome.tabs.captureVisibleTab directly
  // (privileged API) — we ask the service worker to do it, then crop client-side.
  // ============================================================
  async function captureScreenshot(elements) {
    try {
      // 1. Ask service worker for the full viewport screenshot
      const response = await chrome.runtime.sendMessage({ type: 'CAPTURE_SCREENSHOT' });
      if (!response?.dataUrl) return null;

      // 2. Compute bounding box that covers all selected elements
      const rects = elements.map(el => el.getBoundingClientRect());
      const minX = Math.max(0, Math.min(...rects.map(r => r.left)) - 8);
      const minY = Math.max(0, Math.min(...rects.map(r => r.top)) - 8);
      const maxX = Math.min(window.innerWidth, Math.max(...rects.map(r => r.right)) + 8);
      const maxY = Math.min(window.innerHeight, Math.max(...rects.map(r => r.bottom)) + 8);
      const cropWidth = maxX - minX;
      const cropHeight = maxY - minY;

      // 3. Load the screenshot into an Image and crop with canvas
      // captureVisibleTab returns a screenshot scaled by devicePixelRatio,
      // so we scale crop coords accordingly.
      const img = await loadImage(response.dataUrl);
      const dpr = img.width / window.innerWidth;

      const canvas = document.createElement('canvas');
      canvas.width = cropWidth * dpr;
      canvas.height = cropHeight * dpr;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(
        img,
        minX * dpr, minY * dpr, cropWidth * dpr, cropHeight * dpr,
        0, 0, cropWidth * dpr, cropHeight * dpr
      );

      // 4. Return as compressed JPEG (smaller than PNG for storage)
      return canvas.toDataURL('image/jpeg', 0.85);
    } catch (e) {
      console.warn('[FixativeAI] Screenshot capture failed:', e);
      return null;
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  // ============================================================
  // MARKERS - numbered pins on annotated elements (viewport-relative)
  // ============================================================
  function renderMarkers() {
    shadow.querySelectorAll('.marker').forEach(m => m.remove());
    state.annotations.forEach((a, i) => {
      // Show marker on the first element of the annotation
      const firstMeta = a.elements?.[0];
      if (!firstMeta) return;
      try {
        const el = document.querySelector(firstMeta.selector);
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const marker = document.createElement('div');
        marker.className = 'marker';
        marker.textContent = i + 1;
        marker.style.top = rect.top + 'px';
        marker.style.left = (rect.left + rect.width - 12) + 'px';
        marker.title = a.note;
        shadow.appendChild(marker);
      } catch (e) { /* selector became invalid — skip */ }
    });
  }

  // ============================================================
  // TOOLBAR
  // ============================================================
  let toolbar = null;
  function renderToolbar() {
    if (toolbar) toolbar.remove();
    toolbar = document.createElement('div');
    toolbar.className = 'toolbar';

    // Theme icon: sun for light, moon for dark, "A" for auto
    const themeIcon = state.theme === 'light' ? '☀️' : state.theme === 'dark' ? '🌙' : 'A';

    toolbar.innerHTML = `
      <span>📍 FixativeAI</span>
      <span class="toolbar-count">${state.annotations.length}</span>
      <button data-action="copy">Copy MD</button>
      <button data-action="clear">Clear</button>
      <button data-action="toggle">${state.active ? 'Pause' : 'Resume'}</button>
      <button class="theme-toggle" data-action="theme" title="Theme: ${state.theme}">${themeIcon}</button>
    `;
    shadow.appendChild(toolbar);

    toolbar.querySelector('[data-action="copy"]').addEventListener('click', copyMarkdown);
    toolbar.querySelector('[data-action="clear"]').addEventListener('click', () => {
      if (confirm('Clear all annotations on this page?')) {
        state.annotations = [];
        persist();
        renderMarkers();
        renderToolbar();
      }
    });
    toolbar.querySelector('[data-action="toggle"]').addEventListener('click', () => {
      state.active = !state.active;
      if (!state.active) {
        highlight.style.display = 'none';
        label.style.display = 'none';
        state.selectedEls = [];
        renderSelectedHighlights();
      }
      renderToolbar();
    });
    toolbar.querySelector('[data-action="theme"]').addEventListener('click', () => {
      // Cycle: auto → light → dark → auto
      state.theme = state.theme === 'auto' ? 'light' : state.theme === 'light' ? 'dark' : 'auto';
      persistTheme();
      applyTheme();
      renderToolbar();
    });
  }

  // ============================================================
  // MARKDOWN + CLIPBOARD
  // ============================================================
  async function copyMarkdown() {
    const md = formatAnnotationsAsMarkdown(state.annotations, location.href);
    if (!md) { alert('No annotations yet'); return; }
    try {
      await navigator.clipboard.writeText(md);
      const btn = toolbar.querySelector('[data-action="copy"]');
      const orig = btn.textContent;
      btn.textContent = '✓ Copied';
      setTimeout(() => btn.textContent = orig, 1500);
    } catch (e) {
      // Clipboard API blocked on some pages — fallback to execCommand
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
  }

  // ============================================================
  // PERSISTENCE - annotations per URL + theme preference globally
  // ============================================================
  function persist() {
    const key = `fixative-ai:${location.origin}${location.pathname}`;
    try { chrome.storage.local.set({ [key]: state.annotations }); } catch (e) {}
  }

  function persistTheme() {
    try { chrome.storage.local.set({ 'fixative-ai:theme': state.theme }); } catch (e) {}
  }

  function restore() {
    const key = `fixative-ai:${location.origin}${location.pathname}`;
    try {
      chrome.storage.local.get([key, 'fixative-ai:theme'], (result) => {
        if (result[key]) {
          state.annotations = result[key];
          renderMarkers();
          renderToolbar();
        }
        if (result['fixative-ai:theme']) {
          state.theme = result['fixative-ai:theme'];
        }
        applyTheme();
      });
    } catch (e) { applyTheme(); }
  }

  // ============================================================
  // MESSAGE HANDLER - from popup / keyboard shortcut
  // ============================================================
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'TOGGLE') {
      state.active = !state.active;
      if (!state.active) {
        highlight.style.display = 'none';
        label.style.display = 'none';
        state.selectedEls = [];
        renderSelectedHighlights();
      }
      renderToolbar();
      sendResponse({ active: state.active });
    }
    if (msg.type === 'GET_MARKDOWN') {
      sendResponse({
        markdown: formatAnnotationsAsMarkdown(state.annotations, location.href),
        count: state.annotations.length,
      });
    }
    return true;
  });

  // ============================================================
  // WIRE UP EVENTS
  // ============================================================
  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('scroll', () => {
    renderMarkers();
    renderSelectedHighlights();
  }, true);
  window.addEventListener('resize', () => {
    renderMarkers();
    renderSelectedHighlights();
  });

  restore();
})();

