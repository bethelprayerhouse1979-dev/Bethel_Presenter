import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

type Action = {
  id: string;
  label: string;
  description: string;
  group: 'Output' | 'Service media' | 'Navigation';
  selector: string;
  buttonText?: string;
  initial: string;
  live?: boolean;
};

const actions: Action[] = [
  { id: 'blank', label: 'Blank output', description: 'Hide the current output.', group: 'Output', selector: '.header button', buttonText: 'Blank output', initial: 'Ctrl+Shift+F8', live: true },
  { id: 'go-live', label: 'Go Live', description: 'Send the selected song preview to Live.', group: 'Output', selector: '[aria-label="Song controls"] button', buttonText: 'Go Live →', initial: 'Ctrl+Shift+F9', live: true },
  { id: 'stop', label: 'Stop output', description: 'Close the output.', group: 'Output', selector: '.header button', buttonText: 'Stop output', initial: '', live: true },
  ...['Intro', 'Prayer', 'Announcement', 'Communion', 'Monthly promise', 'Yearly promise', 'Special notice', 'Outro'].map((label) => ({
    id: `media-${label}`, label, description: 'Show the assigned service media.', group: 'Service media' as const,
    selector: '.service-list button', buttonText: label, initial: '', live: true,
  })),
  { id: 'search', label: 'Search songs', description: 'Focus song search when Songs is open.', group: 'Navigation', selector: '.song-search', initial: '' },
];

type Bindings = Record<string, string>;
const defaults = (): Bindings => Object.fromEntries(actions.map((action) => [action.id, action.initial]));

function keyFor(event: KeyboardEvent): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return null;
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', event.metaKey && 'Meta', key]
    .filter(Boolean).join('+');
}

function invalidBinding(event: KeyboardEvent): string | null {
  const key = event.key;
  if (event.metaKey || event.getModifierState('AltGraph')) return 'Windows/Command and AltGr combinations are reserved.';
  if (['Tab', 'Escape', 'Enter', ' ', 'ArrowUp', 'ArrowDown'].includes(key) && !event.ctrlKey && !event.altKey && !event.shiftKey) {
    return 'That key is reserved for navigation or controls. Add a modifier.';
  }
  if (['F1', 'F5', 'F10', 'F11', 'F12'].includes(key) && !event.ctrlKey && !event.altKey && !event.shiftKey) {
    return 'That key is reserved by the browser or operating system.';
  }
  if ((event.altKey && key === 'F4') || (event.ctrlKey && !event.altKey && ['l', 'n', 'p', 'q', 'r', 't', 'w'].includes(key.toLowerCase()))) {
    return 'That combination is reserved by the browser or operating system.';
  }
  return null;
}

function findTarget(action: Action): HTMLElement | null {
  return Array.from(document.querySelectorAll<HTMLElement>(action.selector)).find((element) =>
    !element.closest('[hidden]') && (!action.buttonText || element.textContent?.trim() === action.buttonText),
  ) ?? null;
}

export function Shortcuts() {
  const [target, setTarget] = useState<Element | null>(null);
  const [bindings, setBindings] = useState<Bindings>(defaults);
  const [capture, setCapture] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const update = () => {
      const slot = document.querySelector('.mock-keyboard-slot');
      setTarget(slot);
      if (!slot || slot.closest('[hidden]')) setCapture(null);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.getElementById('root')!, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.isComposing || event.repeat) return;
      if (capture) {
        if (event.key === 'Tab') { setCapture(null); setMessage('Shortcut capture cancelled.'); return; }
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.key === 'Escape') { setCapture(null); setMessage('Shortcut capture cancelled.'); return; }
        const key = keyFor(event);
        if (!key) return;
        const invalid = invalidBinding(event);
        if (invalid) { setMessage(invalid); return; }
        const conflict = actions.find((action) => action.id !== capture && bindings[action.id] === key);
        if (conflict) { setMessage(`${key.replaceAll('+', ' + ')} is already assigned to ${conflict.label}. Choose another shortcut or clear it first.`); return; }
        setBindings((current) => ({ ...current, [capture]: key }));
        setCapture(null);
        setMessage(`Shortcut assigned to ${actions.find((action) => action.id === capture)?.label}.`);
        return;
      }
      if (document.querySelector('.drawer, .song-modal-backdrop, dialog[open]') ||
          (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'))) return;
      const key = keyFor(event);
      const action = actions.find((item) => key && bindings[item.id] === key);
      if (!action) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const control = findTarget(action);
      if (!control || (control instanceof HTMLButtonElement && control.disabled)) {
        setMessage(`${action.label} is unavailable in the current view or output state.`);
        return;
      }
      if (action.id === 'search') control.focus();
      else control.click();
      setMessage(`${action.label} activated in the mock.`);
    }
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [bindings, capture]);

  return <>
    <div className="mock-shortcut-status" role="status" aria-live="polite">{(!target || target.closest('[hidden]')) && message}</div>
    {target && createPortal(<section className="mock-shortcuts-card mock-settings-section">
        <h2>Keyboard shortcuts</h2>
        <p className="muted">Mock only: assignments reset on reload. Select Assign, then press a key or combination. Escape cancels. Keyboard-like remotes can be tried here; device detection is not simulated.</p>
        <p className="mock-shortcut-warning">LIVE actions change output immediately. Shortcuts do not run while typing or while a dialog or drawer is open. ↑ / ↓ still control the active song pane.</p>
        <div className="mock-shortcut-actions"><button className="button button-outline compact" onClick={() => {
          setBindings(defaults()); setCapture(null); setMessage('Default shortcuts restored.');
        }}>Restore defaults</button></div>
        <p className="mock-shortcut-message" role="status" aria-live="polite">{message || (capture ? 'Press a key or combination. Escape cancels.' : 'Choose an action to assign a shortcut.')}</p>
        {(['Output', 'Service media', 'Navigation'] as const).map((group) => <div className="mock-shortcut-group" key={group}>
          <h3>{group}</h3>
          {actions.filter((action) => action.group === group).map((action) => <div className="mock-shortcut-row" key={action.id}>
            <div><strong>{action.label}</strong> {action.live && <span className="mock-live-badge">LIVE</span>}<p className="muted">{action.description}</p></div>
            <div className="mock-shortcut-binding"><kbd>{bindings[action.id] ? bindings[action.id].replaceAll('+', ' + ') : 'Not assigned'}</kbd>
              <button className="button button-outline compact" aria-label={`Assign shortcut for ${action.label}`}
                onClick={() => { setCapture(action.id); setMessage(`Press a shortcut for ${action.label}. Escape cancels.`); }}>
                {capture === action.id ? 'Press keys…' : 'Assign'}
              </button>
              <button className="button button-outline compact" aria-label={`Clear shortcut for ${action.label}`}
                disabled={!bindings[action.id]} onClick={() => { setBindings((current) => ({ ...current, [action.id]: '' })); setCapture(null); setMessage(`Shortcut cleared for ${action.label}.`); }}>Clear</button>
            </div>
          </div>)}
        </div>)}
    </section>, target)}
  </>;
}
