import { useEffect, useRef, useState } from 'react';
import type { BibleLibrary, BibleLocation, BibleRole, BibleSlide, BibleVerse, ProjectionState, RecentBibleReference, SlideAppearance } from '../shared/display';
import { bibleLibraryChanged } from './Settings';
import { BibleFinder } from './BibleFinder';

const failureMessage = (reason: unknown) => reason instanceof Error ? reason.message : String(reason);

export function BiblePanel({ busy, perform, verseRole, setVerseRole, referenceRole, setReferenceRole, projection, appearance, onManageBibles }: {
  busy: boolean;
  perform: (action: () => Promise<ProjectionState>) => Promise<boolean>;
  verseRole: BibleRole;
  referenceRole: BibleRole;
  projection: ProjectionState | null;
  appearance: SlideAppearance;
  setVerseRole: (role: BibleRole) => void;
  setReferenceRole: (role: BibleRole) => void;
  onManageBibles: () => void;
}) {
  const [library, setLibrary] = useState<BibleLibrary | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [primaryId, setPrimaryId] = useState('');
  const [secondaryId, setSecondaryId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pairRevision, setPairRevision] = useState(0);
  const [book, setBook] = useState(1);
  const [bookQuery, setBookQuery] = useState('');
  const [chapter, setChapter] = useState<number | null>(null);
  const [verseNumber, setVerseNumber] = useState<number | null>(null);
  const [chapters, setChapters] = useState<number[]>([]);
  const [verses, setVerses] = useState<BibleVerse[]>([]);
  const [showSecondary, setShowSecondary] = useState(true);
  const [recent, setRecent] = useState<RecentBibleReference[]>([]);
  const [recentSnapshot, setRecentSnapshot] = useState<RecentBibleReference[] | null>(null);
  const [loadedVerses, setLoadedVerses] = useState<{ book: number; chapter: number } | null>(null);
  const recentBox = useRef<HTMLDivElement>(null);
  const pendingRecent = useRef<BibleLocation | null>(null);
  const pendingNavigation = useRef<{ book: number; chapter: number; verse: number | null } | null>(null);

  useEffect(() => {
    let active = true;
    let receivedUpdate = false;
    const unsubscribe = window.presenter.onRecentBibleReferencesChanged((items) => {
      receivedUpdate = true;
      if (active) setRecent(items);
    });
    window.presenter.getRecentBibleReferences().then((items) => {
      if (active && !receivedUpdate) setRecent(items);
    }).catch((reason: unknown) => {
      if (active) setError(`Could not load recent references: ${failureMessage(reason)}`);
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!recentSnapshot) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !recentBox.current?.contains(event.target)) setRecentSnapshot(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setRecentSnapshot(null); document.getElementById('bible-recent-trigger')?.focus(); }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape); };
  }, [recentSnapshot]);

  function acceptLibrary(next: BibleLibrary) {
    pendingNavigation.current = null;
    if (pendingRecent.current) {
      pendingRecent.current = null;
      setError('Bible settings changed. Select the recent reference again.');
    }
    setLibrary(next);
    setPrimaryId(next.primaryId ?? '');
    setSecondaryId(next.secondaryId ?? '');
    setConfirmed(false);
  }

  useEffect(() => {
    let current = true;
    const reload = (changed: boolean) => {
      window.presenter.getBibleLibrary().then((next) => {
        if (current) { acceptLibrary(next); if (changed) setPairRevision((value) => value + 1); }
      }).catch((reason: unknown) => {
        if (current) setError(`Could not load Bible library: ${failureMessage(reason)}`);
      });
    };
    // Opening or closing Bible settings alone keeps the chapter being read.
    const libraryChanged = () => reload(true);
    reload(false);
    window.addEventListener(bibleLibraryChanged, libraryChanged);
    return () => { current = false; window.removeEventListener(bibleLibraryChanged, libraryChanged); };
  }, [settingsOpen]);

  const primary = library?.editions.find((edition) => edition.id === library.primaryId && !edition.error);
  const secondary = library?.editions.find((edition) => edition.id === library.secondaryId && !edition.error);

  useEffect(() => {
    let current = true;
    setChapters([]);
    setChapter(null);
    setVerses([]);
    setVerseNumber(null);
    if (library?.ready && primary && book <= primary.books.length) {
      window.presenter.getBibleChapters(book).then((items) => {
        if (current) {
          setChapters(items);
          const target = pendingNavigation.current ?? pendingRecent.current;
          if (target?.book === book && !items.includes(target.chapter)) {
            pendingRecent.current = null;
            pendingNavigation.current = null;
            setError('That chapter is unavailable in the current Bibles.');
          }
          setChapter(target?.book === book && items.includes(target.chapter) ? target.chapter : items[0] ?? null);
        }
      }).catch((reason: unknown) => {
        if (current) { pendingRecent.current = null; pendingNavigation.current = null; setError(`Could not load chapters: ${failureMessage(reason)}`); }
      });
    }
    return () => { current = false; };
  }, [book, library?.primaryId, library?.secondaryId, library?.ready, pairRevision]);

  useEffect(() => {
    let current = true;
    setVerses([]);
    setLoadedVerses(null);
    setVerseNumber(null);
    if (library?.ready && chapter !== null) {
      window.presenter.getBibleVerses(book, chapter).then((items) => {
        if (current) { setVerses(items); setLoadedVerses({ book, chapter }); }
      }).catch((reason: unknown) => {
        if (current) { pendingRecent.current = null; pendingNavigation.current = null; setError(`Could not load verses: ${failureMessage(reason)}`); }
      });
    }
    return () => { current = false; };
  }, [book, chapter, library?.primaryId, library?.secondaryId, library?.ready, pairRevision]);

  function select(verse: number | null) {
    setVerseNumber(verse);
    // After the rows for a newly opened chapter are on the page.
    requestAnimationFrame(() => {
      document.querySelector('.book-list [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
      if (verse === null) return;
      document.getElementById(`verse-row-${verse}`)?.scrollIntoView({ block: 'nearest' });
      document.getElementById(`verse-number-${verse}`)?.scrollIntoView({ block: 'nearest' });
    });
  }

  function goTo(target: { book: number; chapter: number; verse: number | null }) {
    pendingRecent.current = null;
    pendingNavigation.current = target;
    setBookQuery('');
    if (book !== target.book) setBook(target.book);
    else if (chapter !== target.chapter) setChapter(target.chapter);
    else if (loadedVerses?.book === target.book && loadedVerses.chapter === target.chapter) {
      pendingNavigation.current = null;
      select(target.verse);
    }
  }
  useEffect(() => window.presenter.onRemoteNavigation((navigation) => {
    if (navigation.kind !== 'bible' || navigation.primaryId !== library?.primaryId || navigation.secondaryId !== library?.secondaryId) return;
    goTo(navigation.location);
  }), [book, chapter, library?.primaryId, library?.secondaryId, loadedVerses]);

  useEffect(() => {
    const target = pendingNavigation.current;
    if (!target || loadedVerses?.book !== target.book || loadedVerses.chapter !== target.chapter ||
        book !== target.book || chapter !== target.chapter) return;
    pendingNavigation.current = null;
    if (target.verse === null || verses.some((item) => item.number === target.verse)) select(target.verse);
    else setError('That verse is unavailable in the current Bibles.');
  }, [loadedVerses, book, chapter, verses]);

  async function saveRoles() {
    setWorking(true);
    setError(null);
    try {
      const next = await window.presenter.setBibleRoles(primaryId, secondaryId, confirmed);
      acceptLibrary(next);
      setPairRevision((revision) => revision + 1);
      setBook(1);
      setSettingsOpen(false);
    } catch (reason) {
      setError(`Could not select Bibles: ${failureMessage(reason)}`);
    } finally { setWorking(false); }
  }

  function selectVerse(verse: BibleVerse, reveal: 'number' | 'text') {
    pendingRecent.current = null;
    pendingNavigation.current = null;
    if (!library?.ready || !primary || !secondary || chapter === null) {
      setError('Choose and confirm both Bibles before presenting a verse.');
      return;
    }
    if ((verseRole !== 'secondary' && !verse.primary) || (verseRole !== 'primary' && !verse.secondary)) {
      setError('This verse is unavailable in a selected output language. Choose another verse or change Verse text in Output settings.');
      return;
    }
    const body = [verseRole !== 'secondary' ? verse.primary : null, verseRole !== 'primary' ? verse.secondary : null].filter(Boolean).join('\n\n');
    const suffix = `${chapter}:${verse.number}`;
    const reference = [
      referenceRole !== 'secondary' ? `${primary.books[book - 1]} ${suffix}` : null,
      referenceRole !== 'primary' ? `${secondary.books[book - 1]} ${suffix}` : null,
    ].filter(Boolean).join(' / ');
    const slide: BibleSlide = { text: body, reference, primaryId: primary.id, secondaryId: secondary.id, appearance, verseRole,
      location: { book, chapter, verse: verse.number },
      translations: {
        primary: { text: verse.primary, reference: `${primary.books[book - 1]} ${suffix}` },
        secondary: { text: verse.secondary, reference: `${secondary.books[book - 1]} ${suffix}` },
      } };
    setVerseNumber(verse.number);
    setError(null);
    void perform(() => window.presenter.showBibleProjection(slide));
    document.getElementById(reveal === 'text' ? `verse-row-${verse.number}` : `verse-number-${verse.number}`)?.scrollIntoView({ block: 'nearest' });
  }

  useEffect(() => {
    const target = pendingRecent.current;
    if (!target || !loadedVerses || loadedVerses.book !== target.book || loadedVerses.chapter !== target.chapter ||
        book !== target.book || chapter !== target.chapter) return;
    pendingRecent.current = null;
    if (projection?.status === 'stopped' || !projection) { setError('Start output before presenting a recent reference.'); return; }
    if (busy) { setError('Presenter is busy. Select the recent reference again.'); return; }
    const verse = verses.find((item) => item.number === target.verse);
    if (!verse) { setError('That verse is unavailable in the current Bibles.'); return; }
    selectVerse(verse, 'number');
  }, [loadedVerses, book, chapter, verses, projection, busy]);

  function presentRecent(item: RecentBibleReference) {
    pendingNavigation.current = null;
    if (!primary || !secondary || !library?.ready) { setError('Choose and confirm both Bibles first.'); return; }
    if (projection?.status === 'stopped' || !projection) { setError('Start output before presenting a recent reference.'); return; }
    if (![primary.id, secondary.id].some((id) => id === item.primaryId || id === item.secondaryId)) {
      setError('This reference belongs to different Bibles. Select it from the current books to confirm its location.');
      return;
    }
    setRecentSnapshot(null);
    setBookQuery('');
    if (book === item.book && chapter === item.chapter && loadedVerses?.book === book && loadedVerses.chapter === chapter) {
      const verse = verses.find((entry) => entry.number === item.verse);
      if (!verse) { setError('That verse is unavailable in the current Bibles.'); return; }
      selectVerse(verse, 'number');
    } else {
      pendingRecent.current = { book: item.book, chapter: item.chapter, verse: item.verse };
      if (book !== item.book) setBook(item.book);
      else setChapter(item.chapter);
    }
  }

  const current = (pair: { primaryId: string; secondaryId: string }) => {
    if (pair.primaryId === library?.primaryId && pair.secondaryId === library.secondaryId) { setError(null); return true; }
    setError('Bible settings changed. Search again.');
    return false;
  };
  const running = projection?.status === 'live' || projection?.status === 'blank';

  const selectedSlide = projection?.pending?.kind === 'bible' ? projection.pending.bible : null;
  const previousBibles = selectedSlide && library &&
    (selectedSlide.primaryId !== library.primaryId || selectedSlide.secondaryId !== library.secondaryId);
  const query = bookQuery.trim().toLocaleLowerCase();
  const books = primary?.books.map((name, index) => ({ name, secondaryName: secondary?.books[index] ?? '', number: index + 1 }))
    .filter((item) => !query || item.name.toLocaleLowerCase().includes(query) || item.secondaryName.toLocaleLowerCase().includes(query)) ?? [];

  return (
    <section className="scripture-workspace" aria-labelledby="bible-title">
      <div className="scripture-heading">
        <div><p className="eyebrow">SCRIPTURE</p><h1 id="bible-title">Bible</h1></div>
        <div className="scripture-actions">
          {library?.ready && <BibleFinder inputId="bible-finder" pickHint="Enter opens it here without changing output."
            againHint={running ? 'Press Enter again to show it Live' : undefined}
            onPick={(found, pair) => { if (current(pair)) goTo(found); }}
            onAgain={running ? (found, pair) => {
              if (found.verse !== null && current(pair)) presentRecent({ book: found.book, chapter: found.chapter, verse: found.verse, ...pair, reference: found.primaryReference });
            } : undefined} />}
          <button type="button" className="theme-control" role="switch" aria-label="Show secondary verses"
            aria-checked={showSecondary} onClick={() => setShowSecondary(!showSecondary)}>
            <span>Secondary verses</span><span className="switch-track" aria-hidden="true"><span /></span>
          </button>
          <button type="button" className="button button-outline" aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen(!settingsOpen)}>Bible settings</button>
        </div>
      </div>
      {error && !settingsOpen && <p className="error bible-message" role="alert">{error}</p>}
      {previousBibles && <p className="warning bible-message">The selected output uses previous Bibles. Select a verse to use the current pair.</p>}
      {!library && !error && <p className="muted">Loading Bible library...</p>}
      {library && !library.ready && <div className="empty-bible">
        <h2>Choose your Bibles</h2>
        <p className="muted">{library.notice} Select available editions or add local Bible files you are authorized to use.</p>
        <button type="button" className="button button-primary" onClick={() => setSettingsOpen(true)}>Open Bible settings</button>
      </div>}

      {library?.ready && primary && secondary && <div className="scripture-columns">
        <section className="scripture-column books-column" aria-label="Books">
          <div className="column-heading"><strong>Books</strong><div className="bible-recent" ref={recentBox}>
            <button type="button" className="bible-recent-trigger" id="bible-recent-trigger"
              aria-expanded={recentSnapshot !== null} onClick={() => setRecentSnapshot(recentSnapshot ? null : recent.slice())}>
              Recent <span>{recent.length}</span>
            </button>
            {recentSnapshot && <div className="bible-recent-popover" role="dialog" aria-label="Recent Bible references">
              <div className="bible-recent-heading"><strong>Recent</strong><button type="button" aria-label="Close recent references"
                onClick={() => { setRecentSnapshot(null); document.getElementById('bible-recent-trigger')?.focus(); }}>×</button></div>
              {JSON.stringify(recentSnapshot) !== JSON.stringify(recent) && <div className="bible-recent-refresh">
                <span>Recent references changed.</span><button type="button" onClick={() => setRecentSnapshot(recent.slice())}>Refresh</button>
              </div>}
              {projection?.status === 'stopped' && <p className="muted">Start output to present a recent reference.</p>}
              <div className="bible-recent-list">{recentSnapshot.length ? recentSnapshot.map((item) => {
                const samePair = [primary.id, secondary.id].some((id) => id === item.primaryId || id === item.secondaryId);
                const primaryName = samePair ? primary.books[item.book - 1] : null;
                const secondaryName = samePair ? secondary.books[item.book - 1] : null;
                const liveLocation = projection?.status === 'live' ? projection.bible?.location : null;
                const isLive = Boolean(liveLocation && liveLocation.book === item.book && liveLocation.chapter === item.chapter &&
                  liveLocation.verse === item.verse && projection?.bible?.primaryId === item.primaryId && projection.bible.secondaryId === item.secondaryId);
                return <button type="button" key={`${item.primaryId}:${item.secondaryId}:${item.book}:${item.chapter}:${item.verse}`}
                  disabled={busy || !samePair || !primaryName || !secondaryName || !projection || projection.status === 'stopped'}
                  onClick={() => presentRecent(item)}>
                  <span>{primaryName ? `${primaryName} ${item.chapter}:${item.verse}` : item.reference}</span>
                  {secondaryName && <small>{secondaryName} {item.chapter}:{item.verse}</small>}
                  {!samePair && <small>Different Bibles · select from Books</small>}{isLive && <small className="bible-recent-live">LIVE</small>}
                </button>;
              }) : <p className="muted">No recent references yet.</p>}</div>
            </div>}
          </div></div>
          <label className="book-search"><span className="screen-reader-only">Search books</span>
            <input type="search" value={bookQuery} placeholder="Search books" onChange={(event) => { pendingRecent.current = null; pendingNavigation.current = null; setBookQuery(event.target.value); }} />
          </label>
          <div className="column-scroll book-list">
            {books.length === 0 && <p className="muted">No matching books.</p>}
            {books.map((item) => <button type="button" key={item.number} aria-pressed={book === item.number}
              onClick={() => { pendingRecent.current = null; pendingNavigation.current = null; setError(null); setBook(item.number); }}>
              <span>{item.name}</span><small>{item.secondaryName}</small>
            </button>)}
          </div>
        </section>
        <section className="scripture-column number-column" aria-label="Chapters">
          <div className="column-heading"><strong>Chapter</strong></div>
          <div className="column-scroll number-list">{chapters.map((number) =>
            <button type="button" key={number} aria-label={`Chapter ${number}`} aria-pressed={chapter === number}
              onClick={() => { pendingRecent.current = null; pendingNavigation.current = null; setError(null); setChapter(number); }}>{number}</button>)}</div>
        </section>
        <section className="scripture-column number-column" aria-label="Verse numbers">
          <div className="column-heading"><strong>Verse</strong></div>
          <div className="column-scroll number-list">{verses.map((verse) =>
            <button type="button" key={verse.number} id={`verse-number-${verse.number}`} aria-label={`Select verse ${verse.number}`}
              aria-pressed={verseNumber === verse.number} disabled={busy}
              onClick={() => selectVerse(verse, 'text')}>{verse.number}</button>)}</div>
        </section>
        <section className="scripture-column text-column" aria-label="Chapter verses">
          <div className="column-heading"><strong>{primary.books[book - 1]} · {chapter}</strong><span>{secondary.books[book - 1]} · {chapter}</span></div>
          <div className="column-scroll verse-list">{verses.map((verse) =>
            <button type="button" key={verse.number} id={`verse-row-${verse.number}`} className="verse-row"
              aria-label={`Present verse ${verse.number}`} aria-pressed={verseNumber === verse.number} disabled={busy}
              onClick={() => selectVerse(verse, 'number')}>
              <span className="verse-index">{verse.number}</span><span className="verse-copy">
                <span>{verse.primary ?? 'Not available in the primary Bible'}</span>
                {showSecondary && <small>{verse.secondary ?? 'Not available in the secondary Bible'}</small>}
              </span>
            </button>)}</div>
        </section>
      </div>}

      {settingsOpen && <aside className="drawer bible-drawer" aria-labelledby="bible-settings-title">
        <div className="drawer-heading"><h2 id="bible-settings-title">Bible settings</h2>
          <button type="button" className="icon-button" aria-label="Close Bible settings" onClick={() => setSettingsOpen(false)}>×</button></div>
        <p className="muted">Changes apply to the next verse selected, not the current Live output.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="text-button" onClick={() => { setSettingsOpen(false); onManageBibles(); }}>Manage Bibles in Settings</button>
        <div className="drawer-section">
          <h3>Output language</h3>
          <label className="select-label">Verse text
            <select value={verseRole} onChange={(event) => {
              const value = event.target.value; if (value === 'primary' || value === 'secondary' || value === 'both') setVerseRole(value);
            }}><option value="primary">Primary only</option><option value="secondary">Secondary only</option><option value="both">Primary + secondary</option></select>
          </label>
          <label className="select-label">Reference
            <select value={referenceRole} onChange={(event) => {
              const value = event.target.value; if (value === 'primary' || value === 'secondary' || value === 'both') setReferenceRole(value);
            }}><option value="primary">Primary only</option><option value="secondary">Secondary only</option><option value="both">Primary + secondary</option></select>
          </label>
        </div>
        <div className="drawer-section">
          <h3>Bible pair</h3>
          <p className="muted">Book names show both Bibles.</p>
          <label className="select-label">Primary Bible
            <select value={primaryId} onChange={(event) => { setPrimaryId(event.target.value); setConfirmed(false); }}>
              <option value="">Choose primary</option>
              {library?.editions.map((edition) => <option key={edition.id} value={edition.id} disabled={!!edition.error}>{edition.language} · {edition.title}</option>)}
            </select>
          </label>
          <label className="select-label">Secondary Bible
            <select value={secondaryId} onChange={(event) => { setSecondaryId(event.target.value); setConfirmed(false); }}>
              <option value="">Choose secondary</option>
              {library?.editions.map((edition) => <option key={edition.id} value={edition.id} disabled={!!edition.error}>{edition.language} · {edition.title}</option>)}
            </select>
          </label>
          {(primaryId !== (library?.primaryId ?? '') || secondaryId !== (library?.secondaryId ?? '') || !library?.ready) && <>
          {primaryId && primaryId === secondaryId && <p className="warning">Choose two different Bibles.</p>}
          <label className="confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I have verified that these Bibles use the same book order and corresponding verse meanings.</span></label>
          <p className="muted">The app checks reference numbers, but matching numbers alone cannot verify translation or book order.</p>
          <button type="button" className="button button-primary" disabled={working || !primaryId || !secondaryId || primaryId === secondaryId || !confirmed}
            onClick={() => void saveRoles()}>{working ? 'Checking...' : 'Save Bibles'}</button>
          </>}
        </div>
      </aside>}
    </section>
  );
}
