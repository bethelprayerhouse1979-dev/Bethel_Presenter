import { useRef } from 'react';
import type { KeyboardEvent } from 'react';

const doubleEnterMs = 800;
const panes = '.song-schedule, .song-library, .song-preview, .song-live';
const itemSelector = '.song-row-button, .song-tile';

export function useMockSongKeyboard() {
  const previous = useRef<{ button: HTMLButtonElement; time: number } | null>(null);

  function onKeyDownCapture(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.nativeEvent.isComposing || document.querySelector('.song-modal-backdrop, .drawer, dialog[open]')) {
      previous.current = null;
      return;
    }
    if (!(event.target instanceof HTMLElement)) return;
    const pane = event.target.closest<HTMLElement>(panes);
    if (!pane) return;
    let button: HTMLButtonElement | null = null;
    if (event.target instanceof HTMLButtonElement && event.target.matches(itemSelector)) {
      button = event.target;
    } else if (event.target === pane) {
      button = pane.querySelector<HTMLButtonElement>('.song-list-row.selected .song-row-button, .song-tile.chosen, .song-tile.held')
        ?? pane.querySelector<HTMLButtonElement>(itemSelector);
    }
    if (!button || button.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;

    const now = performance.now();
    const double = !pane.matches('.song-live') && previous.current?.button === button &&
      now - previous.current.time <= doubleEnterMs;
    if (double) {
      previous.current = null;
      button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    } else {
      button.click();
      previous.current = { button, time: now };
    }
  }

  return {
    onKeyDownCapture,
    onPointerDownCapture: () => { previous.current = null; },
    onBlurCapture: () => { previous.current = null; },
  };
}
