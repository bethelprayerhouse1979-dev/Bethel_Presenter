import { useEffect, useRef, useState } from 'react';
import type { MediaLibrary, ProjectionState, SlideAppearance } from '../shared/display';
import { songContent, songLiveError } from '../shared/songs';
import type { SongContent, SongLibrary, SongRecord } from '../shared/songs';
import type { SchedulePreview } from '../shared/scheduleFile';
import { Slide } from './Slide';
import { SongEditor } from './SongEditor';
import { SongMaintenance } from './SongMaintenance';
import './songs.css';
import { useSongPaneNavigation } from './useSongPaneNavigation';

const normalize = (value: string) => value.normalize('NFC').toLowerCase();
const songTitle = (song: SongRecord) => song.local?.title ?? song.website?.base.title ?? '';
const titleOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function Highlight({ text, query }: { text: string; query: string }) {
  const find = normalize(query.trim());
  if (!find) return <>{text}</>;
  const parts = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text));
  const spans: { start: number; end: number; from: number; to: number }[] = [];
  let offset = 0;
  for (const part of parts) {
    const start = offset;
    offset += normalize(part.segment).length;
    spans.push({ start, end: offset, from: part.index, to: part.index + part.segment.length });
  }
  const normalized = normalize(text);
  const ranges: { from: number; to: number }[] = [];
  for (let found = normalized.indexOf(find); found !== -1; found = normalized.indexOf(find, found + find.length)) {
    const first = spans.find((part) => part.end > found);
    const last = spans.find((part) => part.end >= found + find.length);
    if (!first || !last) continue;
    const previous = ranges[ranges.length - 1];
    if (previous && first.from <= previous.to) previous.to = Math.max(previous.to, last.to);
    else ranges.push({ from: first.from, to: last.to });
  }
  let end = 0;
  const nodes: React.ReactNode[] = [];
  for (const range of ranges) {
    nodes.push(text.slice(end, range.from), <mark className="song-match" key={range.from}>{text.slice(range.from, range.to)}</mark>);
    end = range.to;
  }
  nodes.push(text.slice(end));
  return <>{nodes}</>;
}

function invalidate(song: SongRecord) {
  song.acknowledged = false;
  song.reviewed = false;
  song.issues = song.issues.map((issue) => ({ ...issue, stale: true, checked: false }));
}

function websitePublication(song: SongRecord): string {
  const status = song.website?.base.publicationStatus ?? 'unknown';
  return status === 'published' ? 'published' : status === 'unpublished' ? 'not published' : 'not supplied by older v1 snapshot';
}

function warning(song: SongRecord): string {
  if (song.website?.base.publicationStatus === 'unpublished') return 'Website song is not published';
  if (song.website?.base.reviewStatus === 'unverified') return 'Website lyrics unverified';
  if (song.website?.base.warnings.length) return 'Website song warning';
  if (song.issues.some((issue) => !issue.checked)) return 'Local issues need checking';
  if (song.website?.incoming) return 'Website update conflicts with local changes';
  if (song.local && song.website && !song.reviewed) return 'Local changes need review';
  return '';
}

function Splitter({ label, vertical, adjust }: { label: string; vertical: boolean; adjust: (delta: number) => void }) {
  const drag = useRef<{ id: number; position: number } | null>(null);
  return <div className={`song-splitter ${vertical ? 'vertical' : 'horizontal'}`} role="separator" tabIndex={0}
    aria-label={label} aria-orientation={vertical ? 'vertical' : 'horizontal'}
    onPointerDown={(event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      drag.current = { id: event.pointerId, position: vertical ? event.clientX : event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      if (drag.current?.id !== event.pointerId) return;
      const position = vertical ? event.clientX : event.clientY;
      adjust(position - drag.current.position);
      drag.current.position = position;
    }}
    onLostPointerCapture={() => { drag.current = null; }}
    onPointerCancel={() => { drag.current = null; }}
    onKeyDown={(event) => {
      const direction = vertical ? (event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0)
        : (event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0);
      if (direction) { event.preventDefault(); adjust(direction * (event.shiftKey ? 40 : 10)); }
    }} />;
}

export function SongsPanel({ projection, active, busy, perform, appearance, mediaLibrary, visible: pageVisible, maintenanceRequest = 0 }: {
  projection: ProjectionState | null;
  active: boolean;
  busy: boolean;
  maintenanceRequest?: number;
  perform: (action: () => Promise<ProjectionState>) => Promise<boolean>;
  appearance: SlideAppearance;
  mediaLibrary: MediaLibrary | null;
  visible: boolean;
}) {
  const [library, setLibrary] = useState<SongLibrary | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedSchedule, setSelectedSchedule] = useState<string | null>(null);
  const [selectedSlide, setSelectedSlide] = useState(0);
  const [query, setQuery] = useState('');
  const [searchLyrics, setSearchLyrics] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [schedulePreview, setSchedulePreview] = useState<SchedulePreview | null>(null);
  const [legacyPrompt, setLegacyPrompt] = useState(true);
  const savingRef = useRef(false);
  const [editor, setEditor] = useState<'new' | 'edit' | null>(null);
  const [review, setReview] = useState(false);
  const [warningId, setWarningId] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [manage, setManage] = useState(false);
  const [maintenance, setMaintenance] = useState(false);
  const [submission, setSubmission] = useState(false);
  const [submissionIds, setSubmissionIds] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [clipboard, setClipboard] = useState<string | null>(null);
  const [flagSlide, setFlagSlide] = useState(0);
  const [flagLine, setFlagLine] = useState(0);
  const [flagNote, setFlagNote] = useState('');
  const [confirmReview, setConfirmReview] = useState(false);
  const tilesRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const scheduleRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const liveRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let activeEffect = true;
    window.presenter.getSongs().then((result) => { if (activeEffect) setLibrary(result); })
      .catch((failure: unknown) => { if (activeEffect) setError(`Could not load songs: ${failure instanceof Error ? failure.message : String(failure)}`); });
    return () => { activeEffect = false; };
  }, []);

  useEffect(() => window.presenter.onRemoteNavigation((navigation) => {
    if (navigation.kind !== 'song') return;
    setSelected(navigation.id);
    setSelectedSchedule(navigation.id);
    setSelectedSlide(navigation.index);
  }), []);

  const song = library?.songs.find((entry) => entry.id === selected && !entry.hidden);
  const content = song ? songContent(song) : null;
  const previewSlide = content?.slides[selectedSlide];
  const liveError = content ? songLiveError(content.slides.length) : null;
  const warningSong = library?.songs.find((entry) => entry.id === warningId);
  const live = projection?.song ?? (projection?.pending?.kind === 'song' ? projection.pending.song : null);
  const livePending = projection?.pending?.kind === 'song' ? projection.pending : null;
  const backgroundId = mediaLibrary?.backgroundId;
  const backgroundColor = backgroundId === 'solid-cream' ? 'cream' : backgroundId === 'solid-wine' ? 'wine' : 'black';
  const background = backgroundId && backgroundColor === 'black' ? mediaLibrary?.items.find((item) => item.id === backgroundId) ?? null : null;
  const previewUnavailable = Boolean(backgroundId && backgroundColor === 'black' && !background);
  const visible = library?.songs.filter((entry) => {
    if (entry.hidden) return false;
    const titleTamil = entry.local ? entry.local.titleTamil : entry.website?.base.titleTamil;
    const lyrics = searchLyrics ? entry.local ? entry.local.slides.map((slide) => slide.text) : entry.website?.base.sections.map((section) => section.text) ?? [] : [];
    return normalize([songTitle(entry), titleTamil ?? '', ...lyrics].join('\n')).includes(normalize(query.trim()));
  }).sort((left, right) => titleOrder.compare(songTitle(left), songTitle(right))) ?? [];
  const localByTitle = new Map<string, SongRecord[]>();
  for (const entry of duplicates ? library?.songs ?? [] : []) {
    if (entry.origin !== 'local' || entry.hidden) continue;
    const key = normalize(songTitle(entry).trim());
    localByTitle.set(key, [...(localByTitle.get(key) ?? []), entry]);
  }
  const possibleDuplicates = (duplicates ? library?.songs ?? [] : []).flatMap((entry) => {
    if (!entry.website || entry.hidden) return [];
    return (localByTitle.get(normalize(songTitle(entry).trim())) ?? []).map((local) => ({ website: entry, local }));
  });

  function resizeColumns(which: 'left' | 'right', delta: number) {
    const workspace = workspaceRef.current, sidebar = sidebarRef.current, preview = previewRef.current, livePane = liveRef.current;
    if (!workspace || !sidebar || !preview || !livePane) return;
    let left = sidebar.clientWidth, middle = preview.clientWidth, right = livePane.clientWidth;
    if (which === 'left') {
      const movement = Math.max(220 - left, Math.min(middle - 255, delta));
      left += movement; middle -= movement;
    } else {
      const movement = Math.max(255 - middle, Math.min(right - 255, delta));
      middle += movement; right -= movement;
    }
    workspace.style.setProperty('--song-left', `${left}fr`);
    workspace.style.setProperty('--song-middle', `${middle}fr`);
    workspace.style.setProperty('--song-right', `${right}fr`);
  }

  function resizeSchedule(delta: number) {
    const sidebar = sidebarRef.current, schedule = scheduleRef.current;
    if (!sidebar || !schedule) return;
    const next = Math.max(110, Math.min(sidebar.clientHeight - 230, schedule.getBoundingClientRect().height + delta));
    sidebar.style.setProperty('--song-schedule-height', `${next}px`);
  }

  function resizeOutput(pane: HTMLElement | null, delta: number) {
    const output = pane?.querySelector<HTMLElement>('.song-output');
    if (!pane || !output) return;
    const next = Math.max(120, Math.min(pane.clientHeight - 190, output.getBoundingClientRect().height - delta));
    pane.style.setProperty('--song-output-height', `${next}px`);
  }

  useEffect(() => {
    if (content && selectedSlide >= content.slides.length) setSelectedSlide(Math.max(0, content.slides.length - 1));
  }, [content, selectedSlide]);

  async function mutate(action: (next: SongLibrary) => void, success: string): Promise<boolean> {
    if (!library || savingRef.current) return false;
    savingRef.current = true; setSaving(true); setError(null); setNotice(null);
    try {
      const next = structuredClone(library);
      action(next);
      setLibrary(await window.presenter.updateSongs(next, library.generation));
      setNotice(success);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      try { setLibrary(await window.presenter.getSongs()); }
      catch (reloadFailure) { setError(`Could not save or reload songs: ${String(failure)}; ${String(reloadFailure)}`); }
      return false;
    } finally { savingRef.current = false; setSaving(false); }
  }

  function choose(id: string, scheduled = false) {
    setSelected(id); setSelectedSchedule(scheduled ? id : null); setSelectedSlide(0);
    if (!scheduled && searchLyrics && query.trim()) {
      window.setTimeout(() => {
        const container = tilesRef.current;
        const match = container?.querySelector('mark');
        if (container && match) {
          const item = match.closest<HTMLElement>('.song-tile');
          if (item) container.scrollTop = Math.max(0, item.offsetTop - container.offsetTop);
        }
      }, 0);
    }
  }

  async function goLive(target: SongRecord, index: number, focusOrigin?: HTMLElement) {
    if (busy || saving) { setError('Wait for the current operation before sending a song live.'); return; }
    const data = songContent(target);
    const restriction = songLiveError(data.slides.length);
    if (restriction) { setError(restriction); return; }
    if (!data.slides[index]) { setError('Select a song and slide first.'); return; }
    if (!active) { setError('Start output before sending a song live.'); return; }
    if (previewUnavailable || !mediaLibrary) { setError('The selected background is unavailable; review media settings.'); return; }
    let interrupted = false;
    const interrupt = () => { interrupted = true; };
    if (focusOrigin) {
      document.addEventListener('focusin', interrupt, true);
      document.addEventListener('pointerdown', interrupt, true);
      document.addEventListener('keydown', interrupt, true);
    }
    const sent = await perform(() => window.presenter.showSongProjection({ id: target.id, title: data.title,
      slides: data.slides.map((slide) => ({ label: slide.label, text: slide.text })), index, appearance }));
    if (focusOrigin) requestAnimationFrame(() => {
      document.removeEventListener('focusin', interrupt, true);
      document.removeEventListener('pointerdown', interrupt, true);
      document.removeEventListener('keydown', interrupt, true);
      if (sent && !interrupted && focusOrigin.isConnected && focusOrigin.getClientRects().length &&
          document.activeElement === focusOrigin && !document.querySelector('.song-modal-backdrop, .drawer, dialog[open]')) {
        liveRef.current?.focus({ preventScroll: true });
      }
    });
  }

  function addToSchedule(id: string) {
    if (library?.schedule.includes(id)) { setNotice('This song is already in the schedule.'); return; }
    void mutate((next) => { next.schedule.push(id); }, 'Song added to the schedule.');
  }

  function reorder(id: string, target: string, after: boolean) {
    if (id === target) return;
    void mutate((next) => {
      const from = next.schedule.indexOf(id);
      if (from < 0) throw new Error('Scheduled song no longer exists.');
      next.schedule.splice(from, 1);
      const to = next.schedule.indexOf(target);
      if (to < 0) throw new Error('Schedule target no longer exists.');
      next.schedule.splice(to + (after ? 1 : 0), 0, id);
    }, 'Schedule order updated.');
  }

  async function saveSchedule() {
    if (savingRef.current) return;
    savingRef.current = true; setSaving(true); setError(null); setNotice(null);
    try {
      const file = await window.presenter.saveScheduleFile();
      if (file) setNotice(`Schedule saved: ${file}`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { savingRef.current = false; setSaving(false); }
  }

  async function chooseSchedule() {
    if (savingRef.current) return;
    savingRef.current = true; setSaving(true); setError(null); setNotice(null);
    try { setSchedulePreview(await window.presenter.openScheduleFile()); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { savingRef.current = false; setSaving(false); }
  }

  async function openSchedule() {
    if (!schedulePreview || savingRef.current) return;
    savingRef.current = true; setSaving(true); setError(null); setNotice(null);
    try {
      setLibrary(await window.presenter.applyScheduleFile(schedulePreview.token));
      setSelectedSchedule(null); setSchedulePreview(null);
      setNotice('Schedule opened. Live output is unchanged.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { savingRef.current = false; setSaving(false); }
  }

  async function saveContent(value: SongContent) {
    const isNew = editor === 'new';
    const id = isNew ? crypto.randomUUID() : song?.id;
    if (!id) { setError('Select a song before editing.'); return; }
    const success = await mutate((next) => {
      if (isNew) {
        next.songs.push({ id, origin: 'local', local: value, website: null, hidden: false, acknowledged: false, reviewed: false, issues: [] });
      } else {
        const target = next.songs.find((entry) => entry.id === id);
        if (!target) throw new Error('This song no longer exists.');
        if (JSON.stringify(songContent(target)) !== JSON.stringify(value)) { target.local = value; invalidate(target); }
      }
    }, 'Song saved locally. Live output is unchanged.');
    if (success) { setSelected(id); setSelectedSchedule(null); setEditor(null); }
  }

  async function copyLyrics() {
    if (!content) return;
    const text = content.slides.map((slide) => slide.text).join('\n\n');
    try { await navigator.clipboard.writeText(text); setNotice('Lyrics copied.'); }
    catch { setClipboard(text); }
  }

  function removeSelected() {
    if (!song || !window.confirm(song.website ? 'Hide this website song on this computer and remove it from the schedule?' : 'Delete this local song and remove it from the schedule?')) return;
    void mutate((next) => {
      const target = next.songs.find((entry) => entry.id === song.id);
      if (!target) throw new Error('This song no longer exists.');
      if (target.website) target.hidden = true;
      else next.songs = next.songs.filter((entry) => entry.id !== song.id);
      next.schedule = next.schedule.filter((id) => id !== song.id);
    }, 'Song removed from the local view. Live output is unchanged.').then((success) => { if (success) { setSelected(null); setSelectedSchedule(null); } });
  }

  function resolveConflict(keepLocal: boolean) {
    if (!song?.website?.incoming) return;
    if (!keepLocal && !window.confirm('Use the incoming website version and discard the local override?')) return;
    void mutate((next) => {
      const target = next.songs.find((entry) => entry.id === song.id);
      if (!target?.website?.incoming) throw new Error('This conflict is no longer available.');
      if (keepLocal && !target.local) throw new Error('This Presenter cannot retain the previous website version for this conflict. Leave it unresolved and use a compatible Presenter version.');
      target.website.base = target.website.incoming;
      target.website.incoming = null;
      if (!keepLocal) target.local = null;
      invalidate(target);
    }, keepLocal ? 'Local lyrics retained against the new website base.' : 'Incoming website version selected.').then((success) => { if (success) setConflict(false); });
  }

  const paneNavigation = useSongPaneNavigation();
  const previousMaintenance = useRef(maintenanceRequest);
  useEffect(() => {
    if (previousMaintenance.current !== maintenanceRequest) setMaintenance(true);
    previousMaintenance.current = maintenanceRequest;
  }, [maintenanceRequest]);

  return <div className="songs-page">
    {previewUnavailable && <div className="song-messages" role="status"><p className="warning">The selected media background is unavailable.</p></div>}
    {(error || notice) && pageVisible && <div className="song-toast"><span role={error ? 'alert' : 'status'}>{error || notice}</span><button type="button" aria-label="Dismiss notification" onClick={() => error ? setError(null) : setNotice(null)}>×</button></div>}
    <div className="song-workspace" ref={workspaceRef} {...paneNavigation}>
      <aside className="song-sidebar" ref={sidebarRef}>
        <section className="song-pane song-schedule" tabIndex={-1} aria-label="Schedule" ref={scheduleRef} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
          event.preventDefault(); const id = event.dataTransfer.getData('application/x-bethel-song'); if (id) addToSchedule(id);
        }}>
          <div className="song-pane-head"><div><p className="eyebrow">SERVICE ORDER</p><h2>Schedule</h2></div><div className="song-actions">
            <button type="button" className="song-icon" title="Save schedule" aria-label="Save schedule" disabled={!library || saving} onClick={() => void saveSchedule()}><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 3h13l3 3v15H4zM7 3v6h9V3M7 21v-8h10v8" /></svg></button>
            <button type="button" className="song-icon" title="Open saved schedule" aria-label="Open saved schedule" disabled={!library || saving} onClick={() => void chooseSchedule()}><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 19V5h7l2 2h9v12zM3 19l3-9h16l-3 9z" /></svg></button>
            <span className="song-count">{library?.schedule.length ?? 0}</span><button className="button button-outline compact" disabled={!song || saving || library?.schedule.includes(song.id)} onClick={() => song && addToSchedule(song.id)}>+ Add</button></div></div>
          <div className="song-scroll">{library?.schedule.length ? library.schedule.map((id, index) => {
            const entry = library.songs.find((item) => item.id === id);
            if (!entry) return null;
            return <div className={`song-list-row ${selectedSchedule === id ? 'selected' : ''}`} key={id}
              onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
                const moving = event.dataTransfer.getData('application/x-bethel-schedule');
                if (!moving) return;
                event.preventDefault(); event.stopPropagation();
                reorder(moving, id, event.clientY > event.currentTarget.getBoundingClientRect().top + event.currentTarget.clientHeight / 2);
              }}>
              <button className="song-row-button" draggable onDragStart={(event) => event.dataTransfer.setData('application/x-bethel-schedule', id)}
                onClick={() => choose(id, true)} onDoubleClick={(event) => void goLive(entry, 0, event.currentTarget)}><span className="song-order">{String(index + 1).padStart(2, '0')}</span>{songTitle(entry)}</button>
              {warning(entry) && <button className="song-warning" aria-label={`Warning for ${songTitle(entry)}`} onClick={() => setWarningId(id)}>!</button>}
              <button className="song-icon" disabled={saving || index === 0} aria-label={`Move ${songTitle(entry)} up`} onClick={() => reorder(id, library.schedule[index - 1], false)}>↑</button>
              <button className="song-icon" disabled={saving || index === library.schedule.length - 1} aria-label={`Move ${songTitle(entry)} down`} onClick={() => reorder(id, library.schedule[index + 1], true)}>↓</button>
              <button className="song-icon" disabled={saving} aria-label={`Remove ${songTitle(entry)} from schedule`} onClick={() => void mutate((next) => {
                next.schedule = next.schedule.filter((item) => item !== id);
              }, 'Removed from schedule.')}>×</button>
            </div>;
          }) : <p className="muted song-empty">Add or drag a song here.</p>}</div>
        </section>
        <Splitter label="Resize schedule and library" vertical={false} adjust={resizeSchedule} />
        <section className="song-pane song-library" tabIndex={-1} aria-label="Song library">
          <div className="song-pane-head"><h2>Library</h2><span className="song-count" aria-live="polite">{visible.length} songs</span></div>
          <fieldset className="song-search-modes"><legend>Search in</legend>
            <label><input type="radio" name="song-search-mode" checked={!searchLyrics} onChange={() => setSearchLyrics(false)} /><span>Title</span></label>
            <label><input type="radio" name="song-search-mode" checked={searchLyrics} onChange={() => setSearchLyrics(true)} /><span>Title + lyrics</span></label></fieldset>
          <div className="song-search-field"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg>
            <input className="song-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={searchLyrics ? 'Search titles or lyrics' : 'Search song titles'} aria-label="Search songs" /></div>
          <div className="song-scroll">{visible.length ? visible.map((entry) => <div className={`song-list-row ${selected === entry.id && !selectedSchedule ? 'selected' : ''}`} key={entry.id}>
            <button className="song-row-button" draggable onDragStart={(event) => event.dataTransfer.setData('application/x-bethel-song', entry.id)}
              onClick={() => choose(entry.id)} onDoubleClick={(event) => void goLive(entry, 0, event.currentTarget)}><Highlight text={songTitle(entry)} query={query} /></button>
            {warning(entry) && <button className="song-warning" aria-label={`Warning for ${songTitle(entry)}`} onClick={() => setWarningId(entry.id)}>!</button>}
          </div>) : <p className="muted song-empty">{library ? 'No songs found.' : 'Loading songs…'}</p>}</div>
        </section>
        <button type="button" className="button button-outline quick-manage-songs" onClick={() => setManage(true)}>Manage songs</button>
      </aside>
      <Splitter label="Resize library and preview" vertical adjust={(delta) => resizeColumns('left', delta)} />
      <section className="song-pane song-preview" tabIndex={-1} aria-label="Song preview" ref={previewRef}>
        <div className="song-pane-head song-preview-head"><div><p className="song-pane-label">PREVIEW</p><h2>{content ? <Highlight text={content.title} query={query} /> : 'Select a song'}</h2>
          <p className="muted">{song ? `${song.origin === 'website' ? 'Website song' : 'Local song'}${song.website && song.local ? ' · Locally edited' : ''}${song.reviewed ? ' · Checked locally' : ''}` : 'Click a song in the library or schedule.'}</p></div>
          {song && warning(song) && <button className="song-warning" aria-label="Show song warning" onClick={() => setWarningId(song.id)}>!</button>}</div>
        {song?.website && <p className="muted">Website publication: {websitePublication(song)} · Website review: {song.website.base.reviewStatus} · Local review: {song.reviewed ? 'checked' : 'not checked'}</p>}
        {liveError && <p className="warning" role="status">{liveError} The website version and any existing local edits remain unchanged.</p>}
        {song?.website?.incoming && <button className="button button-outline compact song-conflict-button" onClick={() => setConflict(true)}>Compare website update</button>}
        <div className="song-tiles" ref={tilesRef}>{content ? content.slides.map((slide, index) => <button key={index} className={`song-tile ${selectedSlide === index ? 'chosen' : ''}`}
          onClick={() => setSelectedSlide(index)} onDoubleClick={(event) => { if (song) void goLive(song, index, event.currentTarget); }} aria-pressed={selectedSlide === index}>
          <span className="song-tile-label">{String(index + 1).padStart(2, '0')} · {slide.label} {selectedSlide === index && <strong>IN PREVIEW</strong>}</span>
          <span className="song-tile-text"><Highlight text={slide.text} query={searchLyrics ? query : ''} /></span></button>) : <p className="song-empty-pane">Choose a song from Schedule or Library to preview its slides.</p>}</div>
        <Splitter label="Resize preview slide list and output" vertical={false} adjust={(delta) => resizeOutput(previewRef.current, delta)} />
        <div className="song-output"><div className="song-output-heading"><p className="eyebrow">PREVIEW OUTPUT</p><span>{previewSlide && content ? `${selectedSlide + 1} / ${content.slides.length}` : ''}</span></div>
          <Slide className="slide-preview" label="Song preview output" text={previewSlide?.text ?? null} appearance={appearance}
            songLabel={previewSlide?.label}
            background={background} backgroundColor={backgroundColor} logo={mediaLibrary?.logo}
            onMediaError={() => setError('The preview background could not be displayed. Check the media file.')} /></div>
        <div className="quick-golive">
          <button type="button" className="button button-primary song-go-live" disabled={!previewSlide || !!liveError || !active || busy || saving || !mediaLibrary || previewUnavailable}
            onClick={() => { if (song) void goLive(song, selectedSlide); }}>Go Live →</button>
          <small className="song-go-live-context">{!active ? 'Start output to enable Go Live.' : !previewSlide ? 'Select a song and slide first.' : liveError ? 'Song exceeds the Live slide limit.' : previewUnavailable ? 'Selected background unavailable.' : `Ready: ${selectedSlide + 1} / ${content?.slides.length}`}</small>
        </div>
      </section>
      <Splitter label="Resize preview and live" vertical adjust={(delta) => resizeColumns('right', delta)} />
      <section className="song-pane song-live" tabIndex={-1} aria-label="Live song controls" aria-describedby="live-keyboard-help" ref={liveRef}>
        <p id="live-keyboard-help" className="screen-reader-only">Arrow keys and slide clicks immediately change Live output. Clicking the pane background only activates keyboard controls.</p>
        <div className="song-pane-head song-live-head"><div><p className="song-pane-label">LIVE</p><h2>{active && projection?.displayId === null ? 'Live output' : 'Projector'}</h2>
          <p className="muted">{live ? `${live.title} · ${projection?.status === 'live' && projection.song ? 'live snapshot' : 'not currently visible'}` : 'Nothing sent to Live yet.'}</p></div><span className="song-live-status" data-status={projection?.status}>{projection?.status?.toUpperCase() ?? 'STOPPED'}</span></div>
        <div className="song-tiles">{live ? live.slides.map((slide, index) => <button className={`song-tile ${projection?.song && live.index === index ? 'chosen' : ''} ${projection?.status === 'blank' && live.index === index ? 'held' : ''}`} key={index}
          disabled={!active || !livePending || busy} onClick={() => void perform(() => window.presenter.showLiveSongSlide(index))}>
          <span className="song-tile-label">{String(index + 1).padStart(2, '0')} · {slide.label} {projection?.song && live.index === index ? <strong>{projection.displayId === null ? 'SENT LIVE' : 'ON PROJECTOR'}</strong> : projection?.status === 'blank' && live.index === index ? <strong>HIDDEN BY BLANK</strong> : null}</span>
          <span className="song-tile-text">{slide.text}</span></button>) : <p className="song-empty-pane">Nothing sent to Live yet. Send a Preview slide Live.</p>}</div>
        <Splitter label="Resize live slide list and output" vertical={false} adjust={(delta) => resizeOutput(liveRef.current, delta)} />
        <div className="song-output"><div className="song-output-heading"><p className="eyebrow">LIVE OUTPUT</p><span>{projection?.song && live ? `${live.index + 1} / ${live.slides.length}` : ''}</span></div>
          <Slide className="slide-preview" label="Live output" text={projection?.status === 'live' ? projection.text : null}
            bible={projection?.status === 'live' ? projection.bible : null} media={projection?.status === 'live' ? projection.media : null}
            appearance={projection?.status === 'live' ? projection.song?.appearance : undefined}
            songLabel={projection?.status === 'live' ? projection.song?.slides[projection.song.index]?.label : undefined}
            background={projection?.status === 'live' ? projection.background : null}
            backgroundColor={projection?.status === 'live' ? projection.backgroundColor : 'black'}
            logo={projection?.status === 'live' ? projection.logo : undefined} playbackId={projection?.playbackId} /></div>
      </section>
    </div>
    {schedulePreview && <div className="song-modal-backdrop"><section className="song-modal song-small-modal" role="dialog" aria-modal="true" aria-label="Open saved schedule">
      <div className="panel-header"><h2>Open schedule</h2><button className="button button-outline compact" disabled={saving} onClick={() => setSchedulePreview(null)}>Close</button></div>
      <p className="muted">{schedulePreview.source}: replacing the current order does not change Live. Save the current order first if needed.</p>
      {schedulePreview.songs.length ? <ol>{schedulePreview.songs.map((item, index) =>
        <li key={index}>{item.title}{item.status !== 'available' ? ` — ${item.status}` : ''}</li>)}</ol> : <p>This schedule is empty.</p>}
      {schedulePreview.songs.some((item) => item.status !== 'available') &&
        <p className="warning">Resolve missing or hidden songs before opening; no songs will be silently dropped.</p>}
      <button className="button button-primary compact" disabled={saving || schedulePreview.songs.some((item) => item.status !== 'available')} onClick={() => void openSchedule()}>Replace current schedule</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section></div>}
    {pageVisible && legacyPrompt && (library?.savedSchedules?.length ?? 0) > 0 && <div className="song-modal-backdrop"><section className="song-modal song-small-modal" role="dialog" aria-modal="true" aria-label="Previous saved schedules">
      <h2>Previous saved schedules</h2>
      <p>Presenter now saves schedules as files. Remove the {library?.savedSchedules?.length} old in-app saved schedules? This cannot be undone here. The current schedule and existing backups will not be changed.</p>
      <div className="song-actions"><button className="button button-outline compact" disabled={saving} onClick={() => setLegacyPrompt(false)}>Keep for now</button>
        <button className="button button-primary compact" disabled={saving} onClick={() => void mutate((next) => { next.savedSchedules = []; }, 'Previous saved schedules removed.').then((success) => { if (success) setLegacyPrompt(false); })}>Remove old saved schedules</button></div>
      {error && <p className="error" role="alert">{error}</p>}
    </section></div>}
    {manage && <div className="song-modal-backdrop"><section className="song-modal song-small-modal" role="dialog" aria-modal="true" aria-label="Manage songs">
      <div className="panel-header"><h2>Manage songs</h2><button className="button button-outline compact" onClick={() => setManage(false)}>Close</button></div>
      <p className="muted">{library?.songs.filter((entry) => entry.website && !entry.hidden).length ?? 0} website songs · {library?.songs.filter((entry) => entry.origin === 'local').length ?? 0} local songs.</p>
      <h3>Library</h3><div className="song-actions"><button className="button button-primary compact" onClick={() => { setManage(false); setEditor('new'); }}>+ New local song</button>
        <button className="button button-outline compact" onClick={() => { setManage(false); setMaintenance(true); }}>Import &amp; backup</button>
        <button className="button button-outline compact" onClick={() => { setManage(false); setSubmissionIds([]); setSubmission(true); }}>Export local songs</button>
        <button className="button button-outline compact" onClick={() => { setManage(false); setDuplicates(true); }}>Review possible duplicates</button>
        <button className="button button-outline compact" onClick={() => { setManage(false); setHidden(true); }}>Hidden website songs</button></div>
      <h3>Previewed song: {content?.title ?? 'None'}</h3><div className="song-actions">
        <button className="button button-outline compact" disabled={!song} onClick={() => { setManage(false); void copyLyrics(); }}>Copy lyrics</button>
        <button className="button button-outline compact" disabled={!song} onClick={() => { setManage(false); setEditor('edit'); }}>Edit song here</button>
        <button className="button button-outline compact" disabled={!song} onClick={() => { setManage(false); setReview(true); setFlagSlide(0); setFlagLine(0); setConfirmReview(false); }}>Review lyrics</button>
        <button className="button button-outline compact" disabled={!song || saving} onClick={() => { setManage(false); removeSelected(); }}>{song?.website ? 'Hide here' : 'Delete local'}</button>
        {song?.website && song.local && !song.website.incoming && <button className="button button-outline compact" disabled={saving} onClick={() => {
          if (!window.confirm('Discard local changes and restore the website base on this computer?')) return;
          void mutate((next) => {
            const target = next.songs.find((entry) => entry.id === song.id);
            if (!target?.website) throw new Error('Website song no longer exists.');
            target.local = null; invalidate(target);
          }, 'Website base restored locally. Live output is unchanged.').then((success) => { if (success) setManage(false); });
        }}>Restore website base</button>}
        {song?.website?.incoming && <button className="button button-outline compact" onClick={() => { setManage(false); setConflict(true); }}>Resolve conflict</button>}
      </div>
      <p className="muted">Website snapshots are imported manually. Local songs and edits are not uploaded automatically.</p>
    </section></div>}
    {editor && <SongEditor initial={editor === 'edit' ? content : null} busy={saving} saveError={error} onSave={saveContent} onClose={() => setEditor(null)} />}
    {maintenance && <SongMaintenance onClose={() => setMaintenance(false)} onLibrary={(next) => { setLibrary(next); setSelected(null); setSelectedSchedule(null); setSelectedSlide(0); }} />}
    {submission && <div className="song-modal-backdrop"><section className="song-modal song-small-modal" role="dialog" aria-modal="true" aria-label="Export songs for website review">
      <div className="panel-header"><h2>Export for website review</h2><button className="button button-outline compact" onClick={() => setSubmission(false)}>Close</button></div>
      <p className="muted">Choose local songs or locally edited website songs. Nothing is uploaded. The website does not yet support this file; it must eventually stage submissions for an authorized reviewer.</p>
      {library?.songs.filter((entry) => !entry.hidden && (entry.origin === 'local' || entry.local)).map((entry) => <label className="song-check" key={entry.id}>
        <input type="checkbox" checked={submissionIds.includes(entry.id)} disabled={Boolean(entry.website?.incoming)}
          onChange={(event) => setSubmissionIds((ids) => event.target.checked ? [...ids, entry.id] : ids.filter((id) => id !== entry.id))} />
        <span>{songTitle(entry)}{entry.website ? ' · Website correction' : ' · Local song'}{entry.website?.incoming ? ' · Resolve conflict first' : ''}</span></label>)}
      <button className="button button-primary compact" disabled={!submissionIds.length || saving} onClick={() => {
        setSaving(true); setError(null);
        void window.presenter.exportSongSubmission(submissionIds).then((result) => {
          if (result) { setNotice(result); setSubmission(false); }
        }).catch((failure: unknown) => setError(failure instanceof Error ? failure.message : String(failure))).finally(() => setSaving(false));
      }}>Export selected</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section></div>}
    {duplicates && <div className="song-modal-backdrop"><section className="song-modal" role="dialog" aria-modal="true" aria-label="Review possible duplicates">
      <div className="panel-header"><h2>Possible duplicates</h2><button className="button button-outline compact" onClick={() => setDuplicates(false)}>Close, keep both</button></div>
      <p className="muted">Same-title matches are suggestions only. Different songs can have the same title. Decisions to keep both are not remembered and may appear again.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {possibleDuplicates.slice(0, 50).map(({ website, local }) => <div className="song-maintenance-section" key={`${website.id}:${local.id}`}>
        <div className="song-edit-fields">{[website, local].map((entry) => <div key={entry.id}><strong>{entry.website ? 'Website' : 'Local'} · {songTitle(entry)}</strong>
          <p className="song-tile-text">{songContent(entry).slides.map((slide) => `${slide.label}\n${slide.text}`).join('\n\n')}</p></div>)}</div>
        <div className="song-actions"><button className="button button-outline compact" disabled={saving} onClick={() => {
          if (!window.confirm('Hide the website song on this computer and remove it from the schedule? The website is unchanged.')) return;
          void mutate((next) => {
            const target = next.songs.find((entry) => entry.id === website.id); if (!target?.website) throw new Error('Website song no longer exists.');
            target.hidden = true; next.schedule = next.schedule.filter((id) => id !== website.id);
          }, 'Website song hidden locally; the local song remains.').then((success) => { if (success && selected === website.id) { setSelected(null); setSelectedSchedule(null); } });
        }}>Keep local · hide website</button>
        <button className="button button-outline compact" disabled={saving} onClick={() => {
          if (!window.confirm('Delete the local song and remove it from the schedule?')) return;
          void mutate((next) => {
            if (!next.songs.some((entry) => entry.id === local.id && entry.origin === 'local')) throw new Error('Local song no longer exists.');
            next.songs = next.songs.filter((entry) => entry.id !== local.id); next.schedule = next.schedule.filter((id) => id !== local.id);
          }, 'Local song deleted; the website song remains.').then((success) => { if (success && selected === local.id) { setSelected(null); setSelectedSchedule(null); } });
        }}>Keep website · delete local</button></div>
      </div>)}
      {!possibleDuplicates.length && <p className="muted">No exact same-title local and website songs were found.</p>}
      {possibleDuplicates.length > 50 && <p className="muted">Showing the first 50 matches. Resolve some matches to see more.</p>}
    </section></div>}
    {hidden && <div className="song-modal-backdrop"><section className="song-modal song-small-modal" role="dialog" aria-modal="true" aria-label="Hidden website songs">
      <div className="panel-header"><h2>Hidden website songs</h2><button className="button button-outline compact" onClick={() => setHidden(false)}>Close</button></div>
      <p className="muted">Hiding does not delete anything from the website.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {library?.songs.filter((entry) => entry.hidden).map((entry) => <div className="song-history-row" key={entry.id}><strong>{songTitle(entry)}</strong>
        <button className="button button-outline compact" disabled={saving} onClick={() => void mutate((next) => {
          const target = next.songs.find((item) => item.id === entry.id); if (!target) throw new Error('Song no longer exists.'); target.hidden = false;
        }, 'Website song restored to the library.')}>Restore</button></div>)}
      {!library?.songs.some((entry) => entry.hidden) && <p className="muted">No website songs are hidden.</p>}
    </section></div>}
    {clipboard !== null && <div className="song-modal-backdrop"><section className="song-modal song-small-modal" role="dialog" aria-modal="true" aria-label="Copy lyrics manually">
      <h2>Copy lyrics manually</h2><p className="muted">Clipboard access was unavailable. Select and copy the text below.</p>
      <textarea readOnly value={clipboard} rows={12} onFocus={(event) => event.currentTarget.select()} autoFocus />
      <button className="button button-outline compact" onClick={() => setClipboard(null)}>Close</button>
    </section></div>}
    {warningSong && <div className="song-modal-backdrop"><section className="song-modal song-small-modal" role="dialog" aria-modal="true" aria-label="Song warning">
      <div className="panel-header"><h2>Song warning</h2><button className="button button-outline compact" onClick={() => setWarningId(null)}>Close</button></div>
      {error && <p className="error" role="alert">{error}</p>}
      <strong>{songTitle(warningSong)}</strong><p>{warning(warningSong)}</p>
      {warningSong.website?.base.publicationStatus === 'unpublished' && <p className="muted">This song is included from the shared website library but is not published on the website. Confirm its status with the Owner before using it.</p>}
      {!!warningSong.website?.base.warnings.length && <p className="muted">Website warning codes: {warningSong.website.base.warnings.map((item) => item.code).join(', ')}. Locations are not provided.</p>}
      <p className="muted">A song-level warning does not identify a wrong line. Acknowledgement means only that you saw it; local review is separate from website verification. These warnings do not block Go Live; slide-count limits still apply.</p>
      <p className="muted">{warningSong.acknowledged ? 'Warning acknowledged on this computer.' : 'Warning not acknowledged.'} {warningSong.reviewed ? 'Checked locally.' : 'Not checked locally.'}</p>
      <div className="song-actions"><button className="button button-outline compact" disabled={saving || warningSong.acknowledged} onClick={() => void mutate((next) => {
        const target = next.songs.find((entry) => entry.id === warningSong.id); if (!target) throw new Error('Song no longer exists.'); target.acknowledged = true;
      }, 'Warning acknowledged; lyrics remain unverified.').then((success) => { if (success) setWarningId(null); })}>Acknowledge</button>
      <button className="button button-primary compact" onClick={() => { choose(warningSong.id); setWarningId(null); setFlagSlide(0); setFlagLine(0); setConfirmReview(false); setReview(true); }}>Review lyrics</button></div>
    </section></div>}
    {review && song && content && <div className="song-modal-backdrop"><section className="song-modal" role="dialog" aria-modal="true" aria-label="Review lyrics">
      <div className="panel-header"><div><p className="eyebrow">REVIEW ON THIS COMPUTER</p><h2>Review lyrics</h2></div><button className="button button-outline compact" onClick={() => setReview(false)}>Close</button></div>
      <p><strong>{content.title}</strong> · {song.website ? `Website publication: ${websitePublication(song)} · Website review: ${song.website.base.reviewStatus}${song.local ? ' (original website lyrics)' : ''}` : 'Local-only song'} · {song.reviewed ? 'Checked locally' : 'Not checked locally'}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      <p className="muted">Compare every slide, label and its order with a trusted source. Nothing here changes Live.</p>
      <div className="song-review-lyrics">{content.slides.map((slide, index) => <div className="song-edit-card" key={index}><strong>{index + 1} · {slide.label}</strong><p className="song-tile-text">{slide.text}</p></div>)}</div>
      <h3>Flag a line for checking</h3><p className="muted">Choose a line yourself; the song-level warning does not identify one.</p>
      <label className="song-label">Slide<select value={flagSlide} onChange={(event) => { setFlagSlide(Number(event.target.value)); setFlagLine(0); }}>
        {content.slides.map((slide, index) => <option value={index} key={index}>{index + 1} · {slide.label}</option>)}</select></label>
      <label className="song-label">Line<select value={flagLine} onChange={(event) => setFlagLine(Number(event.target.value))}>
        {(content.slides[flagSlide]?.text.split(/\r\n|\r|\n/) ?? []).map((line, index) => <option value={index} key={index}>{index + 1} · {line || '(blank)'}</option>)}</select></label>
      <label className="song-label">Note (optional)<input maxLength={1000} value={flagNote} onChange={(event) => setFlagNote(event.target.value)} /></label>
      <button className="button button-outline compact" disabled={saving} onClick={() => {
        const slide = content.slides[flagSlide]; const line = slide?.text.split(/\r\n|\r|\n/)[flagLine];
        if (!slide || !line?.trim()) { setError('Choose a non-empty line to flag.'); return; }
        void mutate((next) => {
          const target = next.songs.find((entry) => entry.id === song.id); if (!target) throw new Error('Song no longer exists.');
          target.issues.push({ id: crypto.randomUUID(), label: slide.label, slide: flagSlide, line: flagLine, text: line, note: flagNote, stale: false, checked: false });
          target.reviewed = false; target.acknowledged = false;
        }, 'Line flagged locally.').then((success) => { if (success) { setFlagNote(''); setConfirmReview(false); } });
      }}>Flag line</button>
      <h3>Local issues</h3>{song.issues.length ? song.issues.map((issue) => <div className="song-edit-card" key={issue.id}>
        <strong>{issue.checked ? 'Checked locally' : 'Needs checking'} · {issue.stale ? 'Original location no longer linked' : `Slide ${issue.slide + 1} · ${issue.label}, line ${issue.line + 1}`}</strong>
        <p className="song-tile-text">{issue.text}</p>{issue.note && <p className="muted">{issue.note}</p>}
        {issue.stale && <p className="muted">Original text shown; it may no longer correspond to a current line.</p>}
        {!issue.checked && <button className="button button-outline compact" disabled={saving} onClick={() => {
          if (issue.stale && !window.confirm('This issue refers to earlier lyrics. Have you checked it against the current song?')) return;
          void mutate((next) => {
            const target = next.songs.find((entry) => entry.id === song.id)?.issues.find((entry) => entry.id === issue.id);
            if (!target) throw new Error('Issue no longer exists.'); target.checked = true;
          }, 'Issue checked locally; the whole song is not yet reviewed.');
        }}>Mark issue checked</button>}</div>) : <p className="muted">No local issues. An unverified song does not necessarily have a known issue.</p>}
      <h3>Finish local review</h3><label className="song-check"><input type="checkbox" checked={confirmReview} onChange={(event) => setConfirmReview(event.target.checked)} />
        I compared every slide, label and its order with a trusted source.</label>
      <div className="song-actions"><button className="button button-outline compact" onClick={() => { setReview(false); setEditor('edit'); }}>Edit song here</button>
        <button className="button button-primary compact" disabled={saving || song.reviewed || !confirmReview || song.issues.some((issue) => !issue.checked)} onClick={() => void mutate((next) => {
          const target = next.songs.find((entry) => entry.id === song.id); if (!target) throw new Error('Song no longer exists.'); target.reviewed = true;
        }, 'Song checked locally. Website status is unchanged.')}>Mark checked locally</button></div>
    </section></div>}
    {conflict && song?.website?.incoming && content && <div className="song-modal-backdrop"><section className="song-modal" role="dialog" aria-modal="true" aria-label="Resolve website conflict">
      <div className="panel-header"><h2>Compare website update</h2><button className="button button-outline compact" onClick={() => setConflict(false)}>Close</button></div>
      <p className="muted">{song.local
        ? 'The website changed while this song has local edits. Both versions are retained until you choose.'
        : 'An incoming website version needs review. This Presenter cannot retain the previous website version when resolving this conflict; leave it unresolved and use a compatible Presenter version.'}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="song-compare">{[
        { label: song.local ? 'Original website base' : 'Current website version', version: song.website.base },
        ...(song.local ? [{ label: 'Local version', version: null }] : []),
        { label: 'Incoming website version', version: song.website.incoming },
      ].map(({ label, version }) => {
        const info = version ?? content;
        const slides = version ? version.sections : content.slides;
        return <div className="song-edit-card" key={label}><strong>{label}: {info.title}</strong>
          <p className="muted">{info.titleTamil || 'No Tamil title'} · {info.author || 'No author'} · {info.copyright || 'No copyright'}
            {version ? ` · Version ${version.version} · Revision ${version.revision ?? 'none'} · Publication ${version.publicationStatus ?? 'not supplied by older v1 snapshot'} · Website review ${version.reviewStatus} · Warnings: ${version.warnings.map((item) => item.code).join(', ') || 'none'}` : ' · Local override'}</p>
          {slides.map((slide, position) => <div key={position}><strong>{position + 1} · {slide.kind} · {slide.label ?? '(no label)'}</strong><p className="song-tile-text">{slide.text}</p></div>)}</div>;
      })}</div>
      <div className="song-actions"><button className="button button-outline compact" disabled={saving || !song.local} onClick={() => resolveConflict(true)}>Keep local lyrics</button>
        <button className="button button-outline compact" disabled={saving} onClick={() => resolveConflict(false)}>Use incoming website version</button></div>
    </section></div>}
  </div>;
}
