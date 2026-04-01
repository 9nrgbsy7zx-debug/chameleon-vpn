# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Structure

```text
artifacts-monorepo/
├── artifacts/              # Deployable applications
│   └── api-server/         # Express API server
├── lib/                    # Shared libraries
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/                # Utility scripts (single workspace package)
│   └── src/                # Individual .ts scripts, run via `pnpm --filter @workspace/scripts run <script>`
├── pnpm-workspace.yaml     # pnpm workspace (artifacts/*, lib/*, lib/integrations/*, scripts)
├── tsconfig.base.json      # Shared TS options (composite, bundler resolution, es2022)
├── tsconfig.json           # Root TS project references
└── package.json            # Root package with hoisted devDeps
```

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`. The root `tsconfig.json` lists all packages as project references. This means:

- **Always typecheck from the root** — run `pnpm run typecheck` (which runs `tsc --build --emitDeclarationOnly`). This builds the full dependency graph so that cross-package imports resolve correctly. Running `tsc` inside a single package will fail if its dependencies haven't been built yet.
- **`emitDeclarationOnly`** — we only emit `.d.ts` files during typecheck; actual JS bundling is handled by esbuild/tsx/vite...etc, not `tsc`.
- **Project references** — when package A depends on package B, A's `tsconfig.json` must list B in its `references` array. `tsc --build` uses this to determine build order and skip up-to-date packages.

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build` in all packages that define it
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly` using project references

## Packages

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes live in `src/routes/` and use `@workspace/api-zod` for request and response validation and `@workspace/db` for persistence.

- Entry: `src/index.ts` — reads `PORT`, starts Express
- App setup: `src/app.ts` — mounts CORS, JSON/urlencoded parsing, routes at `/api`
- Routes: `src/routes/index.ts` mounts sub-routers; `src/routes/health.ts` exposes `GET /health` (full path: `/api/health`)
- Depends on: `@workspace/db`, `@workspace/api-zod`
- `pnpm --filter @workspace/api-server run dev` — run the dev server
- `pnpm --filter @workspace/api-server run build` — production esbuild bundle (`dist/index.cjs`)
- Build bundles an allowlist of deps (express, cors, pg, drizzle-orm, zod, etc.) and externalizes the rest

### `lib/db` (`@workspace/db`)

Database layer using Drizzle ORM with PostgreSQL. Exports a Drizzle client instance and schema models.

- `src/index.ts` — creates a `Pool` + Drizzle instance, exports schema
- `src/schema/index.ts` — barrel re-export of all models
- `src/schema/<modelname>.ts` — table definitions with `drizzle-zod` insert schemas (no models definitions exist right now)
- `drizzle.config.ts` — Drizzle Kit config (requires `DATABASE_URL`, automatically provided by Replit)
- Exports: `.` (pool, db, schema), `./schema` (schema only)

Production migrations are handled by Replit when publishing. In development, we just use `pnpm --filter @workspace/db run push`, and we fallback to `pnpm --filter @workspace/db run push-force`.

### `lib/api-spec` (`@workspace/api-spec`)

Owns the OpenAPI 3.1 spec (`openapi.yaml`) and the Orval config (`orval.config.ts`). Running codegen produces output into two sibling packages:

1. `lib/api-client-react/src/generated/` — React Query hooks + fetch client
2. `lib/api-zod/src/generated/` — Zod schemas

Run codegen: `pnpm --filter @workspace/api-spec run codegen`

### `lib/api-zod` (`@workspace/api-zod`)

Generated Zod schemas from the OpenAPI spec (e.g. `HealthCheckResponse`). Used by `api-server` for response validation.

### `lib/api-client-react` (`@workspace/api-client-react`)

Generated React Query hooks and fetch client from the OpenAPI spec (e.g. `useHealthCheck`, `healthCheck`).

### `artifacts/chameleon-tunnel` (`@workspace/chameleon-tunnel`)

React + Vite frontend dashboard for the Chameleon Tunnel anti-DPI protocol. Displays protocol architecture, live encoding demos, traffic analysis, WebSocket tunnel testing interface, and DPI resistance comparison.

- Entry: `src/App.tsx` — routes via wouter
- Pages: `src/pages/home.tsx` — main dashboard with 5 tabs (Architecture, Demo, Traffic, WebSocket, vs DPI)
- Tunnel client: `src/lib/tunnel-client.ts` — browser-side frame encoder/decoder matching server protocol
- Vite proxy: proxies `/api` to API server (port 8080) for backend communication
- Port: 18515, preview path: `/chameleon-tunnel/`

### Chameleon Tunnel Protocol (in `artifacts/api-server/src/routes/tunnel.ts`)

Custom anti-DPI tunneling protocol over WebSocket. Features:
- Per-frame XOR obfuscation with random 12-byte nonce + SHA256 key derivation
- Random padding (0-1024 bytes) per frame to prevent size-based fingerprinting
- Timing jitter (0-100ms) to prevent timing analysis
- NOISE frames mixed with DATA to obscure traffic patterns
- Frame types: AUTH, AUTH_OK, AUTH_FAIL, DATA, PING, PONG, NOISE, CLOSE
- WebSocket server on `/api/tunnel/ws` with key-based authentication
- REST endpoints: `/api/tunnel/info`, `/api/tunnel/demo`, `/api/tunnel/traffic-sample`

### `artifacts/chameleon-vpn` (`@workspace/chameleon-vpn`)

Expo React Native mobile VPN client app. Dark-themed UI inspired by NordVPN/Mullvad with Chameleon Core protocol branding.

- 4 tabs: Connect (main VPN screen), Servers (server list), Logs (engine log viewer), Settings (server config + anti-DPI toggles)
- **ChameleonEngine** (`lib/chameleon-engine.ts`): Real WebSocket tunnel protocol engine
  - Full protocol: AUTH handshake, DATA, PING/PONG keepalive, NOISE frames, CLOSE
  - Per-frame XOR obfuscation with SHA-256 nonce key derivation
  - Random padding (0-1024 bytes per frame)
  - Timing jitter (0-100ms random delays)
  - NOISE frame generation to mask traffic patterns
  - Auto-reconnect (3 attempts)
  - Real-time stats tracking (bytes, frames, latency, noise count)
- VpnContext: wraps ChameleonEngine, manages connection lifecycle, settings persistence
- Settings: Tunnel Key + Server URL configuration, 4 anti-DPI toggles (XOR, padding, jitter, noise)
- Logs tab: real-time engine log viewer with test data sending
- Uses AsyncStorage for persistent settings
- Port: 18720 (Expo dev server), preview via Expo Go QR or web at Expo domain

### `scripts` (`@workspace/scripts`)

Utility scripts package. Each script is a `.ts` file in `src/` with a corresponding npm script in `package.json`. Run scripts via `pnpm --filter @workspace/scripts run <script>`. Scripts can import any workspace package (e.g., `@workspace/db`) by adding it as a dependency in `scripts/package.json`.
