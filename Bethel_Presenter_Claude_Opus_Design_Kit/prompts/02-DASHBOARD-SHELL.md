# Prompt 02 — Dashboard shell and toolbar

Read:
- `docs/design/03-DASHBOARD-LAYOUT.md`
- `docs/design/04-COMPONENT-SPECIFICATION.md`
- `docs/design/07-INTERACTION-AND-LOGIC.md`
- `docs/design/08-ELECTRON-AND-APP-INTEGRATION.md`

Implement the dashboard shell only:
- application toolbar,
- branding panel,
- dashboard workspace container,
- responsive CSS grid foundation.

Preserve existing navigation and route state exactly. Reuse the current output state and output action. Do not invent new IPC methods or service APIs.

Do not implement fake buttons. If an existing action cannot be mapped, stop and report the missing integration instead of inventing behaviour.

Use semantic markup, accessible names and visible focus states. Use the design tokens from Phase 01.

Run all available checks and report exact files changed. Stop for review.
