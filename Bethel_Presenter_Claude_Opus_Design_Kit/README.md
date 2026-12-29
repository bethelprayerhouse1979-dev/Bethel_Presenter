# Bethel Presenter — Claude Opus Dashboard Design & Engineering Kit

**Purpose:** A detailed hand-off package for redesigning the dashboard of the existing Bethel Presenter Windows application.

**Known stack (provided by the owner):** Electron + electron-vite, React, TypeScript, Tailwind CSS. Existing navigation must be preserved. Preferred coding model: Claude Opus through GitHub Copilot.

> This is a design and implementation blueprint, not a repository audit. It intentionally does not claim to know your real file paths, components, IPC channels, services, Tailwind version, or current application behaviour. Claude must inspect the repository before changing code.

## Package map

- `docs/design/01-DESIGN-VISION.md` — visual direction and design principles
- `docs/design/02-DESIGN-TOKENS.md` — palette, typography, spacing, radii, elevation
- `docs/design/03-DASHBOARD-LAYOUT.md` — desktop composition, grid, card proportions
- `docs/design/04-COMPONENT-SPECIFICATION.md` — component responsibilities and states
- `docs/design/05-THEME-SPECIFICATION.md` — light/dark behaviour and contrast
- `docs/design/06-ART-DIRECTION-AND-ASSETS.md` — image art direction, crop rules, export specs
- `docs/design/07-INTERACTION-AND-LOGIC.md` — user interactions, states, error handling
- `docs/design/08-ELECTRON-AND-APP-INTEGRATION.md` — security, IPC, persistence, output safety
- `docs/design/09-RESPONSIVE-AND-ACCESSIBILITY.md` — resizing, keyboard, accessibility
- `docs/design/10-VISUAL-QA-AND-ACCEPTANCE.md` — visual and functional acceptance checks
- `prompts/00-REPOSITORY-AUDIT.md` — first prompt: inspect only
- `prompts/01-DESIGN-SYSTEM.md` — implement tokens and foundations
- `prompts/02-DASHBOARD-SHELL.md` — implement layout and toolbar
- `prompts/03-CARDS-AND-ARTWORK.md` — implement feature and utility cards
- `prompts/04-INTEGRATION-AND-QA.md` — connect existing behaviour and validate
- `prompts/05-VISUAL-REFINEMENT.md` — screenshot-driven polish
- `samples/sample-dashboard-frame.svg` — editable SVG layout concept, not a production screenshot
- `samples/asset-manifest-template.json` — image inventory template

## Recommended use

1. Commit or back up the current working branch.
2. Open the existing repository in VS Code.
3. Select Claude Opus in GitHub Copilot Agent mode.
4. Give Claude `prompts/00-REPOSITORY-AUDIT.md` first.
5. Have Claude inspect and report actual repository facts. Do not let it implement yet.
6. Review the report and map the blueprint to the real project.
7. Implement one phase at a time, running the app after every phase.
8. Compare screenshots at the same window size and device scale.
9. Never approve a visual change that silently breaks a working card action, route, IPC bridge, or output flow.

## Non-negotiable project rules

- Preserve existing navigation and application workflows.
- Do not invent IPC channel names or preload methods.
- Do not expose Electron privileged APIs to the renderer.
- Do not add dependencies without a written reason and approval.
- Do not replace existing working state management just to match a mock-up.
- Do not hard-code absolute screen coordinates for the dashboard.
- Keep artwork separate from functional UI.
- Treat all sample text and visuals as design guidance; verify real product copy in the repository.
