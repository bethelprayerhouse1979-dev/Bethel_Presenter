# Prompt 04 — Integration and regression QA

Read:
- `docs/design/07-INTERACTION-AND-LOGIC.md`
- `docs/design/08-ELECTRON-AND-APP-INTEGRATION.md`
- `docs/design/10-VISUAL-QA-AND-ACCEPTANCE.md`

Audit every visible interactive control.

For each control report:
- visible label,
- component/file,
- actual action,
- actual source of state,
- loading state,
- error handling,
- keyboard support,
- permissions or security boundary.

Verify:
- navigation,
- theme,
- output start/stop,
- OBS status,
- presenter remote status,
- feature card routes,
- chat,
- user management,
- settings.

Do not create substitute logic for missing integrations. Report unknowns.

Run typecheck, lint, tests, renderer build and Electron package/build if available. Fix only regressions caused by this dashboard work. Do not refactor unrelated application modules.

Return a clear pass/fail matrix and stop for approval.
