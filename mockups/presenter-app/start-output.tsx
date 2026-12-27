import React, { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { DisplayInfo } from '../../shared/display';
import { mockRestartDescription } from './presenter';

export function StartOutput() {
  const [open, setOpen] = useState(false);
  const [displays, setDisplays] = useState<DisplayInfo[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const request = useRef(0);

  async function refresh() {
    const current = ++request.current;
    setLoading(true);
    setError('');
    try {
      const next = await window.presenter.getDisplays();
      if (request.current !== current) return;
      setDisplays(next);
      setSelected((value) => next.some((display) => display.id === value) ? value : null);
    } catch (failure) {
      if (request.current === current) setError(`Could not detect displays: ${failure instanceof Error ? failure.message : String(failure)}`);
    } finally {
      if (request.current === current) setLoading(false);
    }
  }

  useEffect(() => {
    function screenChanged(event: Event) {
      if (event instanceof CustomEvent && typeof event.detail === 'number') setSelected(event.detail);
    }
    function drawerChanged(event: Event) {
      if (!(event.target instanceof HTMLInputElement) || event.target.name !== 'output-screen' || !event.target.checked) return;
      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('.output-drawer input[name="output-screen"]'));
      const index = inputs.indexOf(event.target);
      void window.presenter.getDisplays().then((items) => {
        if (index >= 0 && items[index]) setSelected(items[index].id);
      }).catch((failure: unknown) => setError(`Could not detect displays: ${String(failure)}`));
    }
    function intercept(event: MouseEvent) {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLButtonElement>('.header button');
      if (!button || button.disabled || button.textContent?.trim() !== 'Start output') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      opener.current = button;
      setOpen(true);
      void refresh();
    }
    document.addEventListener('click', intercept, true);
    document.addEventListener('change', drawerChanged);
    window.addEventListener('mock-screen-choice', screenChanged);
    return () => {
      document.removeEventListener('click', intercept, true);
      document.removeEventListener('change', drawerChanged);
      window.removeEventListener('mock-screen-choice', screenChanged);
    };
  }, []);

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [open]);

  function close() {
    request.current++;
    dialog.current?.close();
    setOpen(false);
    opener.current?.focus();
  }

  async function start() {
    if (selected === null || busy) return;
    setBusy(true);
    setError('');
    try {
      const current = await window.presenter.getDisplays();
      const index = current.findIndex((display) => display.id === selected);
      if (index < 0) {
        setDisplays(current);
        setSelected(null);
        throw new Error('The selected display is no longer available. Choose another screen.');
      }
      const settings = document.querySelector<HTMLButtonElement>('.header button[aria-label="Output settings"]');
      if (!settings) throw new Error('The mock could not open display settings.');
      if (settings.getAttribute('aria-expanded') !== 'true') flushSync(() => settings.click());
      const radio = document.querySelectorAll<HTMLInputElement>('.output-drawer input[name="output-screen"]')[index];
      if (!radio || radio.disabled) throw new Error('The chosen display is unavailable in the mock.');
      flushSync(() => radio.click());
      const closeSettings = document.querySelector<HTMLButtonElement>('.output-drawer button[aria-label="Close output settings"]');
      if (!closeSettings) throw new Error('The mock could not close display settings.');
      flushSync(() => closeSettings.click());
      await window.presenter.startProjection(selected);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  const chosen = displays.find((display) => display.id === selected);
  return open ? createPortal(<dialog ref={dialog} className="mock-start-dialog" aria-labelledby="mock-start-title"
    onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
    <div className="mock-start-head">
      <div><p className="eyebrow">PRESENTATION OUTPUT</p><h2 id="mock-start-title">Start output</h2></div>
      <button className="icon-button" aria-label="Close start output" disabled={busy} onClick={close}>×</button>
    </div>
    <p className="muted">Choose the screen where your congregation should see the presentation.</p>
    <div className="mock-start-list-head"><strong>Connected screens</strong>
      <button className="button button-outline compact" onClick={() => void refresh()} disabled={loading || busy}>Refresh</button></div>
    {loading && <p className="muted" role="status">Checking screens…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {!loading && !error && displays.length === 0 && <p className="warning">No screens detected. Connect a display and refresh.</p>}
    <fieldset className="mock-start-displays" disabled={busy || loading}><legend className="mock-screen-reader">Output screen</legend>
      {displays.map((display) => <label className="mock-start-display" key={display.id}>
        <input type="radio" name="mock-output-screen" checked={selected === display.id} onChange={() => setSelected(display.id)} />
        <span><strong>{display.label}</strong><small>{display.width} × {display.height} logical pixels{display.isPrimary ? ' · Primary screen' : ' · External screen'}</small></span>
      </label>)}
    </fieldset>
    {chosen?.isPrimary && <p className="warning">This is the primary screen. Output may cover your controls.</p>}
    <div className="mock-start-info"><strong>When output starts</strong><p>{mockRestartDescription()}</p>
      <p>Selections made while stopped do not replace the last Live output.</p></div>
    <div className="mock-start-actions"><button className="button button-outline" disabled={busy} onClick={close}>Cancel</button>
      <button className="button button-primary" disabled={selected === null || loading || busy} onClick={() => void start()}>{busy ? 'Starting…' : 'Start output'}</button></div>
  </dialog>, document.querySelector('.app')!) : null;
}
