import { useEffect, useMemo, useState } from 'react';
import { serviceLabels, serviceSlots } from '../shared/display';
import type { BibleLibrary, MediaLibrary, ProjectionState } from '../shared/display';
import type { AnnouncementLibrary } from '../shared/announcements';
import { nextServiceItem, serviceItemShowing, serviceKinds } from '../shared/serviceOrder';
import type { ServiceItem, ServiceOrder } from '../shared/serviceOrder';
import { songContent } from '../shared/songs';
import type { SongLibrary } from '../shared/songs';
import { announcementTitle } from './announcementSlides';
import { BibleFinder } from './BibleFinder';
import { savedAnnouncementDesign } from './buildAnnouncement';
import './service.css';

type Draft = ServiceItem extends infer Item ? Item extends ServiceItem ? Omit<Item, 'id'> : never : never;
type Adding = 'song' | 'bible' | 'media' | 'shortcut' | 'announcement' | 'note';
const tabs: { id: Adding; label: string }[] = [{ id: 'song', label: 'Songs' }, { id: 'bible', label: 'Bible' }, { id: 'media', label: 'Media' },
  { id: 'shortcut', label: 'Shortcuts' }, { id: 'announcement', label: 'Announcements' }, { id: 'note', label: 'Note' }];
const message = (reason: unknown) => reason instanceof Error ? reason.message : String(reason);

export function ServicePage({ order, loadError, projection, media, busy, perform, present, step, startOutput }: {
  order: ServiceOrder | null; loadError: string; projection: ProjectionState | null; media: MediaLibrary | null; busy: boolean;
  perform: (action: () => Promise<ProjectionState>) => Promise<boolean>;
  present: (id: string) => Promise<boolean>; step: (direction: 1 | -1) => Promise<boolean>; startOutput: () => void;
}) {
  const [adding, setAdding] = useState<Adding>('song');
  const [query, setQuery] = useState(''), [note, setNote] = useState('');
  const [songs, setSongs] = useState<SongLibrary | null>(null);
  const [bibles, setBibles] = useState<BibleLibrary | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementLibrary | null>(null);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null), [over, setOver] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const failed = (what: string) => (reason: unknown) => { if (active) setError(`Could not load ${what}: ${message(reason)}`); };
    window.presenter.getSongs().then((next) => { if (active) setSongs(next); }).catch(failed('songs'));
    window.presenter.getBibleLibrary().then((next) => { if (active) setBibles(next); }).catch(failed('Bibles'));
    window.presenter.getAnnouncements().then((next) => { if (active) setAnnouncements(next); }).catch(failed('announcements'));
    return () => { active = false; };
  }, []);

  const songChoices = useMemo(() => (songs?.songs ?? []).filter((song) => !song.hidden).map((song) => {
    const content = songContent(song);
    return { id: song.id, title: content.title, search: `${content.title} ${content.titleTamil ?? ''}`.toLocaleLowerCase() };
  }).sort((left, right) => left.title.localeCompare(right.title, 'en', { numeric: true })), [songs]);
  const items = order?.items ?? [];
  const next = nextServiceItem(items, order?.current ?? null);
  const running = projection?.status === 'live' || projection?.status === 'blank';
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matching = <T,>(list: T[], text: (item: T) => string) => list.filter((item) => words.every((word) => text(item).includes(word)));

  async function save(change: (current: ServiceItem[]) => ServiceItem[], done = '') {
    if (!order || saving) return;
    setSaving(true); setError(''); setNotice('');
    try { await window.presenter.updateServiceOrder(change(order.items), order.revision); setNotice(done); }
    catch (reason) { setError(message(reason)); }
    finally { setSaving(false); }
  }
  const add = (drafts: Draft[]) => save((current) => [...current, ...drafts.map((draft) => ({ ...draft, id: crypto.randomUUID() }) as ServiceItem)],
    drafts.length === 1 ? `Added ${drafts[0].title}.` : `Added ${drafts.length} songs.`);
  function move(id: string, to: number) {
    void save((current) => {
      const list = current.slice(), from = list.findIndex((item) => item.id === id);
      const [item] = list.splice(from, 1);
      list.splice(to, 0, item);
      return list;
    });
  }
  // Said before the service, while there is still time to fix it.
  function problem(item: ServiceItem): string | null {
    if (item.kind === 'song' && songs && !songs.songs.some((song) => song.id === item.songId && !song.hidden)) return 'Song is no longer in the library';
    if (item.kind === 'media' && media && !media.items.some((entry) => entry.id === item.mediaId)) return 'Media file is no longer in the library';
    if (item.kind === 'shortcut' && media && !media.items.some((entry) => entry.id === media.assignments[item.slot])) return 'No media is assigned to this shortcut';
    if (item.kind === 'bible' && bibles && ![bibles.primaryId, bibles.secondaryId].some((id) => id === item.primaryId || id === item.secondaryId)) return 'Added with different Bibles';
    if (item.kind === 'announcement' && announcements) {
      const post = announcements.snapshot?.announcements.find((entry) => entry.id === item.postId);
      if (!post) return 'Not in the downloaded website list';
      if (post.visibility.expiresAt && Date.parse(post.visibility.expiresAt) <= Date.now()) return 'Expired';
    }
    return null;
  }

  const live = projection?.status === 'live' ? projection : null;
  const slides = live?.song ? live.song.slides.map((slide) => ({ label: slide.label, text: slide.text }))
    : live?.announcement ? live.announcement.slides.map((_slide, index) => ({ label: `Page ${index + 1}`, text: '' })) : [];
  const slideIndex = live?.song?.index ?? live?.announcement?.index ?? -1;
  const canStep = running && (projection?.pending?.kind === 'song' || projection?.pending?.kind === 'announcement' || projection?.pending?.kind === 'bible');
  const now = live ? live.song?.title ?? live.bible?.reference ?? live.announcement?.title ?? live.media?.name ?? live.text : null;

  return <section className="service-page" aria-labelledby="service-title">
    <header className="service-heading"><div><p className="eyebrow">SERVICE</p><h1 id="service-title">Service Order</h1></div>
      <div className="service-actions">
        <button type="button" className="button button-outline compact" disabled={!order?.current}
          onClick={() => { window.presenter.resetServicePosition().catch((reason: unknown) => setError(message(reason))); }}>Start from the top</button>
        <button type="button" className="button button-outline compact" disabled={!items.length || saving}
          onClick={() => { if (window.confirm(`Remove all ${items.length} item(s) from the service order? Songs, media and Bibles are not deleted.`)) void save(() => [], 'Service order cleared.'); }}>Clear</button>
      </div></header>
    {(error || loadError) && <p className="error" role="alert">{error || loadError}</p>}
    {order?.notice && <p className="warning">{order.notice}</p>}
    <p className="service-notice" role="status">{notice}</p>
    <div className="service-columns">
      <div className="service-main">
        <div className="service-next">
          <button type="button" className="button button-primary service-go" disabled={!next || !running || busy} onClick={() => next && void present(next.id)}>
            <small>NEXT ITEM · GOES LIVE</small><span>{next ? next.title : items.length ? 'End of the service order' : 'Add items to begin'}</span></button>
          <div className="service-step">
            <button type="button" className="button button-outline" disabled={!canStep || busy} onClick={() => void step(-1)}>◀ Previous slide</button>
            <button type="button" className="button button-outline" disabled={!canStep || busy} onClick={() => void step(1)}>Next slide ▶</button>
          </div>
          {!running && <p className="muted">Output is off. <button type="button" className="text-button" onClick={startOutput}>Start output</button> before sending items.</p>}
          {running && <p className="muted" role="status">{now ? <>On screen: <strong>{now}</strong></> : 'Output is blank.'}</p>}
          {slides.length > 1 && <div className="service-slides" role="group" aria-label="Slides on screen now">{slides.map((slide, index) =>
            <button type="button" key={index} aria-pressed={index === slideIndex} disabled={busy} title={slide.text}
              onClick={() => void perform(() => live?.song ? window.presenter.showLiveSongSlide(index) : window.presenter.showLiveAnnouncementSlide(index))}>
              <strong>{slide.label || `Slide ${index + 1}`}</strong>{slide.text && <span>{slide.text.split('\n')[0]}</span>}</button>)}</div>}
        </div>
        {!order && !loadError && <p className="muted">Loading the service order…</p>}
        {order && !items.length && <div className="service-empty"><h2>Nothing planned yet</h2><p>Add songs, Bible passages, media, announcements and notes in the order you need them.</p></div>}
        <ol className="service-list" aria-label="Service order">{items.map((item, index) => {
          const showing = serviceItemShowing(item, projection, media?.assignments ?? {}), issue = problem(item), current = order?.current === item.id;
          return <li key={item.id} className={`${item.kind === 'note' ? 'is-note' : ''}${current ? ' is-current' : ''}${over === item.id && dragged !== item.id ? ' is-over' : ''}`}
            draggable={!saving} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.id); setDragged(item.id); }}
            onDragOver={(event) => { if (dragged) { event.preventDefault(); setOver(item.id); } }} onDragEnd={() => { setDragged(null); setOver(null); }}
            onDrop={(event) => { event.preventDefault(); if (dragged && dragged !== item.id) move(dragged, index); setDragged(null); setOver(null); }}>
            <span className="service-number" aria-hidden="true">{index + 1}</span>
            <div className="service-name"><small>{serviceKinds[item.kind]}{current && <b>CURRENT</b>}{showing && <b className="is-live">ON SCREEN</b>}</small>
              <strong>{item.title}</strong>
              {item.kind === 'bible' && item.endVerse > item.verse && <small>Starts at verse {item.verse}. Next slide moves through the passage.</small>}
              {issue && <small className="service-issue">{issue}</small>}</div>
            <div className="service-tools">
              {item.kind !== 'note' && <button type="button" className="button button-outline compact" disabled={!running || busy} aria-label={`Show ${item.title} Live`}
                onClick={() => void present(item.id)}>Show</button>}
              <button type="button" className="icon-button" aria-label={`Move ${item.title} up`} disabled={saving || index === 0} onClick={() => move(item.id, index - 1)}>↑</button>
              <button type="button" className="icon-button" aria-label={`Move ${item.title} down`} disabled={saving || index === items.length - 1} onClick={() => move(item.id, index + 1)}>↓</button>
              <button type="button" className="icon-button" aria-label={`Remove ${item.title}`} disabled={saving}
                onClick={() => void save((list) => list.filter((entry) => entry.id !== item.id), `Removed ${item.title}.`)}>×</button>
            </div></li>;
        })}</ol>
      </div>
      <aside className="service-add" aria-label="Add to the service order">
        <h2>Add</h2>
        <div className="service-tabs" role="group" aria-label="What to add">{tabs.map((tab) => <button type="button" key={tab.id} aria-pressed={adding === tab.id}
          onClick={() => { setAdding(tab.id); setQuery(''); }}>{tab.label}</button>)}</div>
        {(adding === 'song' || adding === 'media' || adding === 'announcement') && <input type="search" className="service-search" value={query}
          aria-label={`Search ${tabs.find((tab) => tab.id === adding)?.label.toLowerCase()} to add`} placeholder="Search by name" onChange={(event) => setQuery(event.target.value)} />}
        {adding === 'song' && <>
          <button type="button" className="button button-outline compact" disabled={saving || !songs?.schedule.length} onClick={() => {
            const scheduled = (songs?.schedule ?? []).flatMap((id) => songChoices.filter((song) => song.id === id));
            void add(scheduled.map((song) => ({ kind: 'song', songId: song.id, title: song.title })));
          }}>Add {songs?.schedule.length ?? 0} song(s) from Schedule</button>
          <Choices items={matching(songChoices, (song) => song.search).map((song) => ({ key: song.id, title: song.title, draft: { kind: 'song', songId: song.id, title: song.title } }))} saving={saving} add={add} empty="No matching songs." /></>}
        {adding === 'bible' && (bibles?.ready ? <><BibleFinder pickHint="Enter or click adds the passage." onPick={(found, pair) => {
          if (found.verse === null) { setError('Add a verse number, for example “jn 3 16” or “jn 3 16-18”.'); return; }
          void add([{ kind: 'bible', ...pair, book: found.book, chapter: found.chapter, verse: found.verse, endVerse: found.endVerse ?? found.verse, title: found.primaryReference }]);
        }} /><p className="muted">Type a passage such as “jn 3 16-18”, or words from the verse.</p></> : <p className="muted">Choose both Bibles on the Bible page first.</p>)}
        {adding === 'media' && <Choices items={matching(media?.items ?? [], (item) => item.name.toLocaleLowerCase()).map((item) => ({ key: item.id, title: item.name, draft: { kind: 'media', mediaId: item.id, title: item.name } }))} saving={saving} add={add} empty="No matching media." />}
        {adding === 'shortcut' && <><p className="muted">A shortcut shows whatever media is assigned to it on the day.</p><Choices items={serviceSlots.map((slot) => ({ key: slot, title: serviceLabels[slot], draft: { kind: 'shortcut', slot, title: serviceLabels[slot] } }))} saving={saving} add={add} empty="" /></>}
        {adding === 'announcement' && <Choices items={matching((announcements?.snapshot?.announcements ?? [])
          .filter((post) => !post.visibility.expiresAt || Date.parse(post.visibility.expiresAt) > Date.now())
          .map((post) => ({ id: post.id, title: announcementTitle(post, announcements ? savedAnnouncementDesign(announcements, post.id).language : 'ta'), search: `${post.title.en ?? ''} ${post.title.ta ?? ''}`.toLocaleLowerCase() })), (post) => post.search)
          .map((post) => ({ key: post.id, title: post.title, draft: { kind: 'announcement', postId: post.id, title: post.title } }))} saving={saving} add={add} empty="No current announcements are downloaded." />}
        {adding === 'note' && <form onSubmit={(event) => { event.preventDefault(); if (note.trim()) void add([{ kind: 'note', title: note.trim() }]).then(() => setNote('')); }}>
          <label className="select-label">Reminder for the operator<input type="text" value={note} maxLength={200} placeholder="For example: Children go to class" onChange={(event) => setNote(event.target.value)} /></label>
          <button type="submit" className="button button-outline compact" disabled={saving || !note.trim()}>Add note</button>
          <p className="muted">Notes are never shown on the projector. Next item skips them.</p></form>}
      </aside>
    </div>
  </section>;
}

function Choices({ items, saving, add, empty }: { items: { key: string; title: string; draft: Draft }[]; saving: boolean; add: (drafts: Draft[]) => Promise<void>; empty: string }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  return <><ul className="service-choices">{items.slice(0, 200).map((item) => <li key={item.key}>
    <button type="button" disabled={saving} aria-label={`Add ${item.title}`} onClick={() => void add([item.draft])}><span>{item.title}</span><b aria-hidden="true">+</b></button></li>)}</ul>
    {items.length > 200 && <p className="muted">Showing 200 of {items.length}. Search to narrow the list.</p>}</>;
}
