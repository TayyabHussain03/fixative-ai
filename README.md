# FixativeAI 📍

**Framework-agnostic visual feedback tool for AI coding agents.**
Open source, no install in your codebase, no account. Works on **any web app**.

Inspired by [Agentation](https://agentation.com) — but built as a Chrome extension so it works on any website (React, Vue, Svelte, Angular, WordPress, Laravel, Django, Rails, Shopify, plain HTML — anything) with zero code changes to your project.

---

## Why FixativeAI

Tools like Agentation require you to `npm install` a package and add a `<Component />` to your React app. That's fine for greenfield React projects. But real developers work across many frameworks and existing codebases where you can't (or won't) modify the source just to leave feedback.

FixativeAI sits in your browser, not your codebase. So it works on:

| Stack | Works? |
|---|---|
| React / Next.js / Remix | ✅ |
| Vue / Nuxt | ✅ |
| Svelte / SvelteKit | ✅ |
| Angular | ✅ |
| WordPress / Elementor | ✅ |
| Laravel Blade / Django templates / Rails | ✅ |
| Shopify themes / GoHighLevel funnels / Webflow | ✅ |
| Astro / Eleventy / plain HTML | ✅ |
| Your own project on `localhost:*` | ✅ |

If the browser can render it, FixativeAI can annotate it.

---

## Features (v0.2)

- **📍 Click any element** on any site to annotate it
- **🎯 Multi-select** — Shift+Click to add elements, Enter to open modal for the group
- **✍️ Text range annotations** — select text in the page and annotate just that portion (perfect for typo/wording feedback)
- **📸 Screenshot capture** — each annotation includes a cropped screenshot of the element, embedded in the markdown output
- **🎨 Dark/light/auto theme** — matches your system, or manually toggle
- **⌨️ Keyboard-friendly** — `Alt+A` to toggle, `Escape` to cancel, `Ctrl+Enter` to save
- **💾 Per-page persistence** — annotations survive page refreshes
- **🎯 Smart CSS selectors** — prefers `id` > `data-testid` > class combos > `nth-of-type` fallback
- **🧹 Style noise filtering** — drops transparent backgrounds, default weights, `0px none` borders from output
- **🌗 Shadow DOM isolated** — extension UI won't interfere with your app's styles
- **📦 Zero runtime dependencies**

---

## How you use it

1. Click the FixativeAI icon (or press `Alt+A`) to activate
2. **Hover** over elements — you'll see selectors highlighted
3. **Click** any element to open the annotation modal — or **Shift+Click** to build a multi-element selection, then hit **Enter**
4. Write your feedback, tag intent (🐛 Bug / 🎨 Style / 📝 Content / ✨ Feature), decide whether to include a screenshot
5. Click "Copy MD" in the toolbar to copy structured markdown
6. Paste into Claude Code, Cursor, ChatGPT, or any AI agent

The agent gets a CSS selector to grep your codebase, DOM path, attributes, computed styles, position, your feedback, and (optionally) a screenshot embedded as a data URL that renders inline.

---

## Install (developer mode)

**Quick install — no build tools needed:**

1. Download or clone this repo
2. Open Chrome → `chrome://extensions`
3. Toggle **Developer mode** (top right)
4. Click **Load unpacked** → select the `dist-nobuild/` folder
5. Pin the extension from the toolbar (🧩 → 📌)

**Development workflow (with HMR):**

Requires Node.js 18+.

```bash
npm install
npm run dev      # Vite watch mode → dist/
```

Load the `dist/` folder in `chrome://extensions`. Vite + `@crxjs/vite-plugin` handle MV3 bundling and manifest transforms.

For a production build:
```bash
npm run build    # bundles to dist/ ready for Chrome Web Store
```

---

## Example output

````markdown
# UI Feedback

**Page:** http://localhost:3000/dashboard
**Annotations:** 1

---

## Annotation 1 [STYLE]

**Feedback:** Make this button full width on mobile and use the primary brand blue.

**Target**
- Selector: `button.submit-btn`
- Tag: `<button>`
- DOM path: `body > div#root > main > form > button.submit-btn`
- Text: "Submit Form"

_Attributes:_
- `class="submit-btn"`
- `type="submit"`

_Position:_ 120×40px at (450, 320)

_Styles:_
```css
display: inline-block;
color: rgb(255, 255, 255);
background-color: rgb(107, 114, 128);
font-size: 14px;
padding: 8px 16px;
```

**Captured at viewport:** 1440×900px

**Screenshot:**
![Annotation 1 screenshot](data:image/jpeg;base64,...)
````

---

## Project structure

```
src/
  content/
    annotator.js       # main content script (uses ES imports)
    selector.js        # CSS selector + metadata extraction
    markdown.js        # AI-facing output formatter
  background/
    service-worker.js  # keyboard shortcut + screenshot capture
  popup/
    popup.html + popup.js
dist-nobuild/          # pre-bundled version for quick installs (no npm needed)
```

---

## Known limitations

- **Cross-origin iframes:** Content inside `<iframe src="https://other-domain.com">` runs in an isolated context. FixativeAI cannot select elements inside a cross-origin iframe.
- **Chrome internal pages:** Extensions can't run on `chrome://`, `chrome-extension://`, or the Chrome Web Store. This is a Chrome policy, not a bug.
- **Shadow DOM in host app:** Elements inside a host page's own shadow roots (some web components) may not be reachable.
- **Screenshot storage:** Each screenshot is ~30-80KB. Chrome extension storage limit is 10MB per origin. Disable the screenshot checkbox in the modal for lightweight annotations.

---

## Roadmap

**v0.3 (planned)**
- [ ] Design token detection (map computed styles → CSS variables / Tailwind classes)
- [ ] Multi-page annotation dashboard
- [ ] Version history / undo
- [ ] Multiple export formats (JSON, XML, GitHub issue markdown)

**v0.4**
- [ ] Responsive breakpoint tagging
- [ ] Accessibility audit integration
- [ ] Reusable annotation templates
- [ ] Element diff tracking

**v1.0**
- [ ] MCP server so Claude Code / Cursor can read annotations directly (no copy-paste)
- [ ] Firefox port
- [ ] Team collaboration with shared cloud annotations

---

## Contributing

Issues and PRs welcome. Areas that need help:
- Cross-browser testing (Firefox, Edge, Brave)
- Selector generation edge cases (Shadow DOM apps, CSS-in-JS with hashed class names)
- MCP server implementation for direct AI agent integration

---

## License

MIT
