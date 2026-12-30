(() => {
  const frame = document.getElementById('frame');
  let busy = false;
  let current = '';
  const client = Array.from(crypto.getRandomValues(new Uint8Array(8)), (value) => value.toString(16).padStart(2, '0')).join('');
  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const response = await fetch(`/mirror/frame?client=${client}`, { cache: 'no-store' });
      if (response.status === 204) {
        frame.hidden = true;
        frame.removeAttribute('src');
        if (current) URL.revokeObjectURL(current);
        current = '';
        const reason = response.headers.get('X-Presenter-Mirror');
        document.title = reason === 'disabled' ? 'Projector Mirror · turned off'
          : reason === 'no-projector' ? 'Projector Mirror · no projector' : 'Projector Mirror · blank';
      } else {
        if (!response.ok) throw new Error('Mirror unavailable.');
        const next = URL.createObjectURL(await response.blob());
        const loaded = await new Promise((resolve) => {
          const image = new Image();
          image.onload = () => resolve(true);
          image.onerror = () => resolve(false);
          image.src = next;
        });
        if (!loaded) { URL.revokeObjectURL(next); throw new Error('Mirror frame failed.'); }
        frame.src = next;
        frame.hidden = false;
        if (current) URL.revokeObjectURL(current);
        current = next;
        document.title = 'Projector Mirror · connected';
      }
    } catch {
      document.title = 'Projector Mirror · connection lost';
    } finally { busy = false; }
  }
  void refresh();
  setInterval(() => { void refresh(); }, 200);
})();
