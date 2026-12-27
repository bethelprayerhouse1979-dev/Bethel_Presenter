const navigable = '.song-schedule .song-row-button, .song-library .song-row-button, .song-preview .song-tile, .song-live .song-tile';
const panes = '.song-schedule, .song-library, .song-preview, .song-live';
const lastFocused = new WeakMap<Element, HTMLButtonElement>();

function isBlocked(): boolean {
  return Boolean(document.querySelector('.song-modal-backdrop, .drawer, dialog[open]'));
}

document.addEventListener('click', (event) => {
  if (isBlocked() || !(event.target instanceof Element)) return;
  const pane = event.target.closest<HTMLElement>(panes);
  if (!pane) return;
  const button = event.target.closest<HTMLButtonElement>(navigable);
  if (!button) {
    if (event.target.closest('button, input, textarea, select, a, [contenteditable], [role="separator"]')) return;
    pane.tabIndex = -1;
    pane.focus({ preventScroll: true });
    return;
  }
  if (button.disabled) return;
  lastFocused.set(pane, button);
  button.focus({ preventScroll: true });
  if (button.matches('.song-live .song-tile') && event.detail < 2) {
    button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
  }
});

document.addEventListener('dblclick', (event) => {
  if (event.isTrusted && event.target instanceof Element && event.target.closest('.song-live .song-tile')) {
    event.stopPropagation();
  }
}, true);

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || isBlocked() ||
      !(event.target instanceof HTMLElement) || !event.target.matches(`${navigable}, ${panes}`)) return;

  const current = event.target;
  const pane = current.closest(panes);
  if (!pane) return;
  const isLive = pane.matches('.song-live');
  if (isLive && event.repeat) { event.preventDefault(); return; }
  const selector = pane.matches('.song-preview, .song-live') ? '.song-tiles .song-tile' : '.song-scroll .song-row-button';
  const buttons = Array.from(pane.querySelectorAll<HTMLButtonElement>(selector)).filter((button) => !button.disabled);
  const selected = buttons.find((button) => button.matches('.chosen, .held, [aria-pressed="true"]') ||
    button.closest('.song-list-row.selected'));
  const remembered = lastFocused.get(pane);
  const anchor = current instanceof HTMLButtonElement ? current : selected ?? (remembered && buttons.includes(remembered) ? remembered : undefined);
  const index = anchor ? buttons.indexOf(anchor) : -1;
  event.preventDefault();
  const next = index < 0 ? buttons[0] : buttons[index + (event.key === 'ArrowDown' ? 1 : -1)];
  if (!next) return;
  next.focus({ preventScroll: true });
  next.click();
  next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
});
