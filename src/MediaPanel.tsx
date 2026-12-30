import { useEffect, useRef, useState } from 'react';
import { serviceLabels, serviceSlots } from '../shared/display';
import type { LogoSettings, MediaLibrary, MediaSyncStage, ProjectionState, ServiceSlot } from '../shared/display';

type MediaAction = (action: () => Promise<MediaLibrary | null>) => Promise<void>;
type AssignmentReview = { slot: ServiceSlot; previousId: string; previousName: string; nextId: string | null; nextName: string | null };

export function MediaPanel({ library, busy, active, perform, performMedia }: {
  library: MediaLibrary | null;
  busy: boolean;
  active: boolean;
  perform: (action: () => Promise<ProjectionState>) => Promise<boolean>;
  performMedia: MediaAction;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [slot, setSlot] = useState<ServiceSlot>('intro');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [assignmentReview, setAssignmentReview] = useState<AssignmentReview | null>(null);
  const [syncStage, setSyncStage] = useState<MediaSyncStage | null>(null);
  const [syncMedia, setSyncMedia] = useState<string[]>([]);
  const [syncSlots, setSyncSlots] = useState<ServiceSlot[]>([]);
  const [syncBusy, setSyncBusy] = useState(false);
  const syncBusyRef = useRef(false);
  const [syncError, setSyncError] = useState('');
  const [syncNotice, setSyncNotice] = useState('');
  async function checkWebsite() {
    if (syncBusyRef.current) return;
    syncBusyRef.current = true; setSyncBusy(true); setSyncStage(null); setSyncError(''); setSyncNotice('');
    try {
      setSyncStage(await window.presenter.stageWebsiteMediaSync());
      setSyncMedia([]); setSyncSlots([]);
    } catch (error) { setSyncError(error instanceof Error ? error.message : String(error)); }
    finally { syncBusyRef.current = false; setSyncBusy(false); }
  }
  if (!library) return <p className="muted">Loading media library...</p>;
  const selected = library.items.find((item) => item.id === selectedId);
  const localCount = library.items.filter((item) => !item.bundled).length;
  const visible = library.items.filter((item) =>
    item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) &&
    (filter === 'all' || filter === item.type || (filter === 'assigned' &&
      (Object.values(library.assignments).includes(item.id) || library.backgroundId === item.id))));
  const usedBy = selected ? serviceSlots.filter((key) => library.assignments[key] === selected.id) : [];
  function requestAssignment(nextSlot: ServiceSlot, nextId: string | null) {
    if (!library) return;
    const previousId = library.assignments[nextSlot];
    if (previousId === nextId) return;
    if (previousId === null) {
      void performMedia(() => window.presenter.assignMedia(nextSlot, nextId, null));
      return;
    }
    const previous = library.items.find((item) => item.id === previousId);
    const next = nextId === null ? null : library.items.find((item) => item.id === nextId);
    if (!previous || (nextId !== null && !next)) {
      void performMedia(async () => { throw new Error('The shortcut or media is unavailable. Reopen Media and try again.'); });
      return;
    }
    setAssignmentReview({ slot: nextSlot, previousId, previousName: previous.name, nextId, nextName: next?.name ?? null });
  }
  function reviewAssignment() {
    if (!assignmentReview || !library) return null;
    return <div className="warning" role="status">
      <p>{assignmentReview.nextId === null
        ? `Clear ${serviceLabels[assignmentReview.slot]}? Current: ${assignmentReview.previousName}.`
        : `Replace ${serviceLabels[assignmentReview.slot]}: ${assignmentReview.previousName} → ${assignmentReview.nextName}?`}</p>
      <p>The media file will not be deleted and Live output will not change.</p>
      {library.assignments[assignmentReview.slot] !== assignmentReview.previousId &&
        <p>This shortcut changed. Cancel and review the current assignment.</p>}
      <button type="button" className="button button-outline compact"
        disabled={busy || library.assignments[assignmentReview.slot] !== assignmentReview.previousId}
        onClick={() => {
          const review = assignmentReview;
          setAssignmentReview(null);
          void performMedia(() => window.presenter.assignMedia(review.slot, review.nextId, review.previousId));
        }}>{assignmentReview.nextId === null ? 'Confirm clear' : 'Confirm replacement'}</button>{' '}
      <button type="button" className="button button-outline compact" disabled={busy}
        onClick={() => setAssignmentReview(null)}>Cancel</button>
    </div>;
  }

  return <section className="media-page" aria-labelledby="media-title">
    <div className="media-page-heading">
      <div><p className="eyebrow">YOUR SERVICE VISUALS</p><h1 id="media-title">Media</h1></div>
      <button type="button" className="button button-primary" disabled={busy || localCount >= 50}
        onClick={() => void performMedia(() => window.presenter.importMedia())}>Add media</button>
    </div>
    <p className="muted">16:9 (1920 × 1080) is recommended. Media fits without stretching; backgrounds fill the screen and may be cropped. PNG, JPEG or MP4, up to 500 MB each.</p>
    {localCount >= 50 && <p className="warning" role="status">Gallery full: delete a local file before adding another.</p>}
    <div className="media-layout">
      <section className="panel media-gallery" aria-labelledby="gallery-title">
        <div className="panel-header"><h2 id="gallery-title">Media gallery</h2><span className="muted">{localCount} / 50 local files</span></div>
        <p className="muted">Bundled defaults do not count toward the limit. Select a tile to show, assign or delete it.</p>
        <div className="media-filters">
          <input type="search" aria-label="Find media" placeholder="Find media" value={search} onChange={(event) => setSearch(event.target.value)} />
          <select aria-label="Filter media" value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">All media</option><option value="image">Images</option><option value="video">Videos</option><option value="assigned">Assigned</option>
          </select>
        </div>
        <div className="media-grid">
          {visible.map((item) => <button type="button" className="media-tile" key={item.id} aria-pressed={selectedId === item.id}
            onClick={() => { setSelectedId(item.id); setConfirmDelete(null); setPreviewError(false); setAssignmentReview(null); }}>
            <span className="media-thumb">{item.type === 'image'
              ? <img src={`presenter-media://asset/${item.id}`} alt="" loading="lazy" />
              : item.id === 'default-intro' || item.id === 'default-outro-loop' || item.id === 'default-outro-ending'
                ? <img src={item.id === 'default-intro' ? './assets/intro-poster.png' : './assets/outro-poster.png'} alt="" loading="lazy" />
                : <span aria-hidden="true">▶</span>}</span>
            <strong>{item.name}</strong><small>{item.bundled ? 'Default' : 'Local'} · {item.type}</small>
          </button>)}
          {!visible.length && <p className="muted">No matching media.</p>}
        </div>
      </section>
      <aside className="media-sidebar">
        <section className="panel">
          <h2>Selected media</h2>
          {!selected ? <p className="muted">Select an item from the gallery.</p> : <>
            <p><strong>{selected.name}</strong></p>
            {confirmDelete !== selected.id && <div className="selected-media-preview">
              {selected.type === 'video' ? <video key={selected.id} src={`presenter-media://asset/${selected.id}`} autoPlay muted loop playsInline
                onError={() => setPreviewError(true)} /> : <img src={`presenter-media://asset/${selected.id}`} alt=""
                onError={() => setPreviewError(true)} />}
            </div>}
            {previewError && <p className="error" role="alert">This media could not be previewed. Check the file and codec.</p>}
            {selected.type === 'video' && <p className="muted">Preview is muted and loops.</p>}
            <p className="muted">{selected.type === 'video' ? (selected.loop ? 'Loops when shown.' : 'Plays once and holds its final frame.') : 'Still image.'}
              {usedBy.length ? ` Assigned to: ${usedBy.map((key) => serviceLabels[key]).join(', ')}.` : ''}
              {library.backgroundId === selected.id ? ' Used for the next slide background.' : ''}</p>
            <div className="media-controls">
              <button type="button" className="button button-primary" disabled={!active || busy}
                onClick={() => void perform(() => window.presenter.showMedia(selected.id))}>Show media</button>
              <label className="select-label">Assign shortcut
                <select value={slot} disabled={busy} onChange={(event) => {
                  const value = serviceSlots.find((entry) => entry === event.target.value);
                  if (value) { setSlot(value); setAssignmentReview(null); }
                }}>{serviceSlots.map((key) => <option key={key} value={key}>{serviceLabels[key]}</option>)}</select>
              </label>
              <button type="button" className="button button-outline" disabled={busy || library.assignments[slot] === selected.id}
                onClick={() => requestAssignment(slot, selected.id)}>Assign to {serviceLabels[slot]}</button>
              {assignmentReview && assignmentReview.nextId !== null && reviewAssignment()}
              <button type="button" className="button button-outline" disabled={busy}
                onClick={() => void performMedia(() => window.presenter.setMediaBackground(selected.id))}>Use as slide background</button>
              {!selected.bundled && (confirmDelete === selected.id
                ? <div className="warning"><p>Delete this local file and clear its assignments? Current or restored output cannot be deleted.</p>
                  <button type="button" className="button button-outline" disabled={busy}
                    onClick={() => void performMedia(() => window.presenter.removeMedia(selected.id))}>Delete permanently</button>{' '}
                  <button type="button" className="button button-outline" onClick={() => setConfirmDelete(null)}>Cancel</button></div>
                : <button type="button" className="button button-outline" disabled={busy} onClick={() => setConfirmDelete(selected.id)}>Delete media</button>)}
            </div>
          </>}
        </section>
        <section className="panel">
          <h2>Service shortcuts</h2>
          <p className="muted">Assign a selected tile above. Changes do not interrupt live output.</p>
          {assignmentReview?.nextId === null && reviewAssignment()}
          <div className="assignments">{serviceSlots.map((key) => <div key={key}>
            <span><strong>{serviceLabels[key]}</strong><small>{library.items.find((item) => item.id === library.assignments[key])?.name ?? 'Not assigned'}</small></span>
            <button type="button" className="button button-outline compact" aria-label={`Clear ${serviceLabels[key]} assignment`}
              disabled={busy || !library.assignments[key]} onClick={() => requestAssignment(key, null)}>Clear</button>
          </div>)}</div>
        </section>
        <section className="panel">
          <h2>Slide background</h2>
          <label className="select-label">Background for next Bible slide
            <select value={library.backgroundId ?? ''} disabled={busy} onChange={(event) =>
              void performMedia(() => window.presenter.setMediaBackground(event.target.value || null))}>
              <option value="">Black</option><option value="solid-cream">Cream</option><option value="solid-wine">Deep wine</option>
              {library.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <p className="muted">Background videos loop silently. Changes apply when you next select a verse; check text contrast on the projector.</p>
          {library.backgroundId === 'solid-cream' && library.logo.style.includes('white') &&
            <p className="warning">A white logo may be difficult to see on cream.</p>}
        </section>
        <section className="panel"><h2>Website sync</h2>
          <p className="muted">Check manually, then choose media and review each website assignment. Existing files and Live output are never deleted or interrupted.</p>
          <button type="button" className="button button-outline compact" disabled={busy || syncBusy}
            onClick={() => void checkWebsite()}>Check website media</button>
          {syncError && <p className="error" role="alert">{syncError}</p>}
          {syncNotice && <p className="notice" role="status">{syncNotice}</p>}
          {syncStage && <div role="region" aria-label="Review website media">
            <p className="muted">{syncStage.freeSlots} gallery slots available. Bundled defaults do not count.</p>
            <h3>Choose media</h3>
            {syncStage.media.length === 0 && <p className="muted">No media is shared with this branch.</p>}
            {syncStage.media.map((item) => {
              const required = syncSlots.some((key) => syncStage.shortcuts[key].mediaId === item.id);
              return <label className="confirmation" key={item.id}><input type="checkbox" checked={syncMedia.includes(item.id)}
                disabled={busy || syncBusy || required} onChange={(event) => setSyncMedia((current) =>
                  event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} />
                <span>{item.name} · {item.available ? 'already downloaded' : `${(item.sizeBytes / 1024 / 1024).toFixed(1)} MB`}
                  {required ? ' · required by selected assignment' : ''}</span></label>;
            })}
            <h3>Review website assignments</h3>
            <p className="muted">Nothing changes unless selected. A website clear never deletes the file.</p>
            {serviceSlots.filter((key) => syncStage.shortcuts[key].state !== 'not_managed').map((key) => {
              const item = syncStage.shortcuts[key];
              return <label className="confirmation" key={key}><input type="checkbox" checked={syncSlots.includes(key)}
                disabled={busy || syncBusy} onChange={(event) => {
                  setSyncSlots((current) => event.target.checked ? [...current, key] : current.filter((slot) => slot !== key));
                  if (event.target.checked && item.mediaId) {
                    const id = item.mediaId;
                    setSyncMedia((current) => current.includes(id) ? current : [...current, id]);
                  }
                }} />
                <span>{serviceLabels[key]}: {item.current ?? 'Not assigned'} → {item.state === 'unassigned' ? 'Clear assignment' : item.website}</span></label>;
            })}
            {syncStage.media.filter((item) => syncMedia.includes(item.id) && !item.available).length > syncStage.freeSlots &&
              <p className="warning">Selection exceeds available gallery slots. Choose fewer files or remove local media.</p>}
            <div className="media-controls"><button type="button" className="button button-outline compact"
              disabled={busy || syncBusy} onClick={() => setSyncStage(null)}>Cancel review</button>
              <button type="button" className="button button-primary compact" disabled={busy || syncBusy ||
                (!syncMedia.length && !syncSlots.length) ||
                syncStage.media.filter((item) => syncMedia.includes(item.id) && !item.available).length > syncStage.freeSlots}
                onClick={() => void performMedia(async () => {
                  const result = await window.presenter.applyWebsiteMediaSync(syncStage.token, syncMedia, syncSlots);
                  setSyncStage(null);
                  setSyncNotice(result.failures.length
                    ? `Some media could not be applied: ${result.failures.map((item) => `${item.name}: ${item.error}`).join(' ')}${result.skippedSlots.length ? ` Assignments not applied: ${result.skippedSlots.map((slot) => serviceLabels[slot]).join(', ')}.` : ''} Check the website again to retry.`
                    : 'Selected website media and assignments applied. Live output is unchanged.');
                  return result.library;
                })}>Download and apply selected</button></div>
          </div>}
        </section>
      </aside>
    </div>
  </section>;
}

export function MediaSettings({ library, busy, performMedia, section }: {
  library: MediaLibrary | null; busy: boolean; performMedia: MediaAction;
  section?: 'display' | 'sync';
}) {
  const [keyConfigured, setKeyConfigured] = useState<boolean | null>(null);
  const [key, setKey] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyNotice, setKeyNotice] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    window.presenter.branchKeyConfigured().then((configured) => {
      if (active) setKeyConfigured(configured);
    }).catch((error: unknown) => {
      if (active) setKeyError(error instanceof Error ? error.message : 'The saved branch key could not be checked.');
    });
    return () => { active = false; };
  }, []);

  async function changeKey(remove: boolean) {
    if (keyBusy) return;
    if (remove && !window.confirm('Remove the saved branch key from this computer? Offline songs and media will remain.')) return;
    const submitted = key;
    setKey('');
    setKeyBusy(true);
    setKeyError(null);
    setKeyNotice(null);
    try {
      const configured = remove ? await window.presenter.removeBranchKey() : await window.presenter.saveBranchKey(submitted);
      setKeyConfigured(configured);
      setKeyNotice(remove ? 'Branch key removed from this computer.' : 'Branch key saved securely on this computer. It has not been verified with the website.');
    } catch (error) {
      setKeyError(error instanceof Error ? error.message : 'The branch key could not be changed.');
    } finally { setKeyBusy(false); }
  }

  if (!library) return <p className="muted">Loading media settings...</p>;
  function changeLogo(logo: LogoSettings) {
    void performMedia(() => window.presenter.setMediaOptions(logo, library!.audio));
  }
  return <section className="media-settings" aria-label={section === 'sync' ? 'Branch credential' : 'Media settings'}>
    <div className="settings-cards">
      {section !== 'sync' && <><section className="panel"><h2>Logo overlay</h2>
        <p className="muted">Intro and outro already contain a logo. Blank hides every layer.</p>
        <label className="select-label">Logo style
          <select value={library.logo.style} disabled={busy} onChange={(event) => {
            const style = event.target.value;
            if (style === 'none' || style === 'static-red' || style === 'static-white' || style === 'animated-red' || style === 'animated-white') {
              changeLogo({ ...library.logo, style });
            }
          }}><option value="none">None</option><option value="static-red">Static · red</option><option value="static-white">Static · white</option>
            <option value="animated-red">Animated · red · loop</option><option value="animated-white">Animated · white · loop</option></select>
        </label>
        <label className="select-label">Position
          <select value={library.logo.position} disabled={busy} onChange={(event) => {
            const position = event.target.value;
            if (position === 'top-right' || position === 'top-left' || position === 'bottom-right' || position === 'bottom-left') {
              changeLogo({ ...library.logo, position });
            }
          }}><option value="top-right">Top right</option><option value="top-left">Top left</option><option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option></select>
        </label>
        <label className="confirmation"><input type="checkbox" checked={library.logo.onMedia} disabled={busy}
          onChange={(event) => changeLogo({ ...library.logo, onMedia: event.target.checked })} /><span>Also overlay standalone images and videos</span></label>
      </section>
      <section className="panel"><h2>Service media audio</h2>
        <label className="confirmation"><input type="checkbox" checked={library.audio} disabled={busy}
          onChange={(event) => void performMedia(() => window.presenter.setMediaOptions(library.logo, event.target.checked))} /><span>Play audio from standalone videos</span></label>
        <p className="muted">Off by default. Background videos and previews are always muted. Check the Windows audio output before enabling.</p>
      </section>
      </>}
      {section !== 'display' && <section className="panel"><h2>Website branch key</h2>
        <p className="muted">One read-only key is shared by the branch. Store it separately on each computer; rotating it on the website disables the old key for every computer.</p>
        <p className="muted">{keyConfigured === null ? 'Key status unavailable.' : keyConfigured ? 'A key is stored on this Windows account.' : 'No key is stored on this computer.'} Saving a key does not contact the website.</p>
        {keyError && <p className="error" role="alert">{keyError}</p>}
        {keyNotice && <p className="notice" role="status">{keyNotice}</p>}
        <label className="select-label">Branch key
          <input type="password" autoComplete="off" spellCheck={false} maxLength={4096} value={key} disabled={keyBusy}
            onChange={(event) => setKey(event.target.value)} />
        </label>
        <div className="media-controls">
          <button type="button" className="button button-outline" disabled={keyBusy || !key}
            onClick={() => void changeKey(false)}>Save branch key</button>
          <button type="button" className="button button-outline" disabled={keyBusy || keyConfigured === false}
            onClick={() => void changeKey(true)}>Remove saved key</button>
        </div>
      </section>}
    </div>
  </section>;
}
