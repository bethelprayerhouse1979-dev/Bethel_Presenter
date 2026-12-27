import { useRef } from 'react';

const panes = '.song-schedule, .song-library, .song-preview, .song-live';
const navigable = '.song-row-button, .song-tile';
function blocked() { return Boolean(document.querySelector('.song-modal-backdrop, .drawer, dialog[open]')); }

export function useSongPaneNavigation() {
  const remembered = useRef(new WeakMap<Element, HTMLButtonElement>());
  const previousEnter = useRef<{ button: HTMLButtonElement; time: number } | null>(null);
  function onKeyDownCapture(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      event.nativeEvent.isComposing || blocked()) { previousEnter.current = null; return; }
    if (!(event.target instanceof HTMLElement)) return;
    const pane = event.target.closest<HTMLElement>(panes);
    if (!pane) return;
    const button = event.target instanceof HTMLButtonElement && event.target.matches(navigable) ? event.target :
      event.target === pane ? pane.querySelector<HTMLButtonElement>('.song-list-row.selected .song-row-button, .song-tile.chosen, .song-tile.held')
        ?? pane.querySelector<HTMLButtonElement>(navigable) : null;
    if (!button || button.disabled) return;
    event.preventDefault(); event.stopPropagation();
    if (event.repeat) return;
    const now = performance.now();
    if (!pane.matches('.song-live') && previousEnter.current?.button === button && now - previousEnter.current.time <= 800) {
      previousEnter.current = null;
      button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    } else {
      button.click();
      previousEnter.current = { button, time: now };
    }
  }
  function onClick(event: React.MouseEvent<HTMLDivElement>) {
    if (blocked() || !(event.target instanceof Element)) return;
    const pane = event.target.closest<HTMLElement>(panes);
    if (!pane) return;
    const button = event.target.closest<HTMLButtonElement>(navigable);
    if (button) {
      if (!button.disabled) { remembered.current.set(pane, button); button.focus({ preventScroll: true }); }
      return;
    }
    if (event.target.closest('button, input, textarea, select, a, [contenteditable], [role="separator"]')) return;
    pane.focus({ preventScroll: true });
  }
  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      !['ArrowUp', 'ArrowDown'].includes(event.key) || blocked() ||
      !(event.target instanceof HTMLElement) || !event.target.matches(`${panes}, ${navigable}`)) return;
    const pane = event.target.closest(panes);
    if (!pane) return;
    event.preventDefault();
    if (pane.matches('.song-live') && event.repeat) return;
    const selector = pane.matches('.song-preview, .song-live') ? '.song-tiles .song-tile' : '.song-scroll .song-row-button';
    const buttons = Array.from(pane.querySelectorAll<HTMLButtonElement>(selector)).filter((button) => !button.disabled);
    const selected = buttons.find((button) => button.matches('.chosen, .held, [aria-pressed="true"]') || button.closest('.song-list-row.selected'));
    const last = remembered.current.get(pane);
    const anchor = event.target instanceof HTMLButtonElement ? event.target : selected ?? (last && buttons.includes(last) ? last : undefined);
    const index = anchor ? buttons.indexOf(anchor) : -1;
    const next = index < 0 ? buttons[0] : buttons[index + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    remembered.current.set(pane, next);
    next.focus({ preventScroll: true }); next.click(); next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  return { onClick, onKeyDown, onKeyDownCapture,
    onPointerDownCapture: () => { previousEnter.current = null; },
    onBlurCapture: () => { previousEnter.current = null; } };
}
