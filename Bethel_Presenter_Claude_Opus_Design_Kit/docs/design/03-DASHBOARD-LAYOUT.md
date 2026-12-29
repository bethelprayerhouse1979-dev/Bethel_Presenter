# 03 — Dashboard Layout Specification

## 1. Desktop frame

Reference baseline for initial implementation:
- Viewport: 1536 × 900 CSS px.
- Device scale factor: 1.
- Toolbar: approximately 68–76 px high.
- Main content: remaining viewport height.
- Outer content padding: 18–24 px.
- Branding column: 280–320 px.
- Workspace: remaining width.
- Grid gap: 12–16 px.

These are calibration targets, not hard-coded universal dimensions.

## 2. Layout zones

### A. Toolbar

Left to right:
1. Menu button.
2. Bethel Presenter mark and wordmark.
3. Existing section navigation.
4. Theme control.
5. Output state indicator.
6. Start Output primary action.
7. Overflow menu.

Requirements:
- Preserve existing navigation destinations, route state and active state.
- On narrower widths, use the existing responsive navigation pattern or collapse navigation into a menu. Do not let controls wrap randomly.
- Output status must be readable and visible.
- Start Output must use the real existing output action; do not create a fake toggle.
- Show loading/disabled states while output is starting or stopping.

### B. Branding panel

Suggested width: `clamp(240px, 20vw, 330px)`.

Contents:
- Decorative foliage at top-left.
- Small uppercase brand label.
- Thin gold separator.
- Main Scripture statement.
- Scripture reference.
- Painterly mountain landscape near bottom.
- Optional botanical detail at lower edge.

The brand panel should not compete with the main cards. Keep enough negative space around the verse.

### C. Main feature workspace

Primary row:
- Bible.
- Songs.

Secondary row:
- Bethel Announcements.
- Media.
- Stage View.

Utility row:
- Presenter Remote.
- OBS Remote.
- Stream Overlays & Mirror.
- Chat.
- User Management.
- Settings.

Possible wide-screen grid:
- Workspace columns: `repeat(12, minmax(0, 1fr))`.
- Bible: 6 columns.
- Songs: 6 columns.
- Announcements: 4 columns.
- Media: 4 columns.
- Stage View: 4 columns.
- Presenter Remote: 2 columns.
- OBS Remote: 2 columns.
- Stream Overlays: 3 columns.
- Chat + User Management: 2–3 columns, stacked.
- Settings: 2 columns.

Use CSS grid placement and minimum sizes. Do not force the exact column count when the window is smaller.

## 3. Suggested grid behaviour

At wide desktop:
- Show branding panel and full card grid.
- Show all toolbar navigation labels.
- Keep utility descriptions visible.

At medium desktop:
- Reduce branding panel width.
- Reduce card gaps and padding.
- Keep primary cards in a two-column row if minimum widths permit.
- Allow compact utilities to reduce descriptions only when the meaning remains clear.

At narrow window:
- Collapse branding panel into a compact brand strip or top section.
- Use two-column feature cards when possible.
- Stack utility cards.
- Keep Start Output reachable.
- Never allow horizontal page overflow.

## 4. Card proportions

Use aspect ratios as guidance, not fixed dimensions:
- Bible / Songs: around 2.2–2.8:1.
- Announcements / Media / Stage View: around 1.5–1.9:1.
- Utility cards: around 1.2–1.7:1.
- Compact Chat / User Management: around 2.5–3.4:1.

Cards should adapt to content. Use `min-height` and grid row sizing rather than clipping text.

## 5. Composition rules

- Keep card text in a consistent safe zone, usually left 30–40%.
- Place focal image subject away from the text zone.
- Keep icons in a consistent top-left alignment.
- Arrow/action affordance should be in a predictable location.
- The card image must not hide or overlap text.
- Avoid repeated focal subjects in adjacent cards.
- Keep negative space around the main Bible and Songs imagery.

## 6. Layout resilience

Test:
- 1920 × 1080.
- 1600 × 900.
- 1536 × 864.
- 1366 × 768.
- 1280 × 720.
- A resized non-maximised window.

Use CSS grid/flex, `minmax()`, `clamp()`, and responsive breakpoints. Do not use absolute positioning for the overall layout.
