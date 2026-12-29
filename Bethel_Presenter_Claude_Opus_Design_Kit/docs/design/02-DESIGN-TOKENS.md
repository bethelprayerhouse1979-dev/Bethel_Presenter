# 02 — Design Tokens

These are starting values for visual calibration. They are not verified against the existing application. Claude must inspect current tokens and Tailwind version before integration.

## 1. Colour tokens

### Light theme

| Token | Suggested value | Purpose |
|---|---:|---|
| `--bp-bg` | `#F7F0E7` | Main canvas |
| `--bp-surface` | `#FFF9F1` | Light card surface |
| `--bp-surface-soft` | `#F1E3D4` | Secondary card |
| `--bp-burgundy` | `#641F2D` | Main wine surface |
| `--bp-burgundy-deep` | `#421722` | Dark feature surface |
| `--bp-burgundy-soft` | `#8B3D4A` | Hover / accent |
| `--bp-text` | `#35151E` | Main text |
| `--bp-text-muted` | `#765B5B` | Supporting text |
| `--bp-gold` | `#C99A45` | Primary accent |
| `--bp-gold-light` | `#E9D4A8` | Gold icon / outline |
| `--bp-olive` | `#777A43` | Botanical accent |
| `--bp-border` | `#E4D5C6` | Subtle border |

### Dark theme

| Token | Suggested value | Purpose |
|---|---:|---|
| `--bp-bg` | `#241018` | Main canvas |
| `--bp-surface` | `#351721` | Main surface |
| `--bp-surface-soft` | `#43212B` | Secondary surface |
| `--bp-burgundy` | `#4A1D29` | Main wine surface |
| `--bp-burgundy-deep` | `#2C1019` | Deep card surface |
| `--bp-burgundy-soft` | `#6C3441` | Hover / accent |
| `--bp-text` | `#F8EEE3` | Main text |
| `--bp-text-muted` | `#D2BDB5` | Supporting text |
| `--bp-gold` | `#D6B46C` | Primary accent |
| `--bp-gold-light` | `#F0DDAF` | Gold icon / outline |
| `--bp-olive` | `#A3A06B` | Botanical accent |
| `--bp-border` | `#67414A` | Subtle border |

Do not use colour alone to convey output state. Pair colour with text and, where useful, an icon.

## 2. Typography

Suggested pairing:
- Display / card headings: a readable editorial serif such as Cormorant Garamond, Libre Baskerville, or the existing licensed/available serif in the project.
- UI labels and descriptions: Inter, Manrope, or the existing sans-serif.
- Scripture / brand statement: italic serif with controlled line length.

Rules:
- Do not load a remote font at runtime for a desktop app.
- Prefer locally bundled, appropriately licensed font files.
- Use no more than two type families plus an optional icon font.
- Use tabular numerals for timers and numeric status values.
- Avoid tiny card descriptions; target 13–15 CSS px at the baseline desktop size.
- Card headings should be 20–28 px depending on card size.
- Toolbar controls should be 13–15 px.

## 3. Spacing scale

Use a consistent 4 px base:
`4, 8, 12, 16, 20, 24, 32, 40, 48, 64`.

Suggested:
- Toolbar horizontal padding: 20–28 px.
- Main dashboard gap: 12–16 px.
- Card internal padding: 20–28 px for large cards; 14–18 px for compact cards.
- Branding panel inner padding: 28–36 px.
- Main content top gap: 16–22 px.

## 4. Radius and borders

- Large feature cards: 20–24 px.
- Utility cards: 16–20 px.
- Toolbar controls: 10–14 px or pill where the existing style calls for it.
- Border: 1 px solid token border.
- Use a second inner highlight only on dark feature cards if it remains subtle.

## 5. Elevation

Use very soft elevation:
- Default: no heavy shadow; rely on tonal separation and border.
- Hover: slight lift (1–2 px) and a modest shadow.
- Focus: visible 2 px focus ring with adequate offset.
- Pressed: return to baseline or slight inset.
- Avoid large blurred shadows that muddy the warm palette.

## 6. Image overlays

For image-backed cards:
- Add a left-to-right or bottom gradient only when required for text contrast.
- Keep text area clean and sufficiently opaque.
- Never darken the entire image so much that the artwork disappears.
- Use the same overlay logic across a family of cards.
- Ensure crop position is explicit per asset (`object-position`).

## 7. Tailwind integration

Do not assume Tailwind v3 or v4. Inspect `package.json`, config files and existing CSS entry points. Keep tokens in CSS custom properties and reference them through the project's supported Tailwind mechanism. Do not migrate Tailwind versions as part of this redesign.
