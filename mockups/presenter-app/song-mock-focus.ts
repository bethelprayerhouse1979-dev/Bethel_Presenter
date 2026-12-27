export function focusMockLive(initiatingFocus: Element | null, title: string, index: number): void {
  const deadline = Date.now() + 2000;
  const focusWhenReady = () => {
    if (document.activeElement !== initiatingFocus) return;
    const pane = document.querySelector<HTMLElement>('.song-live');
    const buttons = pane ? Array.from(pane.querySelectorAll('.song-tile')) : [];
    if (pane?.querySelector('.song-live-head .muted')?.textContent?.startsWith(`${title} ·`) &&
        buttons[index]?.classList.contains('chosen')) {
      pane.focus({ preventScroll: true });
    } else if (Date.now() < deadline) window.setTimeout(focusWhenReady, 25);
  };
  window.setTimeout(focusWhenReady, 0);
}
