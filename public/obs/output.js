(() => {
  const aliases = { a: 'A1', b: 'B1', c: 'C1', d: 'D1', e: 'E1', g: 'G1' };
  const path = location.pathname.slice(1).replace(/\.html$/i, '').toLowerCase();
  const slot = aliases[path] || path.toUpperCase();
  const get = (id) => document.getElementById(id);
  let busy = false;
  let image = '';
  let artworkFailed = false;
  get('artwork').onerror = () => {
    image = '';
    artworkFailed = true;
    get('output').hidden = true;
    document.title = 'OBS output · artwork unavailable';
    console.error('OBS artwork could not be loaded.');
  };
  get('artwork').onload = () => { artworkFailed = false; };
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
  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const response = await fetch(`/obs/api?slot=${encodeURIComponent(slot)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Output unavailable.');
      const result = await response.json();
      const config = result.config;
      get('output').hidden = !result.visible;
      if (!result.visible) { document.title = 'Bethel Presenter OBS output · no active text'; return; }
      const artwork = config.graphic === 'none' ? '' : `/obs/art/${encodeURIComponent(config.graphic)}?revision=${result.revision}`;
      if (artwork !== image) {
        image = artwork;
        if (artwork) get('artwork').src = artwork;
        else { artworkFailed = false; get('artwork').removeAttribute('src'); }
      }
      get('artwork').hidden = !artwork;
      get('artwork').style.opacity = config.opacity / 100;
      const text = get('text');
      text.style.left = `${config.x}%`;
      text.style.top = `${config.y}%`;
      text.style.width = `${config.width}%`;
      text.style.height = `${100 - config.y}%`;
      text.style.fontSize = `${config.size}cqw`;
      text.style.textAlign = config.align;
      text.style.color = config.color;
      text.style.fontFamily = config.font === 'noto' ? 'Tamil' : config.font === 'inter' ? 'Inter' : 'Baloo';
      get('reference').textContent = result.reference || '';
      get('primary').textContent = result.primary || '';
      get('secondary').textContent = result.secondary || '';
      get('primary-slot').hidden = !result.primary;
      get('secondary-slot').hidden = !result.secondary;
      get('lines').classList.toggle('side-by-side', config.layout === 'side-by-side' && Boolean(result.secondary));
      let referenceSize = 1.1;
      if (result.reference) referenceSize = fitText(get('reference'), 1.1, 0.45, text.clientHeight);
      const fits = referenceSize && ['primary', 'secondary'].every((name) =>
        !get(`${name}-slot`).hidden ? fitText(get(name), config.size, 0.6, get(`${name}-slot`).clientHeight) : true);
      if (!fits) {
        get('output').hidden = true;
        document.title = 'OBS output · text does not fit';
        console.error('OBS text or reference does not fit the configured area.');
        return;
      }
      if (artworkFailed) {
        // Stay hidden while the artwork is tried again, instead of flashing the text on the broadcast.
        get('output').hidden = true;
        document.title = 'OBS output · artwork unavailable';
        return;
      }
      document.title = referenceSize < 1.09 ? 'OBS output · reference reduced to fit' : 'Bethel Presenter OBS output';
    } catch (error) {
      get('output').hidden = true;
      document.title = 'OBS output · connection or data error';
      console.error('OBS output could not be refreshed.', error);
    } finally { busy = false; }
  }
  void refresh();
  setInterval(() => { void refresh(); }, 500);
})();
