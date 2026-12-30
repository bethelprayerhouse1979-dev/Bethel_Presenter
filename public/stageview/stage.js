(() => {
  // One page for both places: a screen window in Presenter, and /stageview on a phone, tablet or TV.
  const get = (id) => document.getElementById(id);
  const screenApi = window.presenter && window.presenter.getStageView ? window.presenter : null;
  let view = null;
  let revision = '';
  let clockOffset = 0;
  let received = false;

  function timerText(timer, now) {
    const elapsed = timer.elapsed + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt));
    const value = timer.mode === 'down' ? Math.ceil((timer.seconds * 1000 - elapsed) / 1000) : Math.floor(elapsed / 1000);
    const total = Math.abs(value);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    return `${value < 0 ? '-' : ''}${hours ? `${hours}:${String(minutes).padStart(2, '0')}` : minutes}:${String(total % 60).padStart(2, '0')}`;
  }

  function tick() {
    if (!view || !view.enabled) return;
    const text = timerText(view.timer, Date.now() + clockOffset);
    if (get('timer').textContent !== text) get('timer').textContent = text;
    get('timer').classList.toggle('is-over', text[0] === '-');
  }

  // Largest text that fits its area, so words stay readable from the platform.
  function fit(area, largest) {
    const text = area.querySelector('p');
    if (!area.clientHeight || !text.textContent) return;
    let low = 8;
    let high = Math.max(8, Math.floor(window.innerHeight * largest));
    let best = low;
    while (low <= high) {
      const size = Math.floor((low + high) / 2);
      text.style.fontSize = `${size}px`;
      if (area.scrollHeight <= area.clientHeight && text.scrollWidth <= area.clientWidth) { best = size; low = size + 1; } else high = size - 1;
    }
    text.style.fontSize = `${best}px`;
  }

  function fitAll() {
    if (get('stage').hidden || !view) return;
    fit(get('live'), 0.13);
    fit(get('next'), view.next && view.next.kind === 'stanza' ? 0.065 : 0.07);
    fit(get('message'), get('stage').dataset.message === 'full' ? 0.2 : 0.09);
  }

  function status(text, connect) {
    get('stage').hidden = true;
    get('status').hidden = false;
    get('status-text').textContent = text;
    get('connect').hidden = !connect;
  }

  function apply(snapshot) {
    view = snapshot.view;
    revision = snapshot.revision;
    clockOffset = snapshot.now - Date.now();
    if (!view.enabled) { status(screenApi ? '' : 'Stage view is off. Turn it on from the Home page in Presenter.', false); return; }
    const live = view.text === null ? view.media === null ? '' : `Media: ${view.media}` : view.text;
    const liveText = get('live').querySelector('p');
    liveText.textContent = live;
    if (view.reference) { const reference = document.createElement('span'); reference.textContent = view.reference; liveText.append(reference); }
    get('live').classList.toggle('is-media', view.text === null);
    get('next').querySelector('small').textContent = view.next ? `NEXT · ${view.next.label}` : '';
    get('next').querySelector('p').textContent = view.next ? view.next.text : '';
    get('message').querySelector('p').textContent = view.message.trim();
    get('stage').dataset.next = view.next ? view.next.kind : 'none';
    get('stage').dataset.message = !view.message.trim() ? 'none' : live ? 'bar' : 'full';
    get('status').hidden = true;
    get('stage').hidden = false;
    tick(); fitAll();
  }

  const pause = (milliseconds) => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

  // Each request waits on the PC until something changes, so updates arrive without a delay.
  async function follow() {
    for (;;) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      let wait = 0;
      try {
        const response = await fetch(`/remote/api/stage?known=${encodeURIComponent(revision)}`, { cache: 'no-store', signal: controller.signal });
        if (response.status === 403) {
          view = null; revision = ''; wait = 2500;
          status('This device is not approved for Stage view.', true);
        } else if (!response.ok) throw new Error('Stage view unavailable.');
        else apply(await response.json());
        get('lost').hidden = true;
      } catch {
        // Asking without a revision gets an answer as soon as the connection is back.
        wait = 1500; revision = '';
        if (view && view.enabled) get('lost').hidden = false;
        else status('Presenter cannot be reached. Trying again…', false);
      } finally { clearTimeout(timer); }
      if (wait) await pause(wait);
    }
  }

  setInterval(tick, 200);
  new ResizeObserver(fitAll).observe(document.body);
  if (document.fonts) {
    document.fonts.ready.then(fitAll);
    document.fonts.addEventListener('loadingdone', fitAll);
  }
  if (screenApi) {
    document.body.classList.add('is-screen');
    status('', false);
    screenApi.onStageViewChanged((snapshot) => { received = true; apply(snapshot); });
    screenApi.getStageView().then((snapshot) => { if (!received) apply(snapshot); }).catch(() => { if (!received) status('Stage view could not be loaded.', false); });
  } else void follow();
})();
