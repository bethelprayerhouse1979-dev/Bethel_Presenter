# Prompt 01 — Design system foundations

Read:
- `docs/design/01-DESIGN-VISION.md`
- `docs/design/02-DESIGN-TOKENS.md`
- `docs/design/05-THEME-SPECIFICATION.md`
- the approved repository audit report

Implement only the design foundations.

Rules:
- Map the design to the actual repository.
- Preserve current Tailwind version; do not migrate.
- Reuse existing theme state and persistence.
- Use semantic CSS custom properties as the source of truth.
- Do not add dependencies.
- Do not redesign feature cards yet.
- Do not touch Electron main/preload unless the audit proves a necessary and approved change.

Tasks:
1. Add or refine light and dark semantic tokens.
2. Add typography tokens using fonts already available or approved local assets.
3. Add spacing, radius, border and elevation conventions.
4. Ensure theme switching does not create a second state source.
5. Verify existing pages still render correctly.
6. Run typecheck, lint and build.

Report exact files changed, screenshots if available, test results and any deviations. Stop for review.
