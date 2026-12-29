# 09 — Responsive Behaviour and Accessibility

## 1. Window sizes

Test at:
- 1920 × 1080
- 1600 × 900
- 1536 × 864
- 1366 × 768
- 1280 × 720
- a smaller restored window

Do not assume the app will always be maximised.

## 2. Responsive principles

- Preserve the hierarchy: toolbar, primary actions, secondary actions, utilities.
- Collapse rather than squeeze labels to unreadable sizes.
- Keep primary feature cards usable.
- Use a compact navigation pattern when necessary.
- Allow the branding panel to reduce or collapse.
- Prevent horizontal overflow.
- Ensure card actions remain reachable.

## 3. Keyboard interaction

- All actions reachable by keyboard.
- Logical tab order.
- Visible focus ring.
- Enter and Space activate appropriate controls.
- Escape closes menus/dialogs where expected.
- Do not make a clickable `div` without keyboard support; prefer semantic buttons/links.

## 4. Screen reader support

- Provide meaningful accessible names for icon-only controls.
- Use headings in logical order.
- Use status text for output and connection state.
- Do not communicate state by colour alone.
- Decorative images should have empty alt text.
- Informative images should have concise alt text.

## 5. Motion

- Keep transitions subtle and short.
- Avoid parallax or continuous decorative movement.
- Respect `prefers-reduced-motion`.
- Do not animate large card images on every hover.
- Ensure status changes do not rely on animation alone.

## 6. Text scaling

- Test Windows display scaling at 125%, 150% and 200%.
- Avoid fixed heights that clip text.
- Check the toolbar at increased scaling.
- Use CSS pixels and flexible layout rather than assuming physical monitor pixels.
