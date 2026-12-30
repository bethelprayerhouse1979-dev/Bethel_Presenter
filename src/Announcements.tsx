import { useEffect, useMemo, useRef, useState } from 'react';
import { announcementKey, announcementMatchesRange, announcementPostAssets, announcementRangePreset, defaultAnnouncementDesign, parseAnnouncementDesign, validAnnouncementRange, weeklyAnnouncementOverlaps } from '../shared/announcements';
import type { AnnouncementDesign, AnnouncementDownloadPlan, AnnouncementLibrary, AnnouncementPost, AnnouncementRange, AnnouncementSlide, AnnouncementStage } from '../shared/announcements';
import type { ProjectionState } from '../shared/display';
import { AnnouncementFrame } from './AnnouncementFrame';
import { announcementDate, announcementRoles, announcementTitle, buildAnnouncementSlides, createAnnouncementSheet, fitAnnouncementSheet, localized, prepareAnnouncementFonts } from './announcementSlides';
import './announcements.css';

export function Announcements({ projection, perform, busy, visible, openConnection }: {
  projection: ProjectionState | null; perform: (action: () => Promise<ProjectionState>) => Promise<boolean>;
  busy: boolean; visible: boolean; openConnection: () => void;
}) {
  const [library, setLibrary] = useState<AnnouncementLibrary | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [design, setDesign] = useState<AnnouncementDesign>({ ...defaultAnnouncementDesign });
  const [query, setQuery] = useState(''), [view, setView] = useState<'active' | 'expired'>('active');
  const [workspace, setWorkspace] =   useState<'overview' | 'range' | 'studio'>('overview');
  const [rangeEnabled, setRangeEnabled] = useState(false);
  const [range, setRange] = useState<AnnouncementRange>({ from: '', to: '' });
  const [candidate, setCandidate] = useState<AnnouncementStage | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [operation, setOperation] = useState('');
  const [ready, setReady] = useState<{ key: string; slides: AnnouncementSlide[]; error: string }>({ key: '', slides: [], error: '' });
  const [index, setIndex] = useState(0), [clock, setClock] = useState(Date.now());
  const [picked, setPicked] = useState<string[]>([]);
  const [plan, setPlan] = useState<AnnouncementDownloadPlan | null>(null);
  const [downloading, setDownloading] = useState('');
  const pending = useRef(false), measure = useRef<HTMLDivElement>(null), selectedRef = useRef('');
  const snapshot = library?.snapshot;
  const rangeValid = rangeEnabled && validAnnouncementRange(range);
  const selectedPost = snapshot?.announcements.find((entry) => entry.id === selectedId);
  const post = selectedPost;
  const live = projection?.announcement ?? (projection?.pending?.kind === 'announcement' ? projection.pending.announcement : null);
  const activeOutput = projection?.status === 'live' || projection?.status === 'blank';
  const available = new Set(library?.availableDigests);
  const imagesOf = (entry: AnnouncementPost) => snapshot ? announcementPostAssets(snapshot, entry) : [];
  const postImages = post ? imagesOf(post) : [];
  const missingImages = postImages.filter((asset) => !available.has(asset.sha256)).length;
  const offlineKey = snapshot && post ? announcementKey(snapshot, post.id) : '';
  const keptOffline = Boolean(library?.offline.some((entry) => entry.key === offlineKey));
  // Only this post's images, so downloading other posts does not reset its Preview.
  const key = JSON.stringify([snapshot?.sourceId, snapshot?.branchId, snapshot?.snapshotId, post?.id, post?.revision, design, postImages.filter((asset) => available.has(asset.sha256)).map((asset) => asset.sha256)]);
  const slides = ready.key === key ? ready.slides : [], slide = slides[index];
  const locked = Boolean(operation) || busy;
  const expired = Boolean(post?.visibility.expiresAt && Date.parse(post.visibility.expiresAt) <= clock);

  function choose(id: string, value = library) {
    selectedRef.current = id; setSelectedId(id); setIndex(0);
    if (id) setWorkspace('studio');
    if (value?.snapshot) setDesign({ ...(value.designs[announcementKey(value.snapshot, id)] ?? defaultAnnouncementDesign), flow: 'guided', style: 'comfortable' });
  }
  const changed = post && 'occurrences' in post ? post.occurrences.filter((entry) => entry.changed) : [];
  useEffect(() => {
    if (!visible || workspace !== 'studio') return;
    function step(event: KeyboardEvent) {
      const direction = ['ArrowRight', 'PageDown'].includes(event.key) ? 1 : ['ArrowLeft', 'PageUp'].includes(event.key) ? -1 : 0;
      if (!direction || event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
          document.querySelector('.drawer, .song-modal-backdrop, dialog[open]') ||
          (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      event.preventDefault();
      const onAir = projection?.status === 'live' ? projection.announcement : null;
      if (onAir && onAir.postId === post?.id && onAir.sourceId === snapshot?.sourceId) {
        const next = onAir.index + direction;
        if (locked || next < 0 || next >= onAir.slides.length) return;
        setIndex(Math.min(next, Math.max(slides.length - 1, 0)));
        void perform(() => window.presenter.showLiveAnnouncementSlide(next));
      } else setIndex((current) => Math.min(Math.max(current + direction, 0), Math.max(slides.length - 1, 0)));
    }
    // Bubble phase on window, so user-assigned global shortcuts keep priority.
    window.addEventListener('keydown', step);
    return () => window.removeEventListener('keydown', step);
  });
  useEffect(() => window.presenter.onAnnouncementProgress((message) => {
    setDownloading((current) => current ? message : current);
  }), []);
  useEffect(() => {
    void window.presenter.setAnnouncementPreview(post?.id ?? '').catch((failure: unknown) => {
      setError(`Could not protect announcement Preview images: ${String(failure)}`);
    });
  }, [post?.id]);
  useEffect(() => {
    setPlan(null);
    setPicked((current) => current.filter((id) => snapshot?.announcements.some((entry) => entry.id === id)));
  }, [snapshot?.sourceId, snapshot?.branchId, snapshot?.snapshotId]);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    void window.presenter.getAnnouncements().then((next) => {
      if (!active) return;
      setLibrary(next);
      if (next.snapshot && !next.snapshot.announcements.some((entry) => entry.id === selectedRef.current)) choose('', next);
    }).catch((failure: unknown) => { if (active) setError(`Could not load announcements: ${String(failure)}`); });
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [visible]);
  useEffect(() => {
    let active = true;
    if (!visible || !post || !snapshot || !library) { setReady({ key: '', slides: [], error: '' }); return; }
    setIndex(0); setReady({ key: '', slides: [], error: '' });
    void prepareAnnouncementFonts().then(() => {
      if (!active || !measure.current) return;
      try {
        const host = measure.current;
        const fits = (entry: AnnouncementSlide) => {
          const sheet = createAnnouncementSheet(entry, design, 1, 999);
          host.replaceChildren(sheet); return fitAnnouncementSheet(sheet, design);
        };
        const result = buildAnnouncementSlides(post, snapshot, design, library.availableDigests, fits);
        for (const [page, entry] of result.entries()) {
          const sheet = createAnnouncementSheet(entry, design, page + 1, result.length);
          host.replaceChildren(sheet);
          if (!fitAnnouncementSheet(sheet, design)) throw new Error('A generated page cannot fit the readable minimum. Nothing was sent.');
        }
        host.replaceChildren();
        if (active) setReady({ key, slides: result, error: '' });
      } catch (failure) {
        measure.current?.replaceChildren();
        if (active) setReady({ key, slides: [], error: failure instanceof Error ? failure.message : String(failure) });
      }
    }).catch((failure: unknown) => { if (active) setReady({ key, slides: [], error: `Local fonts could not be prepared: ${String(failure)}` }); });
    return () => { active = false; };
  }, [key, visible]);

  async function run(label: string, action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true; setOperation(label); setError(''); setNotice('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { pending.current = false; setOperation(''); }
  }
  function edit(field: keyof AnnouncementDesign, value: string | boolean) {
    try { setDesign(parseAnnouncementDesign({ ...design, [field]: value })); setError(''); }
    catch (failure) { setError(String(failure)); }
  }
  async function check() {
    await run('Checking website…', async () => {
      setCandidate(null);
      const stage = await window.presenter.stageAnnouncements();
      setCandidate(stage); setNotice('Website candidate ready for review. The current list and Live have not changed.');
    });
  }
  async function apply() {
    if (!candidate) return;
    const empty = candidate.snapshot.announcements.length === 0;
    if (empty && !window.confirm('The website reports no eligible announcements. Applying this will remove every selectable announcement here. Current Live and cached files stay unchanged. Apply?')) return;
    if (!empty && candidate.removed > 0 && !window.confirm(`${candidate.removed} announcement(s) are no longer in the website feed and will no longer be selectable. Current Live stays frozen. Apply?`)) return;
    await run('Applying website list…', async () => {
      setCandidate(null);
      const result = await window.presenter.applyAnnouncements(candidate.token, empty);
      setLibrary(result.library); setPlan(null);
      if (result.library.snapshot?.sourceId !== snapshot?.sourceId || result.library.snapshot?.branchId !== snapshot?.branchId ||
          !result.library.snapshot?.announcements.some((entry) => entry.id === selectedId)) choose('', result.library);
      setNotice('Website list applied. No images were downloaded: tick the posts you need and review the download size. Current Live was not changed.');
    });
  }
  function pick(ids: string[]) { setPicked(ids); setPlan(null); }
  async function review(ids: string[]) {
    setWorkspace('overview');
    await run('Calculating download size…', async () => {
      setPlan(null);
      setPlan(await window.presenter.planAnnouncementDownload(ids));
    });
  }
  async function download() {
    const token = plan?.token;
    if (!token || downloading) return;
    setPlan(null); setError(''); setNotice(''); setDownloading('Starting download…');
    try {
      const result = await window.presenter.downloadAnnouncementImages(token);
      setLibrary(result.library);
      setNotice(result.failures.length ? `${result.downloaded} image(s) downloaded and kept. ${result.failures.length} failed; review the download size again to retry only those.` : `${result.downloaded} image(s) downloaded and verified. Current Live was not changed.`);
      if (result.failures.length) setError(result.failures.map((entry) => `${entry.title}: ${entry.message}`).join('\n'));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      await window.presenter.getAnnouncements().then(setLibrary).catch((refreshFailure: unknown) => {
        setError((message) => `${message}\nCould not reload retained downloads: ${String(refreshFailure)}`);
      });
    } finally { setDownloading(''); }
  }
  async function keepOffline(entryKey: string, keep: boolean) {
    await run('Saving offline choice…', async () => {
      setPlan(null);
      setLibrary(await window.presenter.setAnnouncementOffline(entryKey, keep));
      setNotice(keep ? (library?.cacheMode === 'session' ? 'Protected for this session only. These images will be removed when Presenter closes.' : 'Kept for offline use. Its images will not be removed to make room.') : 'Released. Its images may be removed when room is needed or when you clean unused files.');
    });
  }
  async function send() {
    if (!post || !snapshot || !slide || !library?.connectionMatches) return;
    const messages = ['Send this last-downloaded website content? Presenter cannot detect new removals or cancellations until the next successful manual check.'];
    if (expired) messages.push('This post has passed its known expiry but remains in the latest downloaded website list. Confirm this deliberate expired-post send.');
    if (!window.confirm(messages.join('\n\n'))) return;
    await perform(() => window.presenter.showAnnouncementProjection({
      sourceId: snapshot.sourceId, branchId: snapshot.branchId, branchName: snapshot.branchName, postId: post.id, revision: post.revision,
      title: announcementTitle(post, design.language), slides, index, design: { ...design },
    }, expired));
  }
  const viewPosts = useMemo(() => snapshot?.announcements.filter((entry) => {
    const isExpired = Boolean(entry.visibility.expiresAt && Date.parse(entry.visibility.expiresAt) <= clock);
    return view === 'expired' ? isExpired : !isExpired;
  }) ?? [], [snapshot, view, clock]);
  const overlaps = useMemo(() => snapshot && (!rangeEnabled || rangeValid)
    ? weeklyAnnouncementOverlaps({ ...snapshot, announcements: viewPosts }, rangeValid ? range : undefined)
    : [], [snapshot, viewPosts, rangeEnabled, rangeValid, range]);
  const items = viewPosts.filter((entry) => {
    const rangeMatches = !rangeEnabled || (rangeValid && announcementMatchesRange(entry, range));
    return rangeMatches &&
      `${entry.title.en ?? ''} ${entry.title.ta ?? ''}`.toLocaleLowerCase().includes(query.toLocaleLowerCase());
  });
  const general = items.filter((entry) => entry.kind === 'text' || entry.kind === 'gallery');
  const unavailable = items.filter((entry) => (entry.kind === 'meetings' || entry.kind === 'weekly') && !entry.occurrences.length);
  const dated = items.filter((entry) => (entry.kind === 'meetings' || entry.kind === 'weekly') && entry.occurrences.length);
  function postButton(entry: AnnouncementPost) {
    const images = imagesOf(entry), missing = images.filter((asset) => !available.has(asset.sha256)).length;
    const kept = snapshot && library?.offline.some((value) => value.key === announcementKey(snapshot, entry.id));
    return <div className="ann-row" key={entry.id}>
      <input type="checkbox" aria-label={`Select ${entry.title.ta || entry.title.en} for download`} checked={picked.includes(entry.id)} disabled={locked || Boolean(downloading)}
        onChange={(event) => pick(event.target.checked ? [...picked, entry.id] : picked.filter((id) => id !== entry.id))} />
      <button className="ann-post" disabled={locked} aria-pressed={selectedId === entry.id} onClick={() => choose(entry.id)}>
        <strong>{entry.title.ta || entry.title.en}</strong><small>{treatment(entry)} · {entry.visibility.showThrough ? `through ${entry.visibility.showThrough}` : 'No website expiry'}</small>
        {(entry.kind === 'meetings' || entry.kind === 'weekly') && entry.occurrences.length > 0 && <small>{entry.occurrences.length} supplied meeting(s) · {new Set(entry.occurrences.map((value) => value.date)).size} date(s){entry.occurrences.some((value) => value.cancelled) ? ' · includes cancellations' : ''}</small>}
        {images.length > 0 && <small>{missing ? `${missing} of ${images.length} image(s) not downloaded` : `${images.length} image(s) downloaded`}{kept ? (library?.cacheMode === 'session' ? ' · protected this session' : ' · kept offline') : ''}</small>}
        {images.length > 0 && <small>{mib(images.reduce((sum, image) => sum + (available.has(image.sha256) ? 0 : image.sizeBytes), 0))} not downloaded · review combined size before fetching</small>}
        {(entry.kind === 'text' || entry.kind === 'gallery') && rangeValid && <small>General · date not supplied in v2</small>}
        {(entry.kind === 'meetings' || entry.kind === 'weekly') && !entry.occurrences.length && <small>Dates not supplied · not presentable</small>}
      </button>
    </div>;
  }
  const hiddenPicked = picked.filter((id) => !items.some((entry) => entry.id === id)).length;
  const mib = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
  function treatment(entry: AnnouncementPost): string {
    if (entry.kind === 'weekly') return 'Weekly announcement';
    if (entry.kind === 'gallery') return 'Image / gallery';
    if (entry.kind === 'text') return 'Text announcement';
    if (entry.series.length) return 'Recurring meeting';
    return new Set(entry.occurrences.map((value) => value.date)).size > 1 ? 'Multiple specific dates' : 'Single-date meeting';
  }
  const unlistedOffline = library?.offline.filter((entry) => !entry.listed) ?? [];
  function setPreset(preset: 'week' | 'ten') {
    try { setRange(announcementRangePreset(range.from, preset)); setError(''); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
  }
  function occurrenceCount(id: string, date: string) {
    const entry = viewPosts.find((value) => value.id === id);
    if (!entry || entry.kind !== 'weekly') return '';
    const occurrences = entry.occurrences.filter((value) => value.date === date);
    const cancelled = occurrences.filter((value) => value.cancelled).length;
    return `${occurrences.length} supplied${cancelled ? `, ${cancelled} cancelled` : ''}`;
  }
  return <section className={`announcements-page ann-view-${workspace}`} aria-label="Bethel Announcements" tabIndex={0} hidden={!visible}>
    <header className="announcements-header"><div><p className="eyebrow">WEBSITE CONTENT · LOCAL PRESENTATION</p><h1>Bethel Announcements</h1>
      <p>{snapshot ? `${snapshot.branchName} · ${snapshot.announcements.length} website-listed posts` : 'Connect your branch, check the website and prepare readable announcement slides.'}</p></div>
      <div className="ann-actions"><button className="button button-outline" onClick={openConnection} disabled={locked || Boolean(downloading)}>Connection</button>
        <button className="button button-primary" disabled={locked || Boolean(downloading)} onClick={() => void check()}>Check website</button></div></header>
    <nav className="ann-tabs" aria-label="Announcement workflow">
      {([['overview', 'Overview'], ['range', 'Date range'], ['studio', 'Design & Live']] as const).map(([area, label]) =>
        <button key={area} className="button button-outline" aria-current={workspace === area ? 'page' : undefined} onClick={() => setWorkspace(area)}>{label}</button>)}
    </nav>
    <div className="ann-check-status"><p className="ann-status-note">Last successful Check: {library?.checkedAt ? new Date(library.checkedAt).toLocaleString() : 'Never'}. Manual download only: website removals are unknown while offline. Live always stays frozen.</p>
      <span className={`ann-live-badge${projection?.announcement && projection.status === 'live' ? ' is-live' : ''}`}>{projection?.announcement && projection.status === 'live' ? `LIVE · ${projection.announcement.title}` : activeOutput ? 'Output started' : 'Output stopped'}</span></div>
    {snapshot && workspace === 'range' && <section className="ann-range" aria-label="Local announcement date range">
      <div className="ann-range-heading"><p className="eyebrow">SUPPLIED MEETING DATES ONLY</p><h2>What are we announcing?</h2><p className="ann-status-note">A range filters the list, not the selected post's slides or protected Preview. Both endpoints are included. General notices stay separate.</p></div>
      <label className="ann-image-switch"><input type="checkbox" checked={rangeEnabled} disabled={locked} onChange={(event) => {
        if (event.target.checked && !range.from) {
          const today = new Date(clock + 5.5 * 3600000).toISOString().slice(0, 10);
          setRange(announcementRangePreset(today, 'week'));
        }
        setRangeEnabled(event.target.checked);
      }} />Filter supplied meeting dates</label>
      {rangeEnabled && <>
        <label>From<input type="date" value={range.from} disabled={locked} onChange={(event) => setRange({ ...range, from: event.target.value })} /></label>
        <label>Through<input type="date" value={range.to} disabled={locked} onChange={(event) => setRange({ ...range, to: event.target.value })} /></label>
        <button className="button button-outline compact" disabled={locked || !validAnnouncementRange({ from: range.from, to: range.from })} onClick={() => setPreset('week')}>Sunday to Sunday</button>
        <button className="button button-outline compact" disabled={locked || !validAnnouncementRange({ from: range.from, to: range.from })} onClick={() => setPreset('ten')}>10 days including start</button>
        <button className="button button-outline compact" disabled={locked} onClick={() => setRangeEnabled(false)}>All supplied dates</button>
      </>}
      {rangeEnabled && !rangeValid && <p className="warning">Choose a valid inclusive From and To date. No filtered results are shown until the range is valid.</p>}
      {rangeValid && <p className="ann-status-note">Inclusive dates, supplied occurrences only. Website as of {snapshot.asOfDate}. Services may be missing; an empty result does not prove there are none. Selected posts retain their full context, including dates outside the range.</p>}
    </section>}
    {workspace === 'range' && overlaps.length > 0 && <p className="warning" role="alert">
      {overlaps.length === 1 ? '1 weekly date window overlaps.' : `${overlaps.length} weekly date windows overlap.`}{' '}
      {overlaps.reduce((count, overlap) => count + overlap.sharedDates.length, 0) > 0
        ? 'Shared supplied meeting dates are listed below. '
        : 'No shared supplied meeting dates were found in this view. '}
      Based on the last downloaded {view === 'active' ? 'active' : 'expired but still listed'} posts{rangeValid ? ' and selected range' : ''}. This does not prove duplicate or conflicting services; dates may be missing.
      {overlaps.map((overlap) => <span key={JSON.stringify([overlap.leftId, overlap.rightId])}><br />{overlap.leftTitle} · {overlap.rightTitle}: {overlap.from} to {overlap.to}
        {overlap.sharedDates.map((date) => <span key={date}><br />Shared {date}: {overlap.leftTitle} ({occurrenceCount(overlap.leftId, date)}); {overlap.rightTitle} ({occurrenceCount(overlap.rightId, date)})</span>)}</span>)}
    </p>}
    {library && !library.connectionMatches && <p className="warning" role="alert">The saved connection is missing or changed. Check the website with the current branch credential before sending cached announcements.</p>}
    {operation && <p className="ann-notice" role="status">{operation}</p>}
    {downloading && <p className="ann-notice" role="status">{downloading} Preview and Go Live stay available. Keep Presenter open.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="ann-notice" role="status">{notice}</p>}
    {candidate && <section className="ann-review" aria-label="Review website announcements">
      <h2>Review website download</h2><p>{candidate.snapshot.branchName} · {candidate.snapshot.announcements.length} posts · {candidate.added} added · {candidate.updated} changed · {candidate.removed} removed.</p>
      {candidate.connectionChanged && <p className="warning">This is a different branch or website source. Its active list replaces the selected connection's list; sources are not merged.</p>}
      <p>Absent posts become unavailable here after Apply. Downloaded files are not permission to keep presenting a withdrawn post.</p>
      <p>Apply saves announcement details only. Images are downloaded afterwards, for the posts you choose.</p>
      <div className="ann-actions"><button className="button button-primary" disabled={locked || Boolean(downloading)} onClick={() => void apply()}>Apply website list</button>
        <button className="button button-outline" disabled={locked} onClick={() => { setCandidate(null); setNotice('Candidate dismissed. The current library and Live were kept.'); }}>Cancel</button></div>
    </section>}
    <div className="ann-workspace" hidden={workspace !== 'overview' && workspace !== 'range'}>
      <section className="ann-library" aria-label="Website announcement library">
        <div className="ann-library-heading"><div><h2>{workspace === 'range' ? 'Posts for your date range' : 'Announcement overview'}</h2>
          <p className="ann-status-note">{rangeEnabled ? 'Date filter is active. Selected posts keep their complete context.' : 'Choose a whole website post, then prepare its slides locally.'}</p></div>
          <input aria-label="Search announcements" placeholder="Search title…" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
        <select aria-label="Announcement availability" value={view} onChange={(event) => setView(event.target.value === 'expired' ? 'expired' : 'active')}>
          <option value="active">Active website list</option><option value="expired">Expired but still website-listed</option></select>
        <div className="ann-post-groups">
          {workspace === 'range' ? <>
            <h3>Meetings {rangeValid ? 'in this range' : 'with supplied dates'}</h3>
            <div className="ann-post-grid">{dated.length ? dated.map(postButton) : <p className="ann-empty-list">{rangeEnabled && !rangeValid ? 'Choose a valid range first.' : 'No supplied meeting dates match. This does not prove there are no services.'}</p>}</div>
            <h3>General / event date not available</h3><p className="ann-status-note">No dates are inferred from text, galleries or visibility windows.</p>
            <div className="ann-post-grid">{general.length ? general.map(postButton) : <p className="ann-empty-list">No general notices in this view.</p>}</div>
            <h3>Dates unavailable / review</h3><div className="ann-post-grid">{unavailable.length ? unavailable.map(postButton) : <p className="ann-empty-list">No meeting posts without supplied dates in this view.</p>}</div>
          </> : <div className="ann-post-grid">{items.map(postButton)}</div>}
        </div>
        {!items.length && workspace !== 'range' && (!rangeEnabled || rangeValid) && <p className="ann-empty-list">No matching posts in this view. Historical snapshots do not restore withdrawn posts to this list.</p>}
        {workspace === 'range' && <details className="ann-history"><summary>Older posts, expiry and history</summary>
          <p>Expired but still website-listed shows only the latest downloaded list, not a complete archive. An expired send needs explicit confirmation. Applying a complete list removes withdrawn posts from selection, not from frozen Live. Old files never restore website permission.</p></details>}
      </section>
      <aside className="ann-summary" aria-label="Announcement preparation and downloads">
        <p className="eyebrow">PREPARING FOR A SERVICE</p><h2>{workspace === 'range' ? 'Keep every selected image.' : 'Start with the dates.'}</h2>
        <p className="ann-status-note">Find supplied meetings, keep general notices separate, then open the whole post in Design & Live.</p>
        <button className="button button-outline" onClick={() => setWorkspace(workspace === 'range' ? 'studio' : 'range')}>{workspace === 'range' ? 'Return to current Preview & Live' : 'Choose announcement dates'}</button>
        {post && <div className="ann-selected-summary"><p className="eyebrow">SELECTED POST</p><h3>{post.title.ta || post.title.en}</h3><p className="ann-status-note">{treatment(post)} · full post context</p>
          <button className="button button-outline" onClick={() => setWorkspace('studio')}>Return to current Preview</button></div>}
        {library && <section className="ann-downloads" aria-label="Announcement image storage">
          <h3>Image storage</h3>
          <label>Keep downloaded announcement images
            <select value={library.cacheMode} disabled={locked || Boolean(downloading)} onChange={(event) => {
              const mode = event.target.value === 'session' ? 'session' : 'persistent';
              if (mode === 'session' && !window.confirm('Session-only storage removes all downloaded announcement images when Presenter closes, including images marked for offline use. They may also be removed when Presenter next opens after an unexpected shutdown. Images may need to be downloaded again and may no longer be on the website. Announcement text, songs and media are not removed. Continue?')) return;
              void run('Saving image storage choice…', async () => {
                setLibrary(await window.presenter.setAnnouncementCacheMode(mode));
                setNotice(mode === 'session' ? 'Session-only selected. Images remain available until Presenter closes.' : 'Downloaded announcement images will stay between sessions unless cleaned or removed to make room.');
              });
            }}>
              <option value="persistent">Between sessions (default)</option>
              <option value="session">This session only</option>
            </select>
          </label>
          <p className="ann-status-note">{library.cacheMode === 'session'
            ? 'All downloaded announcement images, including offline-kept images, are removed on close. After an interrupted close, cleanup is retried at the next start. Download again when needed; images may no longer be on the website.'
            : 'Downloaded images remain on this computer between sessions. Offline-kept images are protected from ordinary cleanup.'} Images are stored temporarily on disk while Presenter is open. This is not secure erasure.</p>
        </section>}
        {snapshot && <section className="ann-downloads" aria-label="Announcement image downloads">
          <h3>Image cache</h3><p className="ann-status-note">{mib(library?.cacheBytes ?? 0)} of 500 MiB. Separate from the 50-item media library.</p>
          <meter min={0} max={500 * 1024 * 1024} value={library?.cacheBytes ?? 0} aria-label="Announcement image cache usage" />
          <div className="ann-actions">
            <button className="button button-outline compact" disabled={locked || Boolean(downloading) || !(rangeValid ? dated : items).length}
              onClick={() => pick([...new Set([...picked, ...(rangeValid ? dated : items).map((entry) => entry.id)])])}>{rangeValid ? 'Select meetings in range' : 'Select shown'}</button>
            <button className="button button-outline compact" disabled={locked || Boolean(downloading) || !picked.length} onClick={() => pick([])}>Clear</button>
          </div>
          <p className="ann-status-note">{picked.length} post(s) selected{hiddenPicked ? `, ${hiddenPicked} not shown in this view` : ''}.</p>
          <button className="button button-primary compact" disabled={locked || Boolean(downloading) || !picked.length || !library?.connectionMatches} onClick={() => void review(picked)}>Review download size</button>
          {plan && <div className="ann-plan" role="status">
            <p>{plan.postCount} post(s) · {plan.imageCount} image(s), {plan.presentCount} already downloaded.</p>
            <p>To download: <strong>{plan.downloadCount} image(s), {mib(plan.downloadBytes)}</strong>. Cache now {mib(plan.cacheBytes)} of {mib(plan.limitBytes)}.</p>
            {plan.removeCount > 0 && <p className="warning">To make room, {plan.removeCount} unprotected image file(s) ({mib(plan.removeBytes)}) will be removed.</p>}
            {plan.reason && <p className="error">{plan.reason}</p>}
            <p>Live, Preview, offline and every selected image are protected. Nothing is silently omitted. Cannot fit: narrow the selection or free unprotected space.</p>
            {plan.token && <button className="button button-primary compact" disabled={locked || Boolean(downloading)} onClick={() => void download()}>Download {mib(plan.downloadBytes)}</button>}
            {plan.fits && !plan.downloadCount && <p>Nothing to download.</p>}
          </div>}
        </section>}
        {unlistedOffline.length > 0 && <><strong>{library?.cacheMode === 'session' ? 'Protected this session, no longer listed' : 'Kept offline, no longer listed'}</strong>
          {unlistedOffline.map((entry) => <div className="ann-actions" key={entry.key}><span className="ann-status-note">{entry.title} · {mib(entry.storedBytes)}</span>
            <button className="button button-outline compact" disabled={locked} onClick={() => void keepOffline(entry.key, false)}>Release</button></div>)}</>}
        <button className="button button-outline compact" disabled={locked || Boolean(downloading) || !library} onClick={() => {
          if (window.confirm('Remove unused app-managed announcement image files? Images for currently listed posts, posts kept offline, Preview and frozen Live are protected. User-managed media is untouched.')) void run('Cleaning unused announcement files…', async () => {
            setLibrary(await window.presenter.cleanupAnnouncementAssets()); setNotice('Unused announcement files cleaned. Current content and Live were protected.');
          });
        }}>Clean unused image files</button>
      </aside>
    </div>
      <div className="ann-studio-workspace" hidden={workspace !== 'studio'}>
        <div className="ann-studio-heading"><div><p className="eyebrow">WEBSITE CONTENT. YOUR PRESENTATION.</p><h2>{post ? post.title.ta || post.title.en : 'Design & Live'}</h2></div>
          <button className="button button-outline" onClick={() => setWorkspace('overview')}>Choose another post</button></div>
        {post && <div className="ann-controls">
          <label>Language<select value={design.language} disabled={locked} onChange={(event) => edit('language', event.target.value)}>
            <option value="ta">தமிழ் · Tamil</option><option value="en">English</option></select></label>
          <details className="ann-look"><summary>Look</summary><div>
            <label>Template<select value={design.theme} disabled={locked} onChange={(event) => edit('theme', event.target.value)}><option value="wine">Deep wine</option><option value="cream">Warm cream</option><option value="midnight">Midnight</option></select></label>
            <label>Screen<select value={design.ratio} disabled={locked} onChange={(event) => edit('ratio', event.target.value)}><option value="wide">16:9 widescreen</option><option value="standard">4:3 standard</option></select></label>
            {post.kind === 'meetings' && post.poster && <label className="ann-image-switch"><input type="checkbox" checked={design.poster} disabled={locked} onChange={(event) => edit('poster', event.target.checked)} />Poster + details (off: details only)</label>}
            <label className="ann-image-switch"><input type="checkbox" checked={design.captions} disabled={locked} onChange={(event) => edit('captions', event.target.checked)} />Image captions</label>
            <button className="button button-outline compact" disabled={locked} onClick={() => void run('Saving local design…', async () => {
              setLibrary(await window.presenter.saveAnnouncementDesign(post.id, design)); setNotice('Local design saved for this website/branch/post. Website content and Live are unchanged.');
            })}>Save look for this post</button>
          </div></details>
        </div>}
        {post && !localized(post.title, design.language).trim() && <p className="ann-status-note">No website title was supplied in this language. Presenter uses a local “{announcementTitle(post, design.language)}” heading; it is not a translation.</p>}
        {post && postImages.length > 0 && <div className="ann-actions">
          <label className="ann-image-switch"><input type="checkbox" checked={keptOffline} disabled={locked || (!keptOffline && missingImages > 0)}
            onChange={(event) => void keepOffline(offlineKey, event.target.checked)} />{library?.cacheMode === 'session' ? 'Protect this post for this session' : 'Keep this post for offline use'}</label>
          {missingImages > 0 && <><span className="ann-status-note">{missingImages} image(s) not on this computer.</span>
            <button className="button button-outline compact" disabled={locked || Boolean(downloading) || !library?.connectionMatches} onClick={() => { setPicked([post.id]); void review([post.id]); }}>Review download for this post</button></>}
        </div>}
        {post && post.kind === 'meetings' && post.poster && <p className="ann-status-note">Compare changed facts with the poster artwork before sending; Presenter never rewrites the poster.</p>}
        {changed.length > 0 && <p className="ann-notice">For you only, not shown on slides. Changed on the website: {changed.map((entry) =>
          [announcementDate(entry.date, design.language), entry.time, localized(entry.title, design.language) || entry.title.en || entry.title.ta].filter(Boolean).join(' ')).join(' · ')}</p>}
        {expired && <p className="warning">Known expiry passed. This post remains selectable only because it is still in the latest downloaded website list; an explicit send confirmation is required.</p>}
        {ready.key === key && ready.error && <p className="error" role="alert">{ready.error}</p>}
        <div className="ann-studio">
          <div><div className="ann-panel-heading">PREVIEW <span className="ann-preview-pill">NOT OUTPUT</span><span>{slide ? announcementRoles[slide.role] : 'No ready preview'}</span></div>{slide && snapshot ? <AnnouncementFrame slide={slide} design={design} index={index} total={slides.length}
            onFailure={() => setReady({ key, slides: [], error: 'A required image could not be loaded. Check the website and repair the cache before sending.' })}
            onPreparationFailure={(message) => setReady({ key, slides: [], error: message })} />
            : <div className="ann-empty">{post ? ready.key === key ? 'No ready preview. Review the error above.' : 'Preparing readable slides…' : 'Select a website announcement. No sample content is included in the live library.'}</div>}
            <div className="ann-navigation"><button className="button button-outline" disabled={!slide || index === 0} onClick={() => setIndex(index - 1)}>← Previous</button>
              <span>{slide ? `${index + 1} / ${slides.length}` : 'No preview'}</span>
              <button className="button button-outline" disabled={!slide || index >= slides.length - 1} onClick={() => setIndex(index + 1)}>Next →</button>
              <button className="button button-primary" disabled={locked || !slide || !activeOutput || !library?.connectionMatches} onClick={() => void send()}>Go Live</button></div>
            {!activeOutput && <p className="ann-status-note">Use Start output above before sending. Preview navigation never changes Live.</p>}
            {slide && <p className="ann-status-note">Arrow keys or a clicker move the slides. While this post is Live, they move Live.</p>}
          </div>
          <aside className="ann-live"><h2>{projection?.announcement && projection.status === 'live' ? 'LIVE · frozen snapshot' : 'Last announcement snapshot'}</h2>
            {live ? <><AnnouncementFrame slide={live.slides[live.index]} design={live.design} index={live.index} total={live.slides.length} />
              <p className="ann-status-note">{live.title} · {live.index + 1} / {live.slides.length}</p>
              <div className="ann-actions"><button className="button button-outline compact" disabled={locked || !activeOutput || live.index === 0} onClick={() => void perform(() => window.presenter.showLiveAnnouncementSlide(live.index - 1))}>← Live</button>
                <button className="button button-outline compact" disabled={locked || !activeOutput || live.index >= live.slides.length - 1} onClick={() => void perform(() => window.presenter.showLiveAnnouncementSlide(live.index + 1))}>Live →</button></div></>
              : <div className="ann-preview-blank">No announcement sent. Other Live content is unchanged.</div>}
          </aside>
        </div>
        <h3 className="ann-strip-heading">Generated slides ({slides.length})</h3>
        <nav className="ann-strip" aria-label="Generated announcement slides">{slides.map((entry, page) =>
          <button key={page} data-role={entry.role} aria-pressed={index === page} onClick={() => setIndex(page)}><small>{page + 1} · {announcementRoles[entry.role]}</small><strong>{entry.title}</strong>
            <span>{entry.kind === 'image' ? entry.caption : entry.units.map((unit) => unit.meetings ? `${unit.date}: ${unit.meetings.map((meeting) => meeting.title).join(' / ')}` : unit.title || unit.text).join(' · ')}</span></button>)}</nav>
        {snapshot && <p className="ann-status-note">Website as of {announcementDate(snapshot.asOfDate, design.language)} · Asia/Kolkata. Dates, cancellations and source order are preserved; extra pages protect readability.</p>}
    </div>
    <div ref={measure} className="ann-measure" aria-hidden="true" />
  </section>;
}
