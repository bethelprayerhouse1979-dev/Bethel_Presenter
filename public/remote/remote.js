(() => {
  const get = (id) => document.getElementById(id);
  let busy = false;
  let wasPending = false;
  let approved = false;
  let bible = null;
  let selectedBook = null;
  let selectedChapter = null;
  let currentVerses = [];
  let schedule = null;
  let bookRequest = 0;
  let chapterRequest = 0;
  let scheduleRequest = 0;
  let songRequest = 0;
  let latestRecent = [];
  let recentSnapshot = null;
  let role = null;
  let outputStatus = 'stopped';
  let previewSelection = null;
  let liveContent = null;
  let selectedSong = null;
  let sending = false;
  let blanking = false;
  let service = null;
  let serviceRequest = 0;

  function button(label, selected, action, secondary) {
    const item = document.createElement('button');
    item.type = 'button';
    item.textContent = label;
    item.setAttribute('aria-pressed', String(selected));
    if (secondary) { const extra = document.createElement('small'); extra.textContent = secondary; item.append(extra); }
    item.addEventListener('click', action);
    return item;
  }

  function errorMessage(error) {
    get('browse-error').textContent = error instanceof Error ? error.message : 'Could not load content.';
  }

  async function loadBible() {
    const request = ++bookRequest;
    chapterRequest += 1;
    bible = null; selectedBook = null; selectedChapter = null; currentVerses = [];
    get('books').replaceChildren(); get('chapters').replaceChildren(); get('verses').replaceChildren(); clearPreview();
    updateRecentAvailability();
    try {
      const data = await fetchJson('/remote/api/bible');
      if (request !== bookRequest) return;
      bible = data;
      updateRecentAvailability();
      selectedBook = null; selectedChapter = null; currentVerses = [];
      get('books').replaceChildren(...data.books.map((book) => button(book.primary, false, () => { void selectBook(book); }, book.secondary)));
      get('chapters').replaceChildren(); get('verses').replaceChildren();
      clearPreview();
      get('browse-error').textContent = '';
    } catch (error) { if (request === bookRequest) errorMessage(error); }
  }

  function bibleQuery(extra) {
    return new URLSearchParams({ ...extra, primary: bible.primaryId, secondary: bible.secondaryId }).toString();
  }

  function clearPreview() {
    previewSelection = null;
    ['preview-reference', 'preview-primary', 'preview-secondary'].forEach((id) => { get(id).textContent = ''; });
    updateLiveHighlights();
    updateActionAvailability();
  }

  async function selectBook(book) {
    if (!bible) return;
    const request = ++chapterRequest;
    selectedBook = book; selectedChapter = null; currentVerses = [];
    get('chapters').replaceChildren(); get('verses').replaceChildren(); clearPreview();
    get('books').replaceChildren(...bible.books.map((entry) => button(entry.primary, entry.number === book.number, () => { void selectBook(entry); }, entry.secondary)));
    try {
      const data = await fetchJson(`/remote/api/chapters?${bibleQuery({ book: book.number })}`);
      if (request !== chapterRequest) return false;
      get('chapters').replaceChildren(...data.items.map((number) => button(String(number), false, () => { void selectChapter(number); })));
      get('browse-error').textContent = '';
      return true;
    } catch (error) { if (request === chapterRequest) errorMessage(error); return false; }
  }

  async function selectChapter(chapter) {
    if (!bible || !selectedBook) return;
    const request = ++chapterRequest;
    selectedChapter = chapter; currentVerses = [];
    get('verses').replaceChildren(); clearPreview();
    for (const item of get('chapters').children) item.setAttribute('aria-pressed', String(item.textContent === String(chapter)));
    try {
      const data = await fetchJson(`/remote/api/verses?${bibleQuery({ book: selectedBook.number, chapter })}`);
      if (request !== chapterRequest) return false;
      currentVerses = data.items;
      renderVerseNumbers(null);
      get('browse-error').textContent = '';
      return true;
    } catch (error) { if (request === chapterRequest) errorMessage(error); return false; }
  }

  function previewVerse(verse) {
    previewSelection = { kind: 'bible', book: selectedBook.number, chapter: selectedChapter, verse: verse.number,
      primaryId: bible.primaryId, secondaryId: bible.secondaryId };
    renderVerseNumbers(verse.number);
    get('preview-reference').textContent = `${selectedBook.primary} ${selectedChapter}:${verse.number} / ${selectedBook.secondary} ${selectedChapter}:${verse.number}`;
    get('preview-primary').textContent = verse.primary || 'Not available in the primary Bible';
    get('preview-secondary').textContent = verse.secondary || 'Not available in the secondary Bible';
    updateLiveHighlights();
    updateActionAvailability();
  }

  function updateLiveHighlights() {
    updateServiceHighlights();
    const liveBible = liveContent?.bible;
    const verse = currentVerses.find((item) => item.number === previewSelection?.verse);
    const location = liveBible?.location;
    const matchesBible = previewSelection?.kind === 'bible' && location &&
      location.book === previewSelection.book && location.chapter === previewSelection.chapter &&
      location.verse === previewSelection.verse && liveBible.primaryId === previewSelection.primaryId &&
      liveBible.secondaryId === previewSelection.secondaryId && verse &&
      liveBible.translations?.primary.text === verse.primary && liveBible.translations?.secondary.text === verse.secondary;
    get('preview').classList.toggle('is-live', Boolean(matchesBible));
    get('preview-label').textContent = matchesBible ? 'LIVE · TAP TO GO LIVE' : 'PREVIEW · TAP TO GO LIVE';
    for (const item of get('schedule').children) {
      const live = Boolean(liveContent?.song && item.dataset.songId === liveContent.song.id);
      item.classList.toggle('is-live', live);
      item.title = live ? 'Currently Live' : '';
    }
    for (const item of get('slides').children) {
      const index = Number(item.dataset.slideIndex);
      const slide = selectedSong?.slides[index];
      const live = Boolean(liveContent?.song && selectedSong?.id === liveContent.song.id &&
        index === liveContent.song.index && slide?.text === liveContent.song.text && slide?.label === liveContent.song.label);
      item.classList.toggle('is-live', live);
      item.title = live ? 'Currently Live' : '';
    }
  }

  function updateServiceHighlights() {
    const state = liveContent?.service;
    for (const item of get('service-items').children) {
      item.classList.toggle('is-current', state?.current === item.dataset.itemId);
      item.classList.toggle('is-live', Boolean(state?.showing.includes(item.dataset.itemId)));
    }
    for (const item of get('service-shortcuts').children) {
      const live = Boolean(liveContent?.shortcut?.includes(item.dataset.slot));
      item.classList.toggle('is-live', live);
      item.setAttribute('aria-pressed', String(live));
    }
  }

  function updateActionAvailability() {
    const disabled = role !== 'control' || outputStatus === 'stopped' || sending;
    get('preview').disabled = disabled || !previewSelection;
    for (const item of get('slides').children) item.disabled = disabled;
    // Each button follows what the laptop last reported, so nothing is offered that it would refuse.
    const order = liveContent?.service;
    get('control-bar').hidden = role !== 'control';
    get('step-back').disabled = get('step-next').disabled = disabled || !liveContent?.canStep;
    get('blank').textContent = outputStatus === 'blank' ? 'Show' : 'Blank';
    get('blank').disabled = role !== 'control' || blanking || (outputStatus !== 'live' && !liveContent?.canShow);
    get('next-item').disabled = disabled || !order?.next;
    get('next-item-title').textContent = order?.next ? serviceTitle(order.next) : 'End of order';
    for (const item of document.querySelectorAll('#service-items button, #service-shortcuts button')) {
      item.disabled = disabled || item.dataset.unavailable === 'true';
    }
  }

  function serviceTitle(id) { return service?.items.find((item) => item.id === id)?.title ?? 'Next'; }

  // Blank does not wait for a slide that is still being confirmed.
  async function sendBlank() {
    if (blanking || role !== 'control') return;
    blanking = true;
    updateActionAvailability();
    const action = outputStatus === 'blank' ? 'show' : 'blank';
    try {
      const response = await fetch('/remote/api/present', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'output', action }), signal: AbortSignal.timeout(8000) });
      const result = await response.json();
      get('command-status').textContent = !response.ok ? result.error || 'Presenter rejected the request.' : action === 'blank' ? 'Output blanked.' : 'Output shown.';
      await refresh();
    } catch { get('command-status').textContent = 'The outcome is unknown. Check the laptop and outputs before trying again.'; }
    finally { blanking = false; updateActionAvailability(); }
  }

  async function sendLive(command) {
    if (sending || role !== 'control' || outputStatus === 'stopped') return;
    sending = true;
    updateActionAvailability();
    get('command-status').textContent = 'Sending to Presenter...';
    const abort = new AbortController();
    // Longer than the laptop's own limits, so its answer is not cut off.
    const timer = setTimeout(() => abort.abort(), command.kind === 'service' ? 20000 : 12000);
    try {
      let response;
      try {
        response = await fetch('/remote/api/present', { method: 'POST', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: abort.signal });
      } catch {
        get('command-status').textContent = 'Connection lost. The outcome is unknown; check the laptop before trying again.';
        return;
      }
      const result = await response.json();
      if (!response.ok) get('command-status').textContent = result.error || 'Presenter rejected the request.';
      else if (result.result === 'confirmed') get('command-status').textContent = 'Output renderer confirmed the slide. Check OBS or the projector.';
      else if (result.result === 'sent') get('command-status').textContent = 'Sent to output. Check OBS or the projector.';
      else get('command-status').textContent = 'The outcome is unconfirmed. Check the laptop and outputs before trying again.';
      await refresh();
    } catch {
      get('command-status').textContent = 'The outcome is unknown. Check the laptop and outputs before trying again.';
    } finally { clearTimeout(timer); sending = false; updateActionAvailability(); }
  }

  function renderVerseNumbers(selected) {
    get('verses').replaceChildren(...currentVerses.map((verse) => button(String(verse.number), verse.number === selected, () => previewVerse(verse))));
  }

  function renderRecent() {
    if (!recentSnapshot) return;
    get('recent-changed').hidden = JSON.stringify(recentSnapshot) === JSON.stringify(latestRecent);
    get('recent-list').replaceChildren(...recentSnapshot.map((reference) => {
      return button(reference.reference, false, () => { void previewRecent(reference); });
    }));
    if (!recentSnapshot.length) get('recent-list').textContent = 'No recent references yet.';
    updateRecentAvailability();
  }

  function updateRecentAvailability() {
    if (!recentSnapshot) return;
    [...get('recent-list').children].forEach((item, index) => {
      const reference = recentSnapshot[index];
      const compatible = bible && [bible.primaryId, bible.secondaryId].some((id) => id === reference.primaryId || id === reference.secondaryId);
      item.disabled = !compatible;
      item.title = compatible ? '' : 'Select the reference from the current books.';
    });
  }

  async function previewRecent(reference) {
    if (!bible || ![bible.primaryId, bible.secondaryId].some((id) => id === reference.primaryId || id === reference.secondaryId)) return;
    if (role === 'control' && outputStatus !== 'stopped') {
      await sendLive({ kind: 'bible', book: reference.book, chapter: reference.chapter, verse: reference.verse,
        primaryId: bible.primaryId, secondaryId: bible.secondaryId });
      return;
    }
    if (!await openVerse(reference)) return;
    recentSnapshot = null;
    get('recent-panel').hidden = true;
    get('show-recent').setAttribute('aria-expanded', 'false');
  }

  // Opens a place in the picker as a preview. Nothing is sent to the output.
  async function openVerse(reference) {
    const book = bible?.books.find((item) => item.number === reference.book);
    if (!book) { errorMessage(new Error('That book is unavailable in the current Bibles.')); return false; }
    if (!await selectBook(book)) return false;
    if (![...get('chapters').children].some((item) => item.textContent === String(reference.chapter))) {
      errorMessage(new Error('That chapter is unavailable in the current Bibles.')); return false;
    }
    if (!await selectChapter(reference.chapter)) return false;
    if (reference.verse !== null) {
      const verse = currentVerses.find((item) => item.number === reference.verse);
      if (!verse) { errorMessage(new Error('That verse is unavailable in the current Bibles.')); return false; }
      previewVerse(verse);
    }
    for (const id of ['books', 'chapters', 'verses']) get(id).querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    return true;
  }

  // Searches while typing. Only the newest answer is shown.
  function liveSearch(name, url, render) {
    const box = get(`${name}-find`), list = get(`${name}-found`), note = get(`${name}-find-note`);
    let timer = 0, request = 0;
    const clear = () => { request += 1; clearTimeout(timer); list.hidden = true; note.hidden = true; list.replaceChildren(); };
    box.addEventListener('input', () => {
      clear();
      const query = box.value.trim(), current = request;
      if (!query) return;
      timer = setTimeout(async () => {
        try {
          const data = await fetchJson(`${url}?${new URLSearchParams({ q: query })}`);
          if (current !== request) return;
          const { items, message } = render(data);
          list.replaceChildren(...items);
          list.hidden = !items.length;
          note.textContent = message; note.hidden = !message;
        } catch (error) {
          if (current === request) { note.textContent = error instanceof Error ? error.message : 'Search failed.'; note.hidden = false; }
        }
      }, 300);
    });
    return () => { box.value = ''; clear(); };
  }
  const clearBibleFind = liveSearch('bible', '/remote/api/find', (data) => ({
    items: [...data.references, ...data.matches].map((found) => {
      const item = button(found.primaryReference, false, () => {
        if (!bible || bible.primaryId !== data.primaryId || bible.secondaryId !== data.secondaryId) { errorMessage(new Error('The selected Bibles changed. Reload the books.')); return; }
        clearBibleFind();
        void openVerse(found);
      }, found.verse === null ? 'Open this chapter' : found.primary || found.secondary);
      item.removeAttribute('aria-pressed');
      return item;
    }),
    message: data.message || (data.total > data.matches.length ? `Showing ${data.matches.length} of ${data.total} verses. Add a word to narrow it.` : ''),
  }));
  const clearSongFind = liveSearch('song', '/remote/api/songs', (data) => ({
    items: data.songs.map((song) => {
      const item = button(song.title, false, () => { clearSongFind(); void selectSong(song, data.generation); }, song.inLyrics ? 'Words found in the lyrics' : '');
      item.removeAttribute('aria-pressed');
      return item;
    }),
    message: !data.total ? 'No matching songs.' : data.total > data.songs.length ? `Showing ${data.songs.length} of ${data.total} songs. Add a word to narrow it.` : '',
  }));

  async function loadService() {
    const request = ++serviceRequest;
    try {
      const data = await fetchJson('/remote/api/service');
      if (request !== serviceRequest) return;
      service = data;
      get('service-items').replaceChildren(...data.items.map((entry) => {
        const item = document.createElement(entry.kind === 'note' ? 'p' : 'button');
        if (entry.kind !== 'note') { item.type = 'button'; item.addEventListener('click', () => { void sendLive({ kind: 'service', id: entry.id }); }); }
        item.className = 'service-item';
        item.dataset.itemId = entry.id;
        const label = document.createElement('small'); label.textContent = entry.label.toUpperCase();
        const title = document.createElement('span'); title.textContent = entry.title;
        item.append(label, title);
        return item;
      }));
      if (!data.items.length) get('service-items').textContent = 'The service order is empty. Add items on the laptop.';
      get('service-shortcuts').replaceChildren(...data.shortcuts.map((entry) => {
        const item = button(entry.label, false, () => { void sendLive({ kind: 'shortcut', slot: entry.slot }); });
        item.dataset.slot = entry.slot;
        item.dataset.unavailable = String(!entry.assigned);
        if (!entry.assigned) item.title = 'No media assigned';
        return item;
      }));
      updateLiveHighlights();
      updateActionAvailability();
    } catch (error) { if (request === serviceRequest) errorMessage(error); }
  }

  async function loadSchedule() {
    const request = ++scheduleRequest;
    songRequest += 1;
    schedule = null;
    selectedSong = null;
    get('schedule').replaceChildren(); get('slides').replaceChildren();
    get('song-title').textContent = 'Choose a song';
    try {
      const next = await fetchJson('/remote/api/schedule');
      if (request !== scheduleRequest) return;
      schedule = next;
      get('schedule').replaceChildren(...schedule.songs.map((song) => {
        const item = button(song.title, false, () => { void selectSong(song, next.generation); });
        item.dataset.songId = song.id;
        return item;
      }));
      if (!schedule.songs.length) get('schedule').textContent = 'Schedule is empty.';
      updateLiveHighlights();
      get('browse-error').textContent = '';
    } catch (error) { if (request === scheduleRequest) errorMessage(error); }
  }

  async function selectSong(song, generation) {
    const request = ++songRequest;
    try {
      const query = new URLSearchParams({ id: song.id, generation });
      const data = await fetchJson(`/remote/api/song?${query}`);
      if (request !== songRequest) return;
      selectedSong = data;
      for (const item of get('schedule').children) item.setAttribute('aria-pressed', String(item.dataset.songId === data.id));
      get('song-title').textContent = data.title;
      const slides = data.slides.map((slide, index) => {
        const card = document.createElement('button'); card.type = 'button'; card.className = 'slide';
        card.dataset.slideIndex = String(index);
        const title = document.createElement('strong'); title.textContent = slide.label;
        const text = document.createElement('p'); text.textContent = slide.text;
        card.append(title, text);
        card.addEventListener('click', () => { void sendLive({ kind: 'song', id: data.id, generation: data.generation, index }); });
        return card;
      });
      get('slides').replaceChildren(...slides);
      updateLiveHighlights();
      updateActionAvailability();
      if (get('schedule-panel').open) get('schedule-panel').close();
      get('browse-error').textContent = '';
    } catch (error) { if (request === songRequest) errorMessage(error); }
  }

  function show(id) {
    ['pairing', 'waiting', 'approved'].forEach((name) => { get(name).hidden = name !== id; });
  }

  function invalidateBrowse() {
    if (get('schedule-panel').open) get('schedule-panel').close();
    bookRequest += 1; chapterRequest += 1; scheduleRequest += 1; songRequest += 1;
    bible = null; schedule = null; selectedSong = null; liveContent = null; selectedBook = null; selectedChapter = null; currentVerses = [];
    latestRecent = []; recentSnapshot = null;
    get('books').replaceChildren(); get('chapters').replaceChildren(); get('verses').replaceChildren();
    get('schedule').replaceChildren(); get('slides').replaceChildren();
    get('song-title').textContent = 'Choose a song';
    service = null; serviceRequest += 1;
    get('service-items').replaceChildren(); get('service-shortcuts').replaceChildren();
    clearBibleFind(); clearSongFind();
    get('recent-panel').hidden = true; get('show-recent').setAttribute('aria-expanded', 'false');
    clearPreview();
  }

  async function fetchJson(url, options) {
    const response = await fetch(url, { cache: 'no-store', ...options });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The request failed.');
    return result;
  }

  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const session = await fetchJson('/remote/api/session');
      get('connection').textContent = 'CONNECTED';
      if (session.state === 'approved') {
        if (window.location.hash === '#stage') { window.location.replace('/stageview'); return; }
        wasPending = false;
        const live = await fetchJson('/remote/api/live');
        liveContent = live;
        role = session.role;
        outputStatus = live.status;
        updateActionAvailability();
        updateLiveHighlights();
        latestRecent = live.recent;
        if (recentSnapshot) get('recent-changed').hidden = JSON.stringify(recentSnapshot) === JSON.stringify(latestRecent);
        show('approved');
        if (!approved) {
          approved = true;
          void loadBible();
          if (!get('songs-pane').hidden) void loadSchedule();
        }
        if (service?.revision !== live.service.revision) void loadService();
        get('role').textContent = session.role === 'control' ? 'Approved for control' : 'Approved for viewing';
        get('output-status').textContent = live.status === 'live' ? 'LIVE' : live.status === 'blank' ? 'BLANK' : 'STOPPED';
        get('message').textContent = '';
      } else if (session.state === 'pending') {
        role = null;
        if (approved) invalidateBrowse();
        approved = false;
        wasPending = true;
        show('waiting');
        get('message').textContent = '';
      } else {
        role = null;
        const wasApproved = approved;
        if (approved) invalidateBrowse();
        approved = false;
        show('pairing');
        if (wasPending || wasApproved) get('message').textContent = 'Access was declined, revoked, expired or the code changed. Request access again.';
        wasPending = false;
      }
    } catch {
      role = null;
      outputStatus = 'stopped';
      if (approved) invalidateBrowse();
      approved = false;
      updateActionAvailability();
      get('connection').textContent = 'DISCONNECTED';
      get('approved').hidden = true;
      get('message').textContent = 'Connection lost. The output state is unknown.';
    } finally { busy = false; }
  }

  get('connect-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    get('connect').disabled = true;
    try {
      await fetchJson('/remote/api/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: get('device-name').value, code: get('remote-code').value }),
      });
      get('remote-code').value = '';
      wasPending = true;
      show('waiting');
      get('message').textContent = '';
      await refresh();
    } catch (error) {
      get('remote-code').value = '';
      get('message').textContent = error instanceof Error ? error.message : 'Could not request access.';
    } finally { get('connect').disabled = false; }
  });
  get('reload-bible').addEventListener('click', () => { void loadBible(); });
  get('link-chat').addEventListener('click', async () => {
    get('link-chat').disabled = true;
    try {
      await fetchJson('/remote/api/link-chat', { method: 'POST' });
      get('link-chat-status').textContent = 'Remote and Chat are linked on this browser.';
    } catch (error) {
      get('link-chat-status').textContent = error instanceof Error ? error.message : 'Could not link this browser.';
    } finally { get('link-chat').disabled = false; }
  });
  get('preview').addEventListener('click', () => { if (previewSelection) void sendLive(previewSelection); });
  get('show-recent').addEventListener('click', () => {
    recentSnapshot = recentSnapshot ? null : latestRecent.slice();
    get('recent-panel').hidden = !recentSnapshot;
    get('show-recent').setAttribute('aria-expanded', String(Boolean(recentSnapshot)));
    renderRecent();
  });
  get('reload-recent').addEventListener('click', () => { recentSnapshot = latestRecent.slice(); renderRecent(); });
  get('reload-schedule').addEventListener('click', () => { void loadSchedule(); });
  get('show-schedule').addEventListener('click', () => { if (!get('schedule-panel').open) get('schedule-panel').showModal(); });
  get('close-schedule').addEventListener('click', () => { get('schedule-panel').close(); });
  function openTab(name) {
    for (const tab of ['bible', 'songs', 'service']) {
      get(`${tab}-pane`).hidden = tab !== name;
      get(`${tab}-tab`).setAttribute('aria-pressed', String(tab === name));
    }
    get('browse-error').textContent = '';
  }
  get('bible-tab').addEventListener('click', () => { openTab('bible'); });
  get('songs-tab').addEventListener('click', () => { openTab('songs'); void loadSchedule(); });
  // Reloaded on opening, because shortcut media can change without changing the order.
  get('service-tab').addEventListener('click', () => { openTab('service'); void loadService(); });
  get('reload-service').addEventListener('click', () => { void loadService(); });
  get('step-back').addEventListener('click', () => { void sendLive({ kind: 'step', direction: -1 }); });
  get('step-next').addEventListener('click', () => { void sendLive({ kind: 'step', direction: 1 }); });
  get('blank').addEventListener('click', () => { void sendBlank(); });
  // The item is named, not "whatever is next", so two quick taps cannot skip one.
  get('next-item').addEventListener('click', () => { const id = liveContent?.service?.next; if (id) void sendLive({ kind: 'service', id }); });
  void refresh();
  setInterval(() => { void refresh(); }, 2000);
})();
