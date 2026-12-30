import { useEffect, useRef, useState } from 'react';
import { obsArtwork, obsDefaults, obsSlots } from '../shared/obs';
import type { ObsConfig, ObsSettings, ObsSlot } from '../shared/obs';
import './obs.css';

export function ObsSettings({ remoteUrl, show }: { remoteUrl: string | null; show: boolean }) {
  const [settings, setSettings] = useState<ObsSettings | null>(null);
  const [drafts, setDrafts] = useState<Record<ObsSlot, ObsConfig> | null>(null);
  const [slot, setSlot] = useState<ObsSlot>('A1');
  const [image, setImage] = useState('');
  const [sample, setSample] = useState<'bible' | 'song'>('bible');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    window.presenter.getObsSettings().then((value) => {
      if (active) { setSettings(value); setDrafts(structuredClone(value.outputs)); }
    }).catch((failure: unknown) => { if (active) setError(`Could not load OBS settings: ${String(failure)}`); });
    return () => { active = false; };
  }, []);
  const section = useRef<HTMLElement>(null);
  const loaded = settings !== null;
  useEffect(() => { if (loaded && show) section.current?.scrollIntoView(); }, [loaded, show]);
  const draft = drafts?.[slot];
  useEffect(() => {
    let active = true;
    if (!draft || draft.graphic === 'none') { setImage(''); return () => { active = false; }; }
    setImage('');
    window.presenter.getObsArtwork(draft.graphic).then((value) => { if (active) setImage(value); })
      .catch((failure: unknown) => { if (active) setError(`Could not load OBS artwork: ${String(failure)}`); });
    return () => { active = false; };
  }, [draft?.graphic]);
  function change(patch: Partial<ObsConfig>) {
    setDrafts((value) => value ? { ...value, [slot]: { ...value[slot], ...patch } } : value);
    setMessage('');
  }
  async function apply(refresh: boolean) {
    if (!settings || !draft || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const next = await window.presenter.saveObsSettings(slot, refresh ? settings.outputs[slot] : draft, settings.revision);
      setSettings(next);
      if (!refresh) setDrafts((value) => value ? { ...value, [slot]: structuredClone(next.outputs[slot]) } : value);
      setMessage(refresh ? 'The applied output was refreshed; the draft was not applied.' : 'OBS output settings applied.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  }
  async function importImage() {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await window.presenter.importObsArtwork();
      if (result) { change({ graphic: result.id, graphicName: result.name }); setImage(result.dataUrl); setMessage('PNG copied into Presenter. Apply the draft to use it.'); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  }
  if (!settings || !draft || !drafts) return <div><h3>OBS outputs</h3>{error ? <p className="error" role="alert">{error}</p> : <p>Loading OBS settings...</p>}</div>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings.outputs[slot]);
  const defaultDraft = JSON.stringify(draft) === JSON.stringify(obsDefaults[slot]);
  const url = remoteUrl ? `${new URL(remoteUrl).origin}/${slot.toLowerCase()}` : null;
  const primary = sample === 'song' ? 'A fictional song line\nAnother fictional song line' :
    draft.bibleLanguage === 'secondary' ? '' : 'A fictional primary verse.';
  const secondary = sample === 'bible' && draft.bibleLanguage !== 'primary' ? 'A fictional secondary verse.' : '';
  return <section ref={section} className="obs-settings" aria-label="OBS output configuration">
    <h3>OBS outputs</h3>
    <p className="muted">View-only browser sources on the same local HTTP service. Songs show the complete slide as written. Blank, Stop and media hide lower thirds.</p>
    <div className="obs-layout">
      <div>
        <label className="select-label">Output<select value={slot} disabled={busy} onChange={(event) => {
          const value = obsSlots.find((item) => item === event.target.value);
          if (value) { setSlot(value); setError(''); setMessage(''); }
        }}>{obsSlots.map((item) => <option key={item} value={item}>{item}{JSON.stringify(drafts[item]) !== JSON.stringify(settings.outputs[item]) ? ' · draft' : ''}</option>)}</select></label>
        <p>{url ? <code>{url}</code> : 'Start Remote to see the OBS address.'}</p>
        <p className="muted">The unnumbered URL for each letter is an alias for its 1 output. OBS does not need device approval; anyone on this network can view the output.</p>
        <div className="settings-fields"><button type="button" className="button button-outline compact" onClick={() => setSample('bible')}>Bible sample</button>
          <button type="button" className="button button-outline compact" onClick={() => setSample('song')}>Song sample</button></div>
        <div className="obs-preview" aria-label="OBS draft preview">
          {image && <img src={image} alt="" style={{ opacity: draft.opacity / 100 }} />}
          <div className="obs-preview-text" style={{ left: `${draft.x}%`, top: `${draft.y}%`, width: `${draft.width}%`,
            height: `${100 - draft.y}%`, fontSize: `${draft.size}cqw`, textAlign: draft.align, color: draft.color,
            fontFamily: draft.font === 'noto' ? 'Noto Sans Tamil' : draft.font === 'inter' ? 'Inter' : 'Baloo Thambi 2' }}>
            {sample === 'bible' && draft.reference && <strong>Sample 1:1</strong>}
            <div className={`obs-preview-lines${draft.layout === 'side-by-side' && secondary ? ' side-by-side' : ''}${!primary && secondary ? ' secondary-only' : ''}`}>
              {primary && <div><span>{primary}</span></div>}{secondary && <div><span>{secondary}</span></div>}
            </div>
          </div>
        </div>
        <p className="muted">Draft preview uses sample content. Verify fonts, fitting and transparency in OBS.</p>
      </div>
      <div>
        <label className="select-label">Background PNG<select value={draft.graphic} onChange={(event) => {
          const value = event.target.value;
          if (value === 'none' || (obsArtwork as readonly string[]).includes(value)) change({ graphic: value, graphicName: value === 'none' ? 'No artwork' : `${value}.png` });
        }}>
          <option value="none">No artwork</option>{obsArtwork.map((name) => <option key={name} value={name}>{name}.png</option>)}
          {draft.graphic.startsWith('custom-') && <option value={draft.graphic}>{draft.graphicName}</option>}
        </select></label>
        <button type="button" className="button button-outline compact" disabled={busy} onClick={() => void importImage()}>Choose your PNG</button>
        <label className="select-label">Bible verse languages<select value={draft.bibleLanguage} onChange={(event) => {
          const value = event.target.value; if (value === 'primary' || value === 'secondary' || value === 'both') change({ bibleLanguage: value });
        }}><option value="both">Primary and secondary</option><option value="primary">Primary only</option><option value="secondary">Secondary only</option></select></label>
        <label className="select-label">Text alignment<select value={draft.align} onChange={(event) => {
          const value = event.target.value; if (value === 'left' || value === 'right' || value === 'center') change({ align: value });
        }}><option value="center">Centre</option><option value="left">Left</option><option value="right">Right</option></select></label>
        <label className="select-label">Bible layout<select value={draft.layout} onChange={(event) => {
          const value = event.target.value; if (value === 'stacked' || value === 'side-by-side') change({ layout: value });
        }}><option value="stacked">Stacked</option><option value="side-by-side">Side by side</option></select></label>
        <label className="select-label">Font<select value={draft.font} onChange={(event) => {
          const value = event.target.value; if (value === 'baloo' || value === 'noto' || value === 'inter') change({ font: value });
        }}><option value="baloo">Baloo Thambi 2</option><option value="noto">Noto Sans Tamil</option><option value="inter">Inter</option></select></label>
        <label className="select-label">Text colour<input type="color" value={draft.color} onChange={(event) => change({ color: event.target.value })} /></label>
        <label className="confirmation"><input type="checkbox" checked={draft.reference} onChange={(event) => change({ reference: event.target.checked })} />Show Bible reference</label>
        {([['x', 'Text left', 0, 90, 1], ['y', 'Text top', 0, 95, 1], ['width', 'Text width', 10, 100, 1],
          ['size', 'Text size', 1, 6, 0.1], ['opacity', 'Artwork opacity', 0, 100, 1]] as const).map(([key, label, min, max, step]) =>
          <label className="select-label" key={key}>{label} · {draft[key]}{key === 'size' ? ' preview units' : '%'}
            <input type="range" min={min} max={max} step={step} value={draft[key]} onChange={(event) => change({ [key]: Number(event.target.value) })} /></label>)}
        <div className="settings-fields">
          <button type="button" className="button button-primary compact" disabled={busy || !dirty} onClick={() => void apply(false)}>Apply draft</button>
          <button type="button" className="button button-outline compact" disabled={busy || !dirty} onClick={() => {
            setDrafts({ ...drafts, [slot]: structuredClone(settings.outputs[slot]) }); setMessage('Draft discarded.');
          }}>Discard draft</button>
          <button type="button" className="button button-outline compact" disabled={busy || defaultDraft} onClick={() => {
            setDrafts({ ...drafts, [slot]: structuredClone(obsDefaults[slot]) }); setMessage('Defaults restored to this draft only. Apply to use them.');
          }}>Restore defaults</button>
          <button type="button" className="button button-outline compact" disabled={busy} onClick={() => void apply(true)}>Refresh output</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}
      </div>
    </div>
  </section>;
}
