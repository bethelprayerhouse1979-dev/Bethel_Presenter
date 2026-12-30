(() => {
  const aliases = { a: 'A1', b: 'B1', c: 'C1', d: 'D1', e: 'E1', g: 'G1' };
  const path = location.pathname.slice(1).replace(/\.html$/i, '').toLowerCase();
  const slot = aliases[path] || path.toUpperCase();
  const get = (id) => document.getElementById(id);
  let busy = false;
  let image = '';
  let artworkFailed = false;
  let lastWarning = '';
  let logoLoaded = false, logoError = false;
  const client = Math.random().toString(36).slice(2).padEnd(12, '0');
  let lastStatus = '', lastReport = 0;
  function report(status) {
    if (status === lastStatus && Date.now() - lastReport < 4000) return;
    lastStatus = status; lastReport = Date.now();
    void fetch(`/obs/status?slot=${encodeURIComponent(slot)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client, status }),
    }).then((response) => {
      if (!response.ok) throw new Error(`Status report rejected (${response.status}).`);
    }).catch((error) => { lastReport = 0; console.error('OBS status could not be reported.', error); });
  }
  const fontName = (font) => font === 'baloo-classic' ? 'Classic' : font === 'noto' ? 'Tamil' : font === 'inter' ? 'Inter' : 'Baloo';
  function warning(message) {
    if (message && message !== lastWarning) console.warn(message);
    lastWarning = message;
  }
  get('artwork').onerror = () => {
    image = '';
    artworkFailed = true;
    get('output').hidden = true;
    document.title = 'OBS output · artwork unavailable';
    report('error');
    console.error('OBS artwork could not be loaded.');
  };
  get('artwork').onload = () => { artworkFailed = false; };
  get('logo').onload = () => { logoLoaded = true; logoError = false; };
  get('logo').onerror = () => {
    logoLoaded = false; logoError = true;
    get('logo').removeAttribute('src');
    get('output').hidden = true;
    document.title = 'OBS output · logo unavailable';
    report('error');
    console.error('OBS logo could not be loaded.');
  };
  function fitText(text, maximum, minimum, height) {
    let low = minimum, high = maximum, best = 0;
    for (let step = 0; step < 12; step += 1) {
      const size = (low + high) / 2;
      text.style.fontSize = `${size}cqw`;
      if (text.scrollHeight <= Math.ceil(height) && text.scrollWidth <= Math.ceil(text.clientWidth)) {
        best = size; low = size;
      } else high = size;
    }
    if (!best) return 0;
    text.style.fontSize = `${best}cqw`;
    return best;
  }
  // Rebuilt only when a new item or playback starts, so polling never restarts a running video.
  let mediaKey = '', mediaFailed = false;
  function showMedia(media) {
    const holder = get('media');
    holder.hidden = !media;
    const key = media ? `${media.id}:${media.playback}` : '';
    if (key === mediaKey) return;
    mediaKey = key; mediaFailed = false;
    holder.replaceChildren();
    if (!media) return;
    const element = document.createElement(media.type === 'video' ? 'video' : 'img');
    if (media.type === 'video') { element.muted = true; element.autoplay = true; element.loop = media.loop; element.playsInline = true; }
    else element.alt = '';
    element.onerror = () => { mediaFailed = true; element.hidden = true; console.error('OBS media could not be displayed.'); };
    element.src = `/obs/media/${encodeURIComponent(media.id)}`;
    holder.append(element);
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const response = await fetch(`/obs/api?slot=${encodeURIComponent(slot)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Output unavailable.');
      const result = await response.json();
      const config = result.config;
      showMedia(result.media);
      get('announcement').hidden = !result.announcement;
      if (result.media) {
        get('output').hidden = true;
        report(mediaFailed ? 'error' : 'ok');
        document.title = mediaFailed ? 'OBS output · media could not be displayed' : 'Bethel Presenter OBS output · media';
        return;
      }
      if (result.announcement) {
        get('output').hidden = true;
        const status = await window.bethelAnnouncement(get('announcement'), result.announcement);
        report(status);
        document.title = status === 'ok' ? 'Bethel Presenter OBS output · announcement' : 'OBS output · announcement could not be displayed';
        return;
      }
      if (!result.visible) { get('output').hidden = true; warning(''); report('inactive'); document.title = 'Bethel Presenter OBS output · no active text'; return; }
      const artwork = config.graphic === 'none' ? '' : `/obs/art/${encodeURIComponent(config.graphic)}?revision=${result.revision}`;
      if (artwork !== image) {
        image = artwork;
        if (artwork) get('artwork').src = artwork;
        else { artworkFailed = false; get('artwork').removeAttribute('src'); }
      }
      if (artworkFailed) {
        // Stay hidden while the artwork is tried again, instead of flashing the text on the broadcast.
        get('output').hidden = true;
        document.title = 'OBS output · artwork unavailable';
        report('error');
        return;
      }
      get('output').hidden = false;
      get('artwork').hidden = !artwork;
      get('artwork').style.opacity = config.opacity / 100;
      get('logo').hidden = !config.logo;
      if (config.logo && !get('logo').getAttribute('src')) get('logo').src = '/remote/logo.png';
      if (!config.logo) { get('logo').removeAttribute('src'); logoLoaded = false; logoError = false; }
      if (config.logo && !logoLoaded) {
        get('output').hidden = true;
        document.title = logoError ? 'OBS output · logo unavailable' : 'OBS output · loading logo';
        return;
      }
      const text = get('text');
      text.style.left = `${config.x}%`;
      text.style.top = `${config.y}%`;
      text.style.width = `${config.width}%`;
      text.style.height = `${config.height}%`;
      text.style.fontSize = `${config.size}cqw`;
      text.style.textAlign = config.align;
      text.style.color = config.color;
      text.className = `surface-${config.surface}`;
      text.style.setProperty('--surface-opacity', config.opacity / 100);
      text.style.fontFamily = fontName(config.font);
      get('secondary').style.fontFamily = fontName(config.secondaryFont === 'same' ? config.font : config.secondaryFont);
      get('reference').textContent = result.reference || '';
      get('primary').textContent = result.primary || '';
      get('secondary').textContent = result.secondary || '';
      get('primary-slot').hidden = !result.primary;
      get('secondary-slot').hidden = !result.secondary;
      get('lines').classList.toggle('side-by-side', config.layout === 'side-by-side' && Boolean(result.secondary));
      await document.fonts.ready;
      const minimum = Math.min(1.1, Math.max(0.05, 100 / get('output').clientWidth));
      const referenceMax = config.referenceSize || 1.1;
      let referenceSize = referenceMax;
      if (result.reference) referenceSize = fitText(get('reference'), referenceMax, Math.min(referenceMax, minimum), text.clientHeight);
      const referenceReduced = referenceSize < referenceMax - 0.01;
      const sizes = ['primary', 'secondary'].filter((name) => !get(`${name}-slot`).hidden)
        .map((name) => fitText(get(name), config.size, Math.min(config.size, minimum), get(`${name}-slot`).clientHeight));
      if (!referenceSize || sizes.some((size) => !size)) {
        get('output').hidden = true;
        document.title = 'OBS output · text does not fit';
        report('overflow');
        warning('OBS text or reference does not fit the configured area. Use a larger area or shorter content.');
        return;
      }
      const tooSmall = sizes.some((size) => size < 1.2) || referenceSize < 0.6;
      report(tooSmall ? 'small' : 'ok');
      warning(tooSmall ? 'OBS text is very small. Check readability or use a larger output area.' : '');
      document.title = tooSmall ? `OBS output · text very small${referenceReduced ? ' · reference reduced to fit' : ''}` :
        referenceReduced ? 'OBS output · reference reduced to fit' : 'Bethel Presenter OBS output';
    } catch (error) {
      showMedia(null);
      get('announcement').hidden = true;
      get('output').hidden = true;
      document.title = 'OBS output · connection or data error';
      report('error');
      console.error('OBS output could not be refreshed.', error);
    } finally { busy = false; }
  }
  void refresh();
  setInterval(() => { void refresh(); }, 500);
})();
