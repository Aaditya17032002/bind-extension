# Power Platform DevTools

> In-browser CRUD/debug/metadata console for Power Pages and Model-Driven Apps.

A Chromium browser extension (Manifest V3) that eliminates the friction of slow design-time iteration in Power Apps. It auto-detects which surface you're on, loads Dataverse schema via shared Entra ID session cookies, and provides a full CRUD console with lookup-bind helpers — right in your DevTools.

## Features (Phase 1 — MVP)

- **Surface auto-detection** — Identifies Power Pages (`/_api/`) and Model-Driven Apps (`Xrm`) automatically
- **Cross-tab metadata loader** — Fetches Dataverse schema using shared session cookies, cached for 24h
- **Web API CRUD console** — Read, Update, Create, Delete records with full payload preview
- **Lookup-bind helper** — The #1 differentiator. Shows `ReferencedEntityNavigationPropertyName`, target tables, and generates correct `@odata.bind` syntax
- **Payload preview** — See the exact HTTP request (URL, headers, body) before every write operation
- **Request inspector** — Full response with status, timing, headers, body, and before/after diff
- **CSRF token management** — Auto-discovers and refreshes the anti-forgery token for Power Pages
- **Error decoder** — Maps Dataverse hex error codes to plain-English explanations with fixes
- **Dark/light mode** — Both first-class, dark by default

## Install

### Unpacked (Development)

1. Clone or download this repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Build the extension:
   ```bash
   npm run build
   ```
4. Open Chrome/Edge → `chrome://extensions/`
5. Enable "Developer mode"
6. Click "Load unpacked" → select the `.output/chrome-mv3` folder
7. Navigate to a Power Pages site or Model-Driven App
8. Open DevTools (F12) → find the **Power Platform** tab

### Development Mode

```bash
npm run dev
```

This starts the WXT dev server with hot module replacement. The extension auto-reloads on changes.

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Browser Tab                       │
│  ┌─────────────────────────────────────────────────┐ │
│  │  Content Script                                  │ │
│  │  • Surface detection (Xrm / __RequestVerif...)   │ │
│  │  • CSRF token extraction                        │ │
│  │  • Environment URL discovery                    │ │
│  └──────────────┬──────────────────────────────────┘ │
│                 │ chrome.runtime.sendMessage          │
│  ┌──────────────▼──────────────────────────────────┐ │
│  │  Service Worker (Background)                     │ │
│  │  • Cross-origin Dataverse fetch (credentials)    │ │
│  │  • Metadata caching (chrome.storage.local)       │ │
│  │  • CRUD operation routing                        │ │
│  │  • Tab surface state management                  │ │
│  └──────────────┬──────────────────────────────────┘ │
│                 │ chrome.runtime.sendMessage          │
│  ┌──────────────▼──────────────────────────────────┐ │
│  │  DevTools Panel (React)                          │ │
│  │  • 3-column layout (Nav / Workspace / Inspector) │ │
│  │  • CRUD tabs (Read / Update / Create / Delete)   │ │
│  │  • Lookup-bind helper                           │ │
│  │  • Payload preview & response viewer            │ │
│  │  • Error decoder                                 │ │
│  └─────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | [WXT](https://wxt.dev) (Vite-based extension framework) |
| UI | React 19, TypeScript |
| Components | Radix UI primitives |
| Styling | Tailwind CSS v4 + design tokens (`tokens.css`) |
| State | Zustand |
| Icons | Lucide React |
| Testing | Vitest |

## Design Tokens

All visual styling is controlled from a single file: [`src/assets/tokens.css`](src/assets/tokens.css).

- Colors, spacing, radii, typography, shadows, transitions, z-indices
- Dark mode (default) and light mode
- Field type color palette
- HTTP status semantic colors

## Project Structure

```
src/
├── entrypoints/          # WXT entry points
│   ├── background.ts     # Service worker
│   ├── content.ts        # Content script
│   ├── devtools.html/ts   # DevTools bridge
│   ├── panel.html         # Panel HTML
│   └── panel/             # React app
├── lib/                  # Business logic
│   ├── api/              # Dataverse & Power Pages clients
│   ├── errors/           # Error decoder
│   ├── messaging/        # Typed message protocol
│   ├── storage/          # Cache & preferences
│   └── utils/            # Helpers
├── components/           # React components
│   ├── ui/               # Radix-based primitives
│   ├── layout/           # Shell, TopBar, Navigator, Inspector
│   ├── features/         # CRUD, LookupBinder, ErrorDisplay
│   └── stubs/            # Phase 2/3 placeholders
└── stores/               # Zustand stores
```

## Roadmap

### Phase 2 — Model-Driven Depth
- [ ] Bulk operations (CSV import, owner reassign, lookup backfill)
- [ ] Schema browser (searchable tree with raw JSON view)
- [ ] Request history with replay and "export as script"

### Phase 3 — Polish
- [ ] Power Pages permission overlay
- [ ] Command palette (Ctrl+K)
- [ ] DOM scraper fallback for field harvesting

## Non-Goals

- Solution import/export (use PAC CLI)
- Code editor (use your own editor)
- Service principal auth (we piggyback on browser session)
- AI features (schema understanding is the moat; LLM later)

## Privacy

This extension:
- ❌ Does NOT phone home or send analytics
- ❌ Does NOT execute remote code
- ❌ Does NOT store data outside your browser
- ✅ Uses `chrome.storage.local` for metadata cache
- ✅ Uses `chrome.storage.sync` for preferences only
- ✅ All data stays in your browser session

## Contributing

1. Fork the repo
2. `npm install && npm run dev`
3. Make changes (WXT provides HMR)
4. Run tests: `npm test`
5. Build: `npm run build`
6. Submit a PR

## License

MIT
