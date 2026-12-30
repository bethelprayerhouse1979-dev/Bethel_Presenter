import { useEffect, useRef, useState } from 'react';
import { announcementSlides, announcementTiming, announcementTitle, announcementWhen } from '../shared/announcements';
import type { Announcement, AnnouncementLanguage, AnnouncementLibrary, AnnouncementSyncResult, AnnouncementTiming } from '../shared/announcements';
import type { MediaLibrary, ProjectionState, SlideAppearance } from '../shared/display';
import { Slide } from './Slide';
import './announcements.css';

const languageKey = 'bethel-presenter-announcement-language';
const sections: { timing: AnnouncementTiming; title: string }[] = [
  { timing: 'current', title: 'Current' }, { timing: 'upcoming', title: 'Not showing on the website yet' }, { timing: 'past', title: 'Past' }];

const message = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason)).replace(/^Error invoking remote method '[^']+': (?:[A-Za-z]*Error: )?/, '');
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
const languageValue = (value: string | null): AnnouncementLanguage => value === 'en' || value === 'ta' ? value : 'both';
function savedLanguage(): AnnouncementLanguage {
  try { return languageValue(localStorage.getItem(languageKey)); } catch { return 'both'; }
}
function summary({ library, added, changed, removed }: AnnouncementSyncResult): string {
  if (!added && !changed && !removed) return `Already up to date. ${library.announcements.length} on this computer.`;
  return `Synced: ${added} new, ${changed} changed, ${removed} removed.`;
}

export function AnnouncementsPage({ projection, active, busy, perform, appearance, mediaLibrary, openSync }: {
  projection: ProjectionState | null; active: boolean; busy: boolean; perform: (action: () => Promise<ProjectionState>) => Promise<boolean>;
  appearance: SlideAppearance; mediaLibrary: MediaLibrary | null; openSync: () => void;
}) {
  const [library, setLibrary] = useState<AnnouncementLibrary | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [language, setLanguage] = useState(savedLanguage);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let current = true;
    window.presenter.getAnnouncements().then((next) => { if (current) setLibrary(next); })
      .catch((reason: unknown) => { if (current) { setLibrary({ syncedAt: null, branchName: null, announcements: [] }); setError(message(reason)); } });
    window.presenter.getWebsiteSyncStatus().then((status) => { if (current) setConfigured(Boolean(status.endpoint && status.branchKeyConfigured)); })
      .catch((reason: unknown) => { if (current) { setConfigured(false); setError(message(reason)); } });
    return () => { current = false; };
  }, []);

  async function sync() {
    if (syncingRef.current) return;
    syncingRef.current = true; setSyncing(true); setError(''); setNotice('');
    try { const result = await window.presenter.syncAnnouncements(); setLibrary(result.library); setNotice(summary(result)); }
    catch (reason) { setError(message(reason)); }
    finally { syncingRef.current = false; setSyncing(false); }
  }
  function choose(id: string) { setSelectedId(id); setIndex(0); }
  function changeLanguage(next: AnnouncementLanguage) {
    setLanguage(next); setIndex(0);
    try { localStorage.setItem(languageKey, next); } catch { setNotice('The language changed but could not be saved for next time.'); }
  }

  const day = today();
  const order = (item: Announcement) => item.eventStartsOn ?? item.showFrom ?? '9999';
  const items = [...library?.announcements ?? []].sort((left, right) => order(left).localeCompare(order(right)));
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const slides = selected ? announcementSlides(selected, language) : [];
  const liveSong = projection?.status === 'live' ? projection.song : null;
  const liveIndex = selected && liveSong && !liveSong.id && liveSong.title === announcementTitle(selected) &&
    JSON.stringify(liveSong.slides) === JSON.stringify(slides) ? liveSong.index : -1;
  // While this announcement is Live, Previous and Next always count from the slide on screen.
  const position = liveIndex >= 0 ? liveIndex : Math.min(index, Math.max(0, slides.length - 1));
  useEffect(() => { if (liveIndex >= 0) setIndex(liveIndex); }, [liveIndex]);
  const backgroundId = mediaLibrary?.backgroundId;
  const backgroundColor = backgroundId === 'solid-cream' ? 'cream' : backgroundId === 'solid-wine' ? 'wine' : 'black';
  const background = backgroundId && backgroundColor === 'black' ? mediaLibrary?.items.find((item) => item.id === backgroundId) ?? null : null;

  // Buttons stay focusable while a slide is sent, so keyboard users can keep pressing Next.
  function move(next: number) {
    if (!slides[next]) return;
    if (liveIndex >= 0) void goLive(next); else setIndex(next);
  }
  async function goLive(next: number) {
    if (!selected || !slides[next]) return;
    if (await perform(() => window.presenter.showSongProjection({ title: announcementTitle(selected), slides, index: next, appearance }))) setIndex(next);
  }
  function row(item: Announcement) {
    return <li key={item.id}><button type="button" className="announcement-row" aria-pressed={item.id === selectedId} onClick={() => choose(item.id)}>
      <strong>{announcementTitle(item)}</strong>{item.titleEn && item.titleTa && <span lang="ta">{item.titleTa}</span>}
      <small>{[announcementWhen(item, 'en')?.replace('\n', ' · '), item.allBranches ? 'All branches' : null].filter(Boolean).join(' · ') || 'No date'}</small></button></li>;
  }

  return <section className="announcements-page" aria-labelledby="announcements-title">
    <header className="announcements-heading"><div><p className="eyebrow">FROM THE CHURCH WEBSITE</p><h1 id="announcements-title">Bethel Announcements</h1></div>
      <div className="announcements-sync"><span className="muted">{library?.syncedAt
        ? `${library.branchName} · synced ${new Date(library.syncedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Not synced yet'}</span>
        {configured === false ? <button type="button" className="button button-primary" onClick={openSync}>Set up website sync</button>
          : <button type="button" className="button button-primary" disabled={syncing || configured === null} onClick={() => void sync()}>{syncing ? 'Syncing…' : 'Sync now'}</button>}</div></header>
    {error && <p className="error" role="alert">{error}</p>}
    {notice && <p className="announcements-notice" role="status">{notice}</p>}
    <div className="announcements-layout">
      <nav className="panel announcements-list" aria-label="Announcements">
        {library && !items.length && <p className="muted">{configured === false ? 'Save the website address and branch key once, then sync. After that, announcements stay on this computer and work offline.'
          : 'No announcements on this computer yet. Choose Sync now to get them.'}</p>}
        {sections.map(({ timing, title }) => {
          const entries = items.filter((item) => announcementTiming(item, day) === timing);
          if (!entries.length) return null;
          if (timing === 'past') return <details key={timing}><summary>{title} ({entries.length})</summary><ul>{entries.reverse().map(row)}</ul></details>;
          return <div key={timing}><h2>{title}</h2><ul>{entries.map(row)}</ul></div>;
        })}
      </nav>
      <div className="panel announcement-detail">
        {!selected ? <p className="muted">Choose an announcement to preview its slides.</p> : <>
          <div className="announcement-actions"><h2>{announcementTitle(selected)}</h2>
            <label className="select-label">Language<select value={language} onChange={(event) => changeLanguage(languageValue(event.target.value))}>
              <option value="both">English + Tamil</option><option value="en">English</option><option value="ta">Tamil</option></select></label></div>
          <div className="announcement-controls">
            <button type="button" className="button button-outline" aria-disabled={position === 0} onClick={() => move(position - 1)}>Previous</button>
            <button type="button" className="button button-primary" disabled={!active} aria-disabled={busy || liveIndex === position}
              onClick={() => { if (liveIndex !== position) void goLive(position); }}>
              {liveIndex === position ? 'This slide is LIVE' : 'Go Live'}</button>
            <button type="button" className="button button-outline" aria-disabled={position === slides.length - 1} onClick={() => move(position + 1)}>Next</button>
            <span className="muted">{!active ? 'Start output to go Live.' : liveIndex >= 0 ? 'Previous, Next and slides change the Live output.' : 'Preview only until you choose Go Live.'}</span></div>
          <Slide className="slide-preview announcement-preview" label="Announcement preview" text={slides[position].text} appearance={appearance}
            background={background} backgroundColor={backgroundColor} logo={mediaLibrary?.logo} />
          <ol className="announcement-slides">{slides.map((slide, slideIndex) => <li key={slideIndex}><button type="button" aria-pressed={slideIndex === position}
            className={slideIndex === liveIndex ? 'is-live' : ''} onClick={() => move(slideIndex)}>
            <span>{slideIndex + 1} · {slide.label}{slideIndex === liveIndex && <> <b>LIVE</b></>}</span>{slide.text}</button></li>)}</ol>
        </>}
      </div>
    </div>
  </section>;
}
