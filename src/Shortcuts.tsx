import { useEffect, useState } from 'react';
import { addedServiceSlots, serviceLabels, serviceSlots } from '../shared/display';
import type { ServiceSlot } from '../shared/display';

export type ShortcutAction = 'blank' | 'go-live' | 'stop' | 'search' | 'next-item' | 'bible-jump' | ServiceSlot;
const actions: { id: ShortcutAction; label: string; live: boolean; initial: string }[] = [
  { id: 'blank', label: 'Blank output', live: true, initial: 'Ctrl+Shift+F8' },
  { id: 'go-live', label: 'Go Live', live: true, initial: 'Ctrl+Shift+F9' },
  { id: 'stop', label: 'Stop output', live: true, initial: '' },
  ...serviceSlots.map((slot) => ({ id: slot, label: serviceLabels[slot], live: true, initial: '' })),
  { id: 'next-item', label: 'Next service item', live: true, initial: '' },
  { id: 'search', label: 'Search songs', live: false, initial: '' },
  { id: 'bible-jump', label: 'Go to a Bible verse', live: false, initial: '' },
];
// Added after shortcuts were first saved, so an older saved set is still complete without them.
const addedActions: string[] = [...addedServiceSlots, 'next-item', 'bible-jump'];
type Bindings = Record<string, string>;
const storageKey = 'bethel-presenter-shortcuts-v1';
const changed = 'presenter-shortcuts-changed';
const defaults = (): Bindings => Object.fromEntries(actions.map((action) => [action.id, action.initial]));

function combination(event: KeyboardEvent): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return null;
  return [event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift',
    event.key.length === 1 ? event.key.toUpperCase() : event.key].filter(Boolean).join('+');
}
function reserved(event: KeyboardEvent): boolean {
  const key = event.key;
  return event.metaKey || event.getModifierState('AltGraph') ||
    (!event.ctrlKey && !event.altKey && !event.shiftKey && ['Tab', 'Escape', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'F1', 'F5', 'F10', 'F11', 'F12'].includes(key)) ||
    (event.altKey && ['F4', 'Tab', 'Escape'].includes(key)) ||
    (event.ctrlKey && !event.altKey && ['l', 'n', 'p', 'q', 'r', 't', 'w'].includes(key.toLowerCase()));
}
function load(): { bindings: Bindings; error: string } {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { bindings: defaults(), error: '' };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid shortcut settings.');
    const bindings = defaults();
    const assigned = new Set<string>();
    for (const [id, binding] of Object.entries(value)) {
      if (!actions.some((action) => action.id === id) || typeof binding !== 'string' || binding.length > 80 ||
          (binding !== '' && (!/^(Ctrl\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F(?:[1-9]|1[0-2])|Arrow(?:Up|Down|Left|Right)|Enter|Escape|Tab|Home|End|PageUp|PageDown|Delete|Backspace| )$/.test(binding) || assigned.has(binding)))) {
        throw new Error('Invalid or conflicting shortcut settings.');
      }
      if (binding) assigned.add(binding);
      if (binding) {
        const parts = binding.split('+');
        const key = parts[parts.length - 1];
        if (reserved(new KeyboardEvent('keydown', { key, ctrlKey: parts.includes('Ctrl'), altKey: parts.includes('Alt'), shiftKey: parts.includes('Shift') }))) {
          throw new Error('Saved shortcut uses a reserved key.');
        }
      }
      bindings[id] = binding;
    }
    if (actions.some((action) => !(action.id in value) && !addedActions.includes(action.id))) throw new Error('Incomplete shortcut settings.');
    return { bindings, error: '' };
  } catch (reason) {
    return { bindings: Object.fromEntries(actions.map((action) => [action.id, ''])),
      error: `Keyboard shortcuts could not be loaded and are disabled. Review Settings > Keyboard. ${reason instanceof Error ? reason.message : String(reason)}` };
  }
}
function useBindings() {
  const [state, setState] = useState(load);
  useEffect(() => {
    const update = () => setState(load());
    window.addEventListener(changed, update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener(changed, update); window.removeEventListener('storage', update); };
  }, []);
  return state;
}
export function KeyboardSettings() {
  const { bindings, error } = useBindings();
  const [capture, setCapture] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  function save(next: Bindings) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      window.dispatchEvent(new Event(changed));
      setCapture(null); setMessage('Keyboard shortcuts saved.');
    } catch (reason) { setMessage(`Could not save shortcuts: ${String(reason)}`); }
  }
  useEffect(() => {
    if (!capture) return;
    function keydown(event: KeyboardEvent) {
      if (event.isComposing || event.repeat) return;
      if (event.key === 'Tab' || event.key === 'Escape') {
        if (event.key === 'Escape') event.preventDefault();
        setCapture(null); setMessage('Shortcut capture cancelled.'); return;
      }
      event.preventDefault(); event.stopImmediatePropagation();
      const key = combination(event);
      if (!key) return;
      if (reserved(event)) { setMessage('That key is reserved for controls, the browser or operating system. Choose another combination.'); return; }
      if (!/^(Ctrl\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F(?:[1-9]|1[0-2])|Arrow(?:Up|Down|Left|Right)|Enter|Home|End|PageUp|PageDown|Delete|Backspace| )$/.test(key)) {
        setMessage('This key is not supported. Choose a letter, number, function or navigation key.'); return;
      }
      const conflict = actions.find((action) => action.id !== capture && bindings[action.id] === key);
      if (conflict) { setMessage(`Already assigned to ${conflict.label}. Clear it first or choose another shortcut.`); return; }
      save({ ...bindings, [capture!]: key });
    }
    document.addEventListener('keydown', keydown, true);
    return () => document.removeEventListener('keydown', keydown, true);
  }, [capture, bindings]);
  return <section className="settings-section keyboard-settings">
    <h2>Keyboard shortcuts</h2>
    <p className="muted">Click anywhere in a song pane to activate it. Up/Down selects adjacent items. In Live, arrows and slide clicks immediately change output.</p>
    <p className="warning">LIVE actions change output immediately. Shortcuts are inactive while typing or while a dialog or drawer is open.</p>
    <p className="muted">Choose Assign, then press keys. Escape cancels. Keyboard-like remotes use these bindings; device detection is not available.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <p role="status" aria-live="polite">{message || 'Assignments are saved on this computer.'}</p>
    <button className="button button-outline compact" onClick={() => save(defaults())}>Restore defaults</button>
    {actions.map((action) => <div className="shortcut-row" key={action.id}>
      <span><strong>{action.label}</strong>{action.live && <span className="shortcut-live">LIVE</span>}</span>
      <div><kbd>{bindings[action.id]?.replaceAll('+', ' + ') || 'Not assigned'}</kbd>
        <button className="button button-outline compact" aria-label={`Assign shortcut for ${action.label}`}
          onClick={() => { setCapture(action.id); setMessage(`Press keys for ${action.label}. Escape cancels.`); }}>{capture === action.id ? 'Press keys...' : 'Assign'}</button>
        <button className="button button-outline compact" aria-label={`Clear shortcut for ${action.label}`}
          disabled={!bindings[action.id]} onClick={() => save({ ...bindings, [action.id]: '' })}>Clear</button></div>
    </div>)}
  </section>;
}
export function Shortcuts({ invoke }: { invoke: (action: ShortcutAction) => Promise<void> }) {
  const { bindings, error } = useBindings();
  const [message, setMessage] = useState('');
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.metaKey || event.getModifierState('AltGraph') ||
        document.querySelector('.drawer, .song-modal-backdrop, dialog[open]') ||
        (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'))) return;
      const key = combination(event);
      const action = actions.find((item) => key && bindings[item.id] === key);
      if (!action) return;
      event.preventDefault();
      void invoke(action.id).then(() => setMessage(`${action.label} requested.`))
        .catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : String(reason)));
    }
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [bindings, invoke]);
  return <div className="shortcut-status" role="status" aria-live="polite">{error || message}</div>;
}
