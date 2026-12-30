(() => {
  const status = document.getElementById('status');
  let busy = false;
  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const response = await fetch('/mirror/frame', { cache: 'no-store' });
      if (!response.ok) throw new Error('Mirror unavailable.');
      if (response.status !== 204) await response.blob();
      if (response.headers.get('X-Presenter-Mirror') === 'disabled') {
        status.textContent = 'MIRROR IS OFF · Turn it on in Presenter Settings > Remote';
        status.classList.add('failed');
        return;
      }
      const clientsResponse = await fetch('/mirror/clients', { cache: 'no-store' });
      if (!clientsResponse.ok) throw new Error('Mirror status unavailable.');
      const clients = await clientsResponse.json();
      if (!clients.length) throw new Error('No mirror source connected.');
      if (clients.some((item) => !item.active)) throw new Error('A mirror source has disconnected.');
      const noProjector = response.headers.get('X-Presenter-Mirror') === 'no-projector';
      status.textContent = noProjector ? 'NO PROJECTOR · Mirror is unavailable in OBS & Remote only mode'
        : response.status === 204 ? 'Connected · output blank or stopped' : 'Connected · picture available';
      status.classList.toggle('failed', noProjector);
    } catch {
      status.textContent = 'CONNECTION LOST OR CAPTURE FAILED · the mirror may be frozen';
      status.classList.add('failed');
    } finally { busy = false; }
  }
  void refresh();
  setInterval(() => { void refresh(); }, 1000);
})();
