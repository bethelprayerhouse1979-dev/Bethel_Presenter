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
  const chat = { session: '', last: 0, read: 0, epoch: 0, loading: false, again: false, sending: false };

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

  function updateActionAvailability() {
    const disabled = role !== 'control' || outputStatus === 'stopped' || sending;
    get('preview').disabled = disabled || !previewSelection;
    for (const item of get('slides').children) item.disabled = disabled;
  }

  async function sendLive(command) {
    if (sending || role !== 'control' || outputStatus === 'stopped') return;
    sending = true;
    updateActionAvailability();
    get('command-status').textContent = 'Sending to Presenter...';
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 12000);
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
    const book = bible.books.find((item) => item.number === reference.book);
    if (!book) { errorMessage(new Error('That book is unavailable in the current Bibles.')); return; }
    if (!await selectBook(book)) return;
    if (![...get('chapters').children].some((item) => item.textContent === String(reference.chapter))) {
      errorMessage(new Error('That chapter is unavailable in the current Bibles.')); return;
    }
    if (!await selectChapter(reference.chapter)) return;
    const verse = currentVerses.find((item) => item.number === reference.verse);
    if (!verse) { errorMessage(new Error('That verse is unavailable in the current Bibles.')); return; }
    previewVerse(verse);
    recentSnapshot = null;
    get('recent-panel').hidden = true;
    get('show-recent').setAttribute('aria-expanded', 'false');
  }

  async function loadSchedule() {
    const request = ++scheduleRequest;
    songRequest += 1;
    schedule = null;
    selectedSong = null;
    get('schedule').replaceChildren(); get('slides').replaceChildren();
    get('song-title').textContent = 'Choose a scheduled song';
    try {
      const next = await fetchJson('/remote/api/schedule');
      if (request !== scheduleRequest) return;
      schedule = next;
      get('schedule').replaceChildren(...schedule.songs.map((song) => {
        const item = button(song.title, false, () => { void selectSong(song); });
        item.dataset.songId = song.id;
        return item;
      }));
      if (!schedule.songs.length) get('schedule').textContent = 'Schedule is empty.';
      updateLiveHighlights();
      get('browse-error').textContent = '';
    } catch (error) { if (request === scheduleRequest) errorMessage(error); }
  }

  async function selectSong(song) {
    if (!schedule) return;
    const request = ++songRequest;
    try {
      const query = new URLSearchParams({ id: song.id, generation: schedule.generation });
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
      get('schedule-panel').close();
      get('browse-error').textContent = '';
    } catch (error) { if (request === songRequest) errorMessage(error); }
  }

  function readMark() {
    try {
      const saved = JSON.parse(localStorage.getItem('presenter-chat-read') || '{}');
      return saved.session === chat.session && Number.isSafeInteger(saved.id) ? saved.id : 0;
    } catch { return 0; }
  }

  function markRead() {
    chat.read = chat.last;
    try { localStorage.setItem('presenter-chat-read', JSON.stringify({ session: chat.session, id: chat.read })); } catch { /* Unread marks are optional. */ }
    showUnread();
  }

  function showUnread() {
    const unread = [...get('chat-messages').children].filter((item) => item.dataset.mine === 'false' && Number(item.dataset.id) > chat.read);
    const latest = unread[unread.length - 1];
    get('open-chat').textContent = unread.length ? `Chat · ${unread.length}` : 'Chat';
    get('open-chat').classList.toggle('has-unread', unread.length > 0);
    get('chat-notice').hidden = !latest || get('chat-panel').open;
    const notice = latest ? `${latest.dataset.name}: ${latest.querySelector('p').textContent}` : '';
    if (get('chat-notice').textContent !== notice) get('chat-notice').textContent = notice;
  }

  function resetChat() {
    if (get('chat-panel').open) get('chat-panel').close();
    Object.assign(chat, { session: '', last: 0, read: 0, epoch: chat.epoch + 1 });
    get('chat-messages').replaceChildren(); get('chat-text').value = ''; get('chat-status').textContent = '';
    showUnread();
  }

  function chatMessage(message) {
    const item = document.createElement('li');
    item.dataset.id = String(message.id); item.dataset.mine = String(message.mine); item.dataset.name = message.name;
    if (message.mine) item.className = 'is-mine';
    const label = document.createElement('small');
    label.textContent = `${message.mine ? 'You' : message.name} · ${new Date(message.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    const text = document.createElement('p'); text.textContent = message.text;
    item.append(label, text);
    return item;
  }

  async function loadChat() {
    if (chat.loading) { chat.again = true; return; }
    chat.loading = true;
    const epoch = chat.epoch;
    try {
      do {
        chat.again = false;
        const query = new URLSearchParams({ session: chat.session, after: chat.last });
        const data = await fetchJson(`/remote/api/chat?${query}`);
        if (epoch !== chat.epoch) return;
        const list = get('chat-messages');
        if (data.session !== chat.session) {
          chat.session = data.session; chat.last = 0; chat.read = readMark();
          list.replaceChildren();
        }
        if (!data.messages.length) { showUnread(); continue; }
        list.append(...data.messages.map(chatMessage));
        while (list.children.length > 200) list.firstChild.remove();
        chat.last = data.messages[data.messages.length - 1].id;
        if (get('chat-panel').open) { list.scrollTop = list.scrollHeight; markRead(); } else showUnread();
      } while (chat.again);
    } catch { /* The next refresh tries again and reports a lost connection. */ }
    finally { chat.loading = false; }
  }

  async function sendChat(text, typed) {
    if (chat.sending || !text.trim()) return;
    chat.sending = true;
    get('chat-status').textContent = '';
    try {
      await fetchJson('/remote/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      if (typed && get('chat-text').value === text) get('chat-text').value = '';
      await loadChat();
    } catch (error) {
      get('chat-status').textContent = error instanceof TypeError ? 'Not confirmed. Check the connection, then look for your message above before sending again.'
        : error instanceof Error ? error.message : 'The message was not sent.';
    } finally { chat.sending = false; }
  }

  function openChat() {
    if (!get('chat-panel').open) get('chat-panel').showModal();
    get('chat-messages').scrollTop = get('chat-messages').scrollHeight;
    markRead();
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
    get('song-title').textContent = 'Choose a scheduled song';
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
        // A stage screen comes here only to be approved, then goes back.
        if (location.hash === '#stage') { location.replace('/stageview'); return; }
        if (!approved) {
          approved = true;
          void loadBible();
          if (!get('songs-pane').hidden) void loadSchedule();
        }
        get('role').textContent = session.role === 'control' ? 'Approved for control' : 'Approved for viewing';
        get('output-status').textContent = live.status === 'live' ? 'LIVE' : live.status === 'blank' ? 'BLANK' : 'STOPPED';
        get('message').textContent = '';
        void loadChat();
      } else if (session.state === 'pending') {
        role = null;
        resetChat();
        if (approved) invalidateBrowse();
        approved = false;
        wasPending = true;
        show('waiting');
        get('message').textContent = '';
      } else {
        role = null;
        resetChat();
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
      if (get('chat-panel').open) get('chat-panel').close();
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
  get('open-chat').addEventListener('click', openChat);
  get('chat-notice').addEventListener('click', openChat);
  get('close-chat').addEventListener('click', () => { get('chat-panel').close(); });
  get('chat-form').addEventListener('submit', (event) => { event.preventDefault(); void sendChat(get('chat-text').value, true); });
  get('chat-quick').append(...['Ready', 'Next slide please', 'Go back one', 'Please wait', 'Thank you'].map((text) => {
    const item = document.createElement('button'); item.type = 'button'; item.textContent = text;
    item.addEventListener('click', () => { void sendChat(text, false); });
    return item;
  }));
  get('bible-tab').addEventListener('click', () => {
    get('bible-pane').hidden = false; get('songs-pane').hidden = true;
    get('bible-tab').setAttribute('aria-pressed', 'true'); get('songs-tab').setAttribute('aria-pressed', 'false');
    get('browse-error').textContent = '';
  });
  get('songs-tab').addEventListener('click', () => {
    get('bible-pane').hidden = true; get('songs-pane').hidden = false;
    get('bible-tab').setAttribute('aria-pressed', 'false'); get('songs-tab').setAttribute('aria-pressed', 'true');
    get('browse-error').textContent = '';
    void loadSchedule();
  });
  void refresh();
  setInterval(() => { void refresh(); }, 2000);
})();
