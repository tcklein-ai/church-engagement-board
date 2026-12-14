# Passion Kanban

A real-time visual dashboard for tracking people through **Planning Center Online (PCO)** workflows, paired with a dedicated **8-Class Connect Track Attendance** tracker.

## Architecture

Passion Kanban runs as a single monolithic Node.js/Express + React/Vite service (deployed on **Render**) backed by **Supabase PostgreSQL**:

```
PCO Webhooks (/webhooks/pco) ──▶ Express Server (server/) ──▶ Supabase Postgres
PCO Startup/Manual Sync      ──▶                                    │
                                                            Realtime (pg_changes)
                                                                    ▼
Connect Track Attendance ◀──▶ Express (/api/attendance)   React SPA (src/ → dist/)
(PCO OAuth user token)        (only PCO write module)     Read-Only Kanban Boards
```

### Key Principles
- **Read-Only Kanban Boards (`/board/:id/admin`, `/board/:id/workflow/:workflowPcoId`):** PCO is the single source of truth. Clicking any card opens it directly in Planning Center, and PCO webhooks push updates to Supabase in real time.
- **Connect Track Attendance (`/attendance`):** The sole PCO write module. Tracks `Connect 1` through `Connect 8` custom date fields using each logged-in user's native PCO OAuth permissions, and automatically promotes/completes a person's workflow card once all 8 classes are marked.
- **Admin Configuration (`AppConfigModal`):** Restricted to `isAppAdmin` users (super admin or `pc_app_admins`), mapping the Connect Track workflow and all 8 custom fields into `pc_app_config`.

## Repository Layout

```
server/
  server.js                   Express entrypoint & static dist/ serving
  lib/
    authMiddleware.js         JWT cookie auth (requireAuth, requireAdmin)
    columnMapping.js          Default PCO step → universal board column mapping
    pcoClient.js              Paginated PCO fetcher, 429 retry, concurrency cap
    supabase.js               Shared Supabase service-role client
    verifyPcoSignature.js     HMAC-SHA256 PCO webhook signature verification
  routes/
    attendance.js             GET/POST /api/attendance (8-class Connect Track)
    auth.js                   PCO OAuth login, callback, /auth/me, /auth/logout
    cards.js                  Read-only guard (403 on legacy move endpoint)
    config.js                 Admin-only /api/config & PCO workflow/field lookups
    sync.js                   Paginated full PCO → Supabase sync
    webhooks.js               POST /webhooks/pco real-time event processor
  tests/
    backend.test.js           Unit tests (Node built-in test runner)
    smoke.test.js             Local Express HTTP smoke tests
src/
  App.jsx                     Router (Kanban boards, Attendance, shelved TV flag)
  components/
    GlobalLayout.jsx          Auth shell, navigation, dark mode, Logout, Admin modal
    SwimlaneBoard.jsx         Master workflow swimlane board + collapsible rows
    SpecificWorkflowBoard.jsx Step-by-step workflow board + collapsible columns
    AppConfigModal.jsx        Admin PCO workflow & 8-class field configuration
    SettingsModal.jsx         Completed card lookback window & dynamic app version
  hooks/
    useRealtimeBoard.js       Supabase Realtime subscription for workflows/steps/cards
  pages/
    Attendance.jsx            Connect Track 8-class attendance grid
schema.sql                    Supabase PostgreSQL schema, RLS, and Realtime setup
CHANGELOG.md                  Release history synced with package.json version
```

## Local Development & Scripts

```bash
npm install
npm run dev      # Start Vite frontend dev server
npm run build    # Build production frontend bundle to dist/
npm start        # Start Express server (serves API + dist/)
npm test         # Run backend unit tests and local Express smoke tests
```

## Versioning & Changelog

Versions follow `x.y.z` (with `-beta` during beta testing) in `package.json` and are documented in [CHANGELOG.md](./CHANGELOG.md).
