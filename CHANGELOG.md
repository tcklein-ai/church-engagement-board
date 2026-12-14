# Changelog

All notable changes to this project will be documented in this file.

Versioning follows `x.y.z` (with `-beta` during beta testing) in `package.json`:
- `x` (major): Major revisions or breaking changes
- `y` (minor): Minor feature additions or meaningful enhancements
- `z` (patch): Very minor changes, bug fixes, or maintenance updates

---

## [1.0.0-beta] - 2026-12-14

### Added
- **Real-Time Read-Only Kanban Boards (`/board/:id/admin`, `/board/:id/tv`, `/board/:id/workflow/:workflowPcoId`):**
  - Master Swimlane Board grouped by Planning Center Online (PCO) workflow across `New / Triggered`, `Action Required`, and `Waiting / Snoozed` columns, plus a slide-over `Global Archive` drawer for completed cards.
  - Specific Workflow Board displaying native PCO workflow steps as horizontal columns with a `Completed Archive` drawer.
  - Collapsible/foldable workflow swimlane rows on the Master Board (with card/overdue summary badges when folded, `Collapse All` / `Expand All` controls, and `localStorage` persistence) and collapsible step columns on the Specific Workflow Board.
  - Real-time updates via Supabase Postgres Changes and PCO webhook ingestion (`/webhooks/pco` with HMAC-SHA256 signature verification).
- **Connect Track 8-Class Attendance (`/attendance`):**
  - Dedicated PCO write module tracking `Connect 1` through `Connect 8` custom date fields using each logged-in user's native PCO OAuth permissions.
  - Optimistic checkbox updates with per-cell loading locks, local-timezone date recording, attendance dates displayed beneath checked boxes (supporting both `YYYY-MM-DD` and `MM/DD/YYYY`), and clean toast feedback (including PCO `403 Forbidden` handling).
  - Automatic PCO workflow card promotion/completion loop once all 8 classes are marked.
  - Sticky `Name` column and instant attendee search bar for fast iPad/tablet check-in.
- **Authentication & System Configuration:**
  - Planning Center Online OAuth login, permission badges, dark mode toggle, and **Logout** button (including on the Access Denied view).
  - Admin-only System Configuration modal (`AppConfigModal`) to map the target Connect Track workflow and all 8 custom field definitions to Supabase (`pc_app_config`).
  - Dynamic app version display in `SettingsModal` sourced directly from `package.json`.
- **Local Testing (`npm test`):**
  - Added Node built-in unit tests (`server/tests/backend.test.js`) and live Express HTTP smoke tests (`server/tests/smoke.test.js`) covering pagination, rate-limit retry, concurrency batching, JWT/admin middleware, PCO webhook signatures, SPA serving, and auth/read-only guards.

### Fixed & Improved
- Fixed PCO API pagination across sync, attendance, and config endpoints so workflows, steps, cards, and field definitions beyond the first page are never truncated or mistakenly pruned.
- Fixed UTC date shift when marking attendance during evening services by using the local calendar date.
- Fixed `GET /auth/logout` cookie clearing to match `httpOnly`, `secure`, and `sameSite: 'none'` flags.
- Fixed `SettingsModal` dark mode styling and replaced stale `"Drop cards here"` empty-column text with `"No active cards"`.
- Added concurrency batching and `429` rate-limit backoff for PCO `field_data` fetches in `/api/attendance`.
- Eliminated N+1 Supabase step lookups during `/api/sync`, consolidated backend Supabase clients, required auth on `POST /api/sync`, and disabled unauthenticated writes on legacy `POST /api/cards/:id/move`.
- Improved error handling on Attendance data loading, App Config saving, and `Force PCO Sync`.
- Shelved TV Mode (`/board/:id/tv`) behind a `TV_MODE_ENABLED = false` feature flag (redirecting to `/board/default/admin`) while preserving `TvLayout` and TV components for future use.
- Synced `schema.sql` documentation with live columns and tables (`person_pco_id`, `assignee_pco_id`, `is_overdue`, `pc_app_config`, `pc_app_admins`, and `pc_workflow_workflows` realtime replication).
