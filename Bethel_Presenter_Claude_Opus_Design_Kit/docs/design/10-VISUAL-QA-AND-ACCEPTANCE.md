# 10 — Visual QA and Acceptance

## 1. Baseline capture

Before implementation:
- run the current app,
- capture the current dashboard at fixed window sizes,
- record theme and navigation state,
- record output state,
- note any existing layout defects.

## 2. Screenshot comparison method

For every phase:
1. Capture reference and implementation at the same viewport.
2. Match device scale factor.
3. Match theme.
4. Match scroll position.
5. Compare toolbar height and alignment.
6. Compare branding panel width and composition.
7. Compare card positions, sizes and gaps.
8. Compare typography and line wrapping.
9. Compare artwork focal points and crop.
10. Compare borders, shadows and radii.

Do not chase pixel-perfect differences before the layout and asset crop are correct.

## 3. Visual checklist

- [ ] Toolbar height consistent.
- [ ] Brand mark has correct proportions.
- [ ] Navigation active state is visible.
- [ ] Output state is clear.
- [ ] Branding panel has sufficient negative space.
- [ ] Scripture text is readable.
- [ ] Bible and Songs have strongest card prominence.
- [ ] Secondary cards align.
- [ ] Utility cards share consistent padding.
- [ ] Chat and User Management stack cleanly.
- [ ] Settings remains visible and aligned.
- [ ] No image/text collision.
- [ ] No accidental image lettering.
- [ ] Light and dark themes both feel intentional.
- [ ] No clipping at target resolutions.
- [ ] No horizontal overflow.

## 4. Functional checklist

- [ ] Every existing navigation destination still works.
- [ ] Every dashboard card activates its correct existing workflow.
- [ ] Theme toggle works and persists as before.
- [ ] Start Output invokes the real existing operation.
- [ ] Output state updates from the real result.
- [ ] OBS state is truthful.
- [ ] Presenter Remote state is truthful.
- [ ] Chat and user permissions remain enforced.
- [ ] Settings opens the existing settings workflow.
- [ ] Keyboard navigation works.
- [ ] No console errors.
- [ ] No broken asset paths in packaged build.

## 5. Regression checklist

- [ ] TypeScript check passes.
- [ ] Lint passes.
- [ ] Existing tests pass.
- [ ] Renderer build passes.
- [ ] Electron build/package passes where configured.
- [ ] No new dependency without approval.
- [ ] No preload API widened unnecessarily.
- [ ] No IPC channel silently renamed.
- [ ] No existing route removed.

## 6. Definition of done

The dashboard is done only when:
- visual design is approved in both themes,
- all real actions remain connected,
- output/connection status is accurate,
- supported window sizes are usable,
- automated checks pass,
- packaged application is tested,
- no known critical regression remains.
