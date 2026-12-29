# 05 — Theme Specification

## 1. Theme principles

Light and dark modes should feel like two intentional art directions, not simply inverted colours.

Light:
- warm ivory background,
- cream utility cards,
- burgundy image cards,
- dark wine text,
- antique gold accents,
- pale botanical/landscape art.

Dark:
- deep wine canvas,
- burgundy and plum surfaces,
- warm ivory text,
- muted gold icons,
- restrained borders,
- artwork with deeper shadows and warm highlights.

## 2. Theme implementation

- Use one source of truth for theme state.
- Use semantic CSS variables.
- Avoid component-specific hex values.
- Do not use `dark:` classes inconsistently if the app already uses a class-based theme system.
- Keep theme choice persisted with the current app's established storage layer.
- Confirm the initial theme before first paint if possible.

## 3. Artwork strategy

Option A — one image per card with theme-specific overlays:
- Easier to maintain.
- Works where artwork has broad tonal range.
- Must validate contrast in both modes.

Option B — light and dark asset variants:
- Best for highly art-directed compositions.
- More control over the mood.
- Requires maintaining two exports per card.

Recommendation: use separate theme variants for the large hero cards and a shared image plus overlay for simpler utility cards.

## 4. Contrast and readability

- Body text should meet WCAG AA contrast where practical.
- Large text should maintain at least 3:1 contrast.
- Never place small text directly over a busy image without a scrim.
- Do not rely on gold text over pale cream.
- Check all disabled states for legibility.

## 5. Theme acceptance

- All cards remain legible.
- Active navigation is obvious.
- Output state is unmistakable.
- Focus rings are visible in both modes.
- Artwork retains detail.
- No pure-black slabs unless the existing product has a specific technical reason.
- Theme switching does not reset navigation or lose form state.
