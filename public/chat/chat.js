(() => {
  const get = (id) => document.getElementById(id);
  let busy = false;
  let sending = false;
  let wasPending = false;
  let wasApproved = false;
  let selected = null;
  let session = '';
  let groups = [];
  let seen = {};

  function show(id) {
    ['pairing', 'waiting', 'approved'].forEach((name) => { get(name).hidden = name !== id; });
  }
  async function fetchJson(url, options) {
    const response = await fetch(url, { cache: 'no-store', ...options });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The request failed.');
    return result;
  }
  function unread(group) {
    return group.messages.filter((item) => !item.mine && item.id > (seen[group.id] || 0)).length;
  }
  function open(id) {
    const group = groups.find((item) => item.id === id);
    if (!group) return;
    selected = id;
    seen[id] = group.messages[group.messages.length - 1]?.id ?? 0;
    render();
    get('text').focus();
  }
  function render() {
    const current = groups.find((item) => item.id === selected);
    if (selected && !current) {
      selected = null;
      get('send-status').textContent = 'This group is no longer available.';
    }
    get('back').hidden = !selected;
    get('title').textContent = current?.name || 'Chats';
    get('groups').hidden = Boolean(current);
    get('conversation').hidden = !current;
    const others = groups.filter((group) => group.id !== selected && unread(group));
    get('notice').hidden = !others.length;
    if (others.length) get('notice').textContent = `${others.reduce((sum, group) => sum + unread(group), 0)} unread · ${others[0].name}`;
    get('groups').replaceChildren(...groups.map((group) => {
      const item = document.createElement('button');
      item.type = 'button'; item.className = 'group';
      const avatar = document.createElement('span'); avatar.className = 'avatar'; avatar.textContent = group.name.slice(0, 1).toUpperCase();
      const copy = document.createElement('span'); copy.className = 'group-copy';
      const name = document.createElement('strong'); name.textContent = group.name;
      const recent = document.createElement('small'); recent.textContent = group.messages[group.messages.length - 1]?.text || 'No messages yet';
      copy.append(name, recent); item.append(avatar, copy);
      if (unread(group)) { const badge = document.createElement('span'); badge.className = 'badge'; badge.textContent = String(unread(group)); item.append(badge); }
      item.addEventListener('click', () => open(group.id));
      return item;
    }));
    if (!groups.length) {
      const empty = document.createElement('p'); empty.className = 'empty'; empty.textContent = 'No groups yet. Ask the Presenter operator to add this device.';
      get('groups').append(empty);
    }
    if (current) {
      const scroller = get('messages');
      const atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 60;
      get('messages').replaceChildren(...current.messages.map((item) => {
        const row = document.createElement('li');
        if (item.mine) row.className = 'mine';
        const label = document.createElement('small');
        label.textContent = `${item.mine ? 'You' : item.name} · ${new Date(item.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
        const text = document.createElement('p'); text.textContent = item.text;
        row.append(label, text); return row;
      }));
      if (!document.hidden && document.hasFocus()) seen[current.id] = current.messages[current.messages.length - 1]?.id ?? 0;
      if (atBottom) scroller.scrollTop = scroller.scrollHeight;
    }
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const access = await fetchJson('/chat/api/session');
      get('connection').textContent = 'CONNECTED';
      if (access.state === 'approved') {
        const state = await fetchJson('/chat/api/state');
        const needsRender = get('approved').hidden || state.session !== session || JSON.stringify(groups) !== JSON.stringify(state.groups);
        if (state.session !== session) { session = state.session; seen = {}; selected = null; }
        groups = state.groups;
        wasPending = false; wasApproved = true;
        show('approved'); get('message').textContent = ''; if (needsRender) render();
      } else {
        selected = null; groups = []; session = ''; seen = {};
        show(access.state === 'pending' ? 'waiting' : 'pairing');
        if (access.state === 'pending') { wasPending = true; get('message').textContent = ''; }
        else {
          if (wasPending || wasApproved) get('message').textContent = 'Access was declined, revoked, expired or the code changed. Request access again.';
          wasPending = false; wasApproved = false;
        }
      }
    } catch {
      get('connection').textContent = 'DISCONNECTED';
      get('approved').hidden = true; get('pairing').hidden = true; get('waiting').hidden = true;
      get('message').textContent = 'Chat is off or the connection was lost. Keep this page open and reconnect.';
    } finally { busy = false; }
  }
  async function send(text, typed) {
    if (sending || !selected || !text.trim()) return;
    sending = true; get('send').disabled = true; get('send-status').textContent = '';
    try {
      await fetchJson('/chat/api/send', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupId: selected, text }) });
      if (typed && get('text').value === text) get('text').value = '';
      await refresh();
    } catch (error) {
      get('send-status').textContent = `${error instanceof Error ? error.message : 'Could not send.'} If the connection failed, check the conversation before retrying.`;
    } finally { sending = false; get('send').disabled = false; }
  }
  get('connect-form').addEventListener('submit', async (event) => {
    event.preventDefault(); get('connect').disabled = true;
    try {
      await fetchJson('/chat/api/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: get('device-name').value, code: get('chat-code').value }) });
      get('chat-code').value = ''; wasPending = true; show('waiting'); get('message').textContent = '';
    } catch (error) {
      get('chat-code').value = ''; get('message').textContent = error instanceof Error ? error.message : 'Could not request access.';
    } finally { get('connect').disabled = false; }
  });
  get('back').addEventListener('click', () => { selected = null; render(); });
  get('notice').addEventListener('click', () => { const group = groups.find((item) => item.id !== selected && unread(item)); if (group) open(group.id); });
  get('send-form').addEventListener('submit', (event) => { event.preventDefault(); void send(get('text').value, true); });
  ['Ready', 'Next slide please', 'Go back one', 'Please wait', 'Thank you'].forEach((text) => {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = text;
    button.addEventListener('click', () => { void send(text, false); }); get('quick').append(button);
  });
  void refresh();
  setInterval(() => { void refresh(); }, 2000);
})();
