import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isProjectionFont } from '../shared/display';
import { obsArtwork, obsDefaults, obsReferenceSize, obsSlots } from '../shared/obs';
import type { ObsConfig, ObsRenderStatus, ObsSettings, ObsSlot } from '../shared/obs';
import './obs.css';

export function ObsSettings({ remoteUrl }: { remoteUrl: string | null }) {
  const [settings, setSettings] = useState<ObsSettings | null>(null);
  const [drafts, setDrafts] = useState<Record<ObsSlot, ObsConfig> | null>(null);
  const [slot, setSlot] = useState<ObsSlot>('A1');
  const [image, setImage] = useState('');
  const [sample, setSample] = useState<'bible' | 'song'>('bible');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [previewWarning, setPreviewWarning] = useState(false);
  const [renderStatus, setRenderStatus] = useState<ObsRenderStatus>('none');
  const [statusError, setStatusError] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    window.presenter.getObsSettings().then((value) => {
      if (active) { setSettings(value); setDrafts(structuredClone(value.outputs)); }
    }).catch((failure: unknown) => { if (active) setError(`Could not load OBS settings: ${String(failure)}`); });
    return () => { active = false; };
  }, []);
  const draft = drafts?.[slot];
  useEffect(() => {
    let active = true;
    const refresh = () => {
      window.presenter.getObsRenderStatus(slot).then((value) => {
        if (active) { setRenderStatus(value); setStatusError(''); }
      }).catch((failure: unknown) => { if (active) setStatusError(`OBS source status unavailable: ${String(failure)}`); });
    };
    refresh();
    const timer = window.setInterval(refresh, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [slot]);
  useLayoutEffect(() => {
    const preview = previewRef.current;
    if (!preview || !draft) return;
    let active = true;
    const fit = () => {
      if (!active || !preview.clientWidth) return;
      const minimum = 100 / preview.clientWidth;
      const fitText = (element: HTMLElement, region: HTMLElement, maximum: number) => {
        let low = Math.min(maximum, minimum), high = maximum, best = 0;
        for (let step = 0; step < 12; step++) {
          const size = (low + high) / 2;
          element.style.fontSize = `${size}cqw`;
          if (element.scrollHeight <= region.clientHeight && element.scrollWidth <= region.clientWidth) { best = size; low = size; }
          else high = size;
        }
        element.style.fontSize = `${best || minimum}cqw`;
        return best;
      };
      const heading = preview.querySelector<HTMLElement>('.obs-preview-text strong');
      const headingSize = heading?.parentElement ? fitText(heading, heading.parentElement, draft.referenceSize ?? obsReferenceSize) : obsReferenceSize;
      const sizes = [...preview.querySelectorAll<HTMLElement>('.obs-preview-lines span')].map((element) =>
        element.parentElement ? fitText(element, element.parentElement, draft.size) : 0);
      setPreviewWarning(!headingSize || sizes.some((size) => !size || size < 1.2) || headingSize < 0.6);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(preview);
    fit();
    void document.fonts.ready.then(fit);
    return () => { active = false; observer.disconnect(); };
  }, [draft, sample]);
  useEffect(() => {
    let active = true;
    if (!draft || draft.graphic === 'none') { setImage(''); return () => { active = false; }; }
    setImage('');
    window.presenter.getObsArtwork(draft.graphic).then((value) => { if (active) setImage(value); })
      .catch((failure: unknown) => { if (active) setError(`Could not load OBS artwork: ${String(failure)}`); });
    return () => { active = false; };
  }, [draft?.graphic]);
  function change(patch: Partial<ObsConfig>) {
    setDrafts((value) => {
      if (!value) return value;
      const next = { ...value[slot], ...patch };
      if (patch.y !== undefined) next.height = Math.min(next.height, 100 - next.y);
      return { ...value, [slot]: next };
    });
    setMessage('');
  }
  function preset(layout: 'bar' | 'columns' | 'panel') {
    change({ graphic: 'none', graphicName: 'No artwork', font: 'baloo-classic', secondaryFont: 'inter', logo: true,
      surface: layout === 'panel' ? 'right-panel' : 'lower-bar',
      layout: layout === 'columns' ? 'side-by-side' : 'stacked',
      x: layout === 'panel' ? 55 : 6, y: layout === 'panel' ? 0 : 77,
      width: layout === 'panel' ? 39 : 88, height: layout === 'panel' ? 100 : 19,
      align: layout === 'panel' ? 'left' : 'center', size: layout === 'panel' ? 3.5 : 2.6, color: '#ffffff', opacity: 100 });
    setMessage('Preset loaded into the draft. Apply it when ready.');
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
  return <section className="obs-settings" aria-label="OBS output configuration">
    <h3>OBS outputs</h3>
    <p className="muted">View-only browser sources on the same local HTTP service. Songs show the complete slide as written. Bethel Announcements appear only on Lower third C, as the full projector page; the other lower thirds stay clear. Blank, Stop and media hide lower thirds, unless service shortcuts are turned on for Lower third C.</p>
    <div className="obs-layout">
      <div>
        <label className="select-label">Output<select value={slot} disabled={busy} onChange={(event) => {
          const value = obsSlots.find((item) => item === event.target.value);
          if (value) { setSlot(value); setError(''); setMessage(''); }
        }}>{obsSlots.map((item) => <option key={item} value={item}>{item}{JSON.stringify(drafts[item]) !== JSON.stringify(settings.outputs[item]) ? ' · draft' : ''}</option>)}</select></label>
        <p>{url ? <code>{url}</code> : 'Start Remote to see the OBS address.'}</p>
        {slot === 'C1' && <><label className="confirmation"><input type="checkbox" checked={draft.serviceMedia === true}
          onChange={(event) => change({ serviceMedia: event.target.checked || undefined })} />Also show service shortcuts (images and videos)</label>
          <p className="muted">Full frame and muted, so it covers the camera while it plays. Video in OBS can run slightly behind the projector. Apply the draft to use it.</p></>}
        <p role="status" className={renderStatus === 'small' || renderStatus === 'overflow' || renderStatus === 'error' ? 'warning' : 'muted'}>
          {({ none: 'No recent browser-source report.', inactive: 'Browser source reports no active text.',
            ok: 'Browser source reports text fits.', small: 'Browser source warning: text is very small.',
            overflow: 'Browser source warning: text cannot fit and is hidden.',
            error: 'Browser source reports an output error.' } satisfies Record<ObsRenderStatus, string>)[renderStatus]}
        </p>
        {statusError && <p className="error" role="alert">{statusError}</p>}
        <p className="muted">Reports are unauthenticated and do not confirm OBS is broadcasting; check the actual output.</p>
        <p className="muted">The unnumbered URL for each letter is an alias for its 1 output. OBS does not need device approval; anyone on this network can view the output.</p>
        <div className="settings-fields"><button type="button" className="button button-outline compact" onClick={() => setSample('bible')}>Bible sample</button>
          <button type="button" className="button button-outline compact" onClick={() => setSample('song')}>Song sample</button></div>
        <div className="obs-preview" aria-label="OBS draft preview" ref={previewRef}>
          {image && <img src={image} alt="" style={{ opacity: draft.opacity / 100 }} />}
          <div className={`obs-preview-text surface-${draft.surface}`} style={{ left: `${draft.x}%`, top: `${draft.y}%`, width: `${draft.width}%`,
            height: `${draft.height}%`, fontSize: `${draft.size}cqw`, textAlign: draft.align, color: draft.color,
            fontFamily: draft.font === 'baloo-classic' ? 'Baloo Thambi Classic' : draft.font === 'noto' ? 'Noto Sans Tamil' : draft.font === 'inter' ? 'Inter' : 'Baloo',
            '--surface-opacity': draft.opacity / 100 } as React.CSSProperties}>
            {sample === 'bible' && draft.reference && <strong>Sample 1:1</strong>}
            {sample === 'song' && draft.songLabel && <strong>Verse 1</strong>}
            <div className={`obs-preview-lines${draft.layout === 'side-by-side' && secondary ? ' side-by-side' : ''}${!primary && secondary ? ' secondary-only' : ''}`}>
              {primary && <div><span>{primary}</span></div>}{secondary && <div><span style={{ fontFamily: draft.secondaryFont === 'same' ? 'inherit' :
                draft.secondaryFont === 'baloo-classic' ? 'Baloo Thambi Classic' : draft.secondaryFont === 'noto' ? 'Noto Sans Tamil' :
                  draft.secondaryFont === 'inter' ? 'Inter' : 'Baloo' }}>{secondary}</span></div>}
            </div>
            {draft.logo && <img className="obs-preview-logo" src="./assets/logo.png" alt="" />}
          </div>
        </div>
        <p className="muted">Draft preview uses sample content. Verify fonts, fitting and transparency in OBS.
          {previewWarning && ' Sample text is very small or does not fit.'}</p>
      </div>
      <div>
        <p>Layout presets · draft only</p>
        <div className="settings-fields">
          <button type="button" className="button button-outline compact" onClick={() => preset('bar')}>Centred lower bar</button>
          <button type="button" className="button button-outline compact" onClick={() => preset('columns')}>Bilingual lower bar</button>
          <button type="button" className="button button-outline compact" onClick={() => preset('panel')}>Right-side panel</button>
        </div>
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
          const value = event.target.value; if (isProjectionFont(value)) change({ font: value });
        }}><option value="baloo">Baloo Thambi 2</option><option value="baloo-classic">Baloo Thambi (classic)</option><option value="noto">Noto Sans Tamil</option><option value="inter">Inter</option></select></label>
        <label className="select-label">Secondary Bible font<select value={draft.secondaryFont} onChange={(event) => {
          const value = event.target.value; if (value === 'same' || isProjectionFont(value)) change({ secondaryFont: value });
        }}><option value="same">Same as font</option><option value="baloo">Baloo Thambi 2</option><option value="baloo-classic">Baloo Thambi (classic)</option><option value="noto">Noto Sans Tamil</option><option value="inter">Inter</option></select></label>
        <label className="select-label">Built-in shape<select value={draft.surface} onChange={(event) => {
          const value = event.target.value; if (value === 'none' || value === 'lower-bar' || value === 'right-panel') change({ surface: value });
        }}><option value="none">None</option><option value="lower-bar">Lower bar</option><option value="right-panel">Right panel</option></select></label>
        <label className="select-label">Text colour<input type="color" value={draft.color} onChange={(event) => change({ color: event.target.value })} /></label>
        <label className="confirmation"><input type="checkbox" checked={draft.reference} onChange={(event) => change({ reference: event.target.checked })} />Show Bible reference</label>
        <label className="confirmation"><input type="checkbox" checked={draft.songLabel} onChange={(event) => change({ songLabel: event.target.checked })} />Show song section label</label>
        <label className="confirmation"><input type="checkbox" checked={draft.logo} onChange={(event) => change({ logo: event.target.checked })} />Show Presenter logo</label>
        {([['x', 'Text left', 0, 90, 1], ['y', 'Text top', 0, 95, 1], ['width', 'Text width', 10, 100, 1],
          ['height', 'Text height', 5, 100 - draft.y, 1], ['size', 'Text size', 1, 6, 0.1], ['opacity', 'Artwork / shape opacity', 0, 100, 1]] as const).map(([key, label, min, max, step]) =>
          <label className="select-label" key={key}>{label} · {draft[key]}{key === 'size' ? ' preview units' : '%'}
            <input type="range" min={min} max={max} step={step} value={draft[key]} onChange={(event) => change({ [key]: Number(event.target.value) })} /></label>)}
        <label className="select-label">Bible reference / song label size · {draft.referenceSize ?? obsReferenceSize} preview units
          <input type="range" min={1} max={6} step={0.1} value={draft.referenceSize ?? obsReferenceSize} onChange={(event) => {
            const value = Number(event.target.value); change({ referenceSize: value === obsReferenceSize ? undefined : value });
          }} /></label>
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
