import { useCallback, useEffect, useRef, useState } from 'react';
import { isProjectionFont } from '../shared/display';
import type { BibleRole, DisplayInfo, MediaLibrary, ProjectionState, RemoteStatus, SlideAppearance } from '../shared/display';
import { useProjection } from './useProjection';
import { BiblePanel } from './BiblePanel';
import { MediaPanel } from './MediaPanel';
import { SongsPanel } from './SongsPanel';
import { Settings } from './Settings';
import { Home } from './Home';
import type { SettingsTab } from './Settings';
import { StartOutput } from './StartOutput';
import { Connection, ObsPage } from './ObsPage';
import { ObsQuick } from './ObsQuick';
import { Shortcuts } from './Shortcuts';
import type { ShortcutAction } from './Shortcuts';
import { FloatingChat, UserManagement, useChat } from './Chat';
import { useObsControl } from './useObsControl';
import { remoteAddressKey } from './remoteAddress';
import { StagePanel } from './StagePanel';
import { StagePage } from './StagePage';
import { QuickHeader } from './QuickHeader';
import { Announcements } from './Announcements';
import { buildAnnouncementLive } from './buildAnnouncement';
import { RecoveryBar } from './RecoveryBar';
import { ServicePage } from './ServicePage';
import { useServiceOrder } from './useServiceOrder';
import { nextServiceItem } from '../shared/serviceOrder';

type Theme = 'light' | 'dark';
type Page = 'home' | 'bible' | 'songs' | 'media' | 'settings' | 'obs' | 'users' | 'announcements' | 'stage' | 'service';

function initialTheme(): { theme: Theme; error: string | null } {
  try {
    const stored = localStorage.getItem('bethel-presenter-theme');
    return { theme: stored === 'dark' ? 'dark' : 'light', error: null };
  } catch {
    return { theme: 'light', error: 'Appearance settings could not be loaded on this device.' };
  }
}

function roleValue(value: string): BibleRole {
  if (value === 'primary' || value === 'secondary' || value === 'both') return value;
  throw new Error('Invalid Bible display setting.');
}

function initialBibleOutput(): { verse: BibleRole; reference: BibleRole; error: string | null } {
  try {
    const raw = localStorage.getItem('bethel-presenter-bible-output');
    if (!raw) return { verse: 'both', reference: 'both', error: null };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('verse' in value) || !('reference' in value) ||
        typeof value.verse !== 'string' || typeof value.reference !== 'string') throw new Error('Invalid Bible output preferences.');
    return { verse: roleValue(value.verse), reference: roleValue(value.reference), error: null };
  } catch {
    return { verse: 'both', reference: 'both', error: 'Bible output preferences could not be loaded. Review Settings > Bible.' };
  }
}

function initialSlideAppearance(): { value: SlideAppearance; error: string | null } {
  const fallback: SlideAppearance = { font: 'baloo', shadow: false };
  try {
    const stored = localStorage.getItem('bethel-presenter-slide-appearance');
    if (!stored) return { value: fallback, error: null };
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== 'object' || parsed === null || !('font' in parsed) || !('shadow' in parsed) ||
        !isProjectionFont(parsed.font) || typeof parsed.shadow !== 'boolean' ||
        ('secondaryFont' in parsed && parsed.secondaryFont !== 'same' && !isProjectionFont(parsed.secondaryFont)) ||
        ('showSongLabel' in parsed && typeof parsed.showSongLabel !== 'boolean')) {
      return { value: fallback, error: 'Saved output font settings are invalid. Review them in Output settings.' };
    }
    return { value: { font: parsed.font, shadow: parsed.shadow,
      showSongLabel: 'showSongLabel' in parsed && parsed.showSongLabel === true,
      secondaryFont: 'secondaryFont' in parsed && (parsed.secondaryFont === 'same' || isProjectionFont(parsed.secondaryFont)) ? parsed.secondaryFont : 'same' }, error: null };
  } catch {
    return { value: fallback, error: 'Output font settings could not be loaded on this device.' };
  }
}

function initialIconMotion(): boolean {
  try { return localStorage.getItem('bethel-presenter-home-icons') !== 'still'; } catch { return true; }
}

export function App() {
  const [appearance, setAppearance] = useState(initialTheme);
  const [slideAppearance, setSlideAppearance] = useState(initialSlideAppearance);
  const [chatOpen, setChatOpen] = useState(false);
  const [iconMotion, setIconMotion] = useState(initialIconMotion);
  const [page, setPage] = useState<Page>('home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [outputOpen, setOutputOpen] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('Display');
  const [maintenanceRequest, setMaintenanceRequest] = useState(0);
  const [bibleOutput, setBibleOutput] = useState(initialBibleOutput);
  const verseRole = bibleOutput.verse;
  const referenceRole = bibleOutput.reference;
  function changeBibleOutput(next: { verse: BibleRole; reference: BibleRole }) {
    try {
      localStorage.setItem('bethel-presenter-bible-output', JSON.stringify(next));
      setBibleOutput({ ...next, error: null });
    } catch { setBibleOutput({ ...next, error: 'Bible output preferences changed but could not be saved.' }); }
  }
  const setVerseRole = (verse: BibleRole) => changeBibleOutput({ verse, reference: referenceRole });
  const setReferenceRole = (reference: BibleRole) => changeBibleOutput({ verse: verseRole, reference });
  const [displays, setDisplays] = useState<DisplayInfo[] | null>(null);
  const [selectedDisplay, setSelectedDisplay] = useState<number | null>(null);
  const [displayError, setDisplayError] = useState<string | null>(null);
  const [loadingDisplays, setLoadingDisplays] = useState(false);
  const [remote, setRemote] = useState<RemoteStatus | null>(null);
  const [remoteError, setRemoteError] = useState('');
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [obsPopup, setObsPopup] = useState(false);
  const [obsQuickOpen, setObsQuickOpen] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const obsPopupRef = useRef<HTMLDivElement>(null);
  const [requestNotice, setRequestNotice] = useState('');
  const knownRequests = useRef<Set<string>>(new Set());
  const chat = useChat();
  const obs = useObsControl();
  const remoteRunning = remote?.running ?? null;
  const [draft, setDraft] = useState('Welcome to Bethel Prayer House');
  const [actionError, setActionError] = useState<string | null>(null);
  const [mediaLibrary, setMediaLibrary] = useState<MediaLibrary | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const mediaBusyRef = useRef(false);
  const displayRequest = useRef(0);
  const { projection, error: projectionError, accept } = useProjection();

  const service = useServiceOrder();
  const outputSettings = () => ({ verse: bibleOutput.verse, reference: bibleOutput.reference, appearance: slideAppearance.value,
    valid: !bibleOutput.error && !slideAppearance.error });
  const presentService = (id: string) => perform(() => window.presenter.presentServiceItem(id, outputSettings()));
  const stepOutput = (direction: 1 | -1) => perform(() => window.presenter.stepProjection(direction, outputSettings()));
  useEffect(() => window.presenter.onAnnouncementRequest((id, postId) => {
    buildAnnouncementLive(postId).then((live) => window.presenter.replyAnnouncement(id, { live }))
      .catch((reason: unknown) => window.presenter.replyAnnouncement(id, { error: reason instanceof Error ? reason.message : String(reason) }));
  }), []);

  const remoteRequest = useRef(0);
  const refreshRemote = useCallback(() => {
    const current = ++remoteRequest.current;
    window.presenter.getRemoteStatus().then((status) => {
      if (current === remoteRequest.current) { setRemote(status); setRemoteError(''); }
    }).catch((reason: unknown) => {
      if (current === remoteRequest.current) { setRemote(null); setRemoteError(`Remote status unavailable: ${String(reason)}`); }
    });
  }, []);
  useEffect(() => {
    const unsubscribe = window.presenter.onRemoteChanged(refreshRemote);
    refreshRemote();
    return () => { remoteRequest.current++; unsubscribe(); };
  }, [refreshRemote]);
  useEffect(() => {
    const items = [...(remote?.pending.map((item) => ({ ...item, type: 'Remote' })) ?? []),
      ...(chat.status?.pending.map((item) => ({ ...item, type: 'Chat' })) ?? [])];
    const next = new Set(items.map((item) => `${item.type}:${item.id}`));
    const added = items.find((item) => !knownRequests.current.has(`${item.type}:${item.id}`));
    knownRequests.current = next;
    if (added) setRequestNotice(`${added.name} requested ${added.type} access.`);
  }, [remote?.pending, chat.status?.pending]);
  useEffect(() => {
    if (!requestNotice) return;
    const timer = window.setTimeout(() => setRequestNotice(''), 10000);
    return () => window.clearTimeout(timer);
  }, [requestNotice]);
  useEffect(() => {
    if (!obsPopup) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!obsPopupRef.current?.contains(target) && !target.closest?.('[data-tile="obs"]')) setObsPopup(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [obsPopup]);

  useEffect(() => window.presenter.onRemoteSettingsRequest((id) => {
    const settings = outputSettings();
    window.presenter.replyRemoteSettings(id, { ...settings, valid: settings.valid && !busyRef.current });
  }), [bibleOutput, slideAppearance]);

  const refreshDisplays = useCallback(async () => {
    const request = ++displayRequest.current;
    setLoadingDisplays(true);
    setDisplayError(null);
    try {
      const next = await window.presenter.getDisplays();
      if (request !== displayRequest.current) return;
      setDisplays(next);
      setSelectedDisplay((current) => next.some((display) => display.id === current) ? current : null);
    } catch (error) {
      if (request === displayRequest.current) setDisplayError(`Could not detect displays: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      if (request === displayRequest.current) setLoadingDisplays(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = window.presenter.onDisplaysChanged(() => void refreshDisplays());
    void refreshDisplays();
    return () => { displayRequest.current += 1; unsubscribe(); };
  }, [refreshDisplays]);

  useEffect(() => {
    let active = true;
    window.presenter.getMediaLibrary().then((next) => {
      if (active) setMediaLibrary(next);
    }).catch((error: unknown) => {
      if (active) setActionError(`Could not load media: ${error instanceof Error ? error.message : String(error)}`);
    });
    return () => { active = false; };
  }, [page]);

  async function perform(action: () => Promise<ProjectionState>) {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setActionError(null);
    try {
      accept(await action());
      return true;
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function performMedia(action: () => Promise<MediaLibrary | null>) {
    if (mediaBusyRef.current) return;
    mediaBusyRef.current = true;
    setMediaBusy(true);
    setActionError(null);
    try {
      const next = await action();
      if (next) setMediaLibrary(next);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      mediaBusyRef.current = false;
      setMediaBusy(false);
    }
  }

  function changeTheme() {
    const theme: Theme = appearance.theme === 'light' ? 'dark' : 'light';
    try {
      localStorage.setItem('bethel-presenter-theme', theme);
      setAppearance({ theme, error: null });
    } catch {
      setAppearance({ theme, error: 'Appearance changed, but could not be saved on this device.' });
    }
  }

  function changeIconMotion(moving: boolean) {
    setIconMotion(moving);
    try { localStorage.setItem('bethel-presenter-home-icons', moving ? 'moving' : 'still'); }
    catch { setActionError('Home icon animation changed, but could not be saved on this device.'); }
  }

  function changeSlideAppearance(value: SlideAppearance) {
    try {
      localStorage.setItem('bethel-presenter-slide-appearance', JSON.stringify(value));
      setSlideAppearance({ value, error: null });
    } catch {
      setSlideAppearance({ value, error: 'Output font settings changed, but could not be saved.' });
    }
  }

  function navigate(next: Page) {
    setPage(next);
    setMenuOpen(false);
  }

  async function toggleRemote(): Promise<boolean> {
    if (!remote || remoteBusy) return false;
    if (remote.running && !window.confirm('Stopping Remote also disconnects OBS browser outputs and Projector Mirror. Continue?')) return false;
    setRemoteBusy(true); setRemoteError('');
    try {
      if (remote.running) await window.presenter.stopRemote();
      else {
        const address = localStorage.getItem(remoteAddressKey) ?? '';
        if (!await window.presenter.remoteCodeConfigured() || !remote.addresses.includes(address)) {
          setSettingsTab('Remote'); navigate('settings'); return true;
        }
        await window.presenter.startRemote(address);
      }
      refreshRemote();
    } catch (reason) { setRemoteError(`Remote: ${reason instanceof Error ? reason.message : String(reason)}`); }
    finally { setRemoteBusy(false); }
    return false;
  }
  async function toggleChat() {
    if (!chat.status || chat.busy) return;
    if (chat.status.running) { await chat.run(() => window.presenter.stopChat()); return; }
    let address = '';
    try { address = localStorage.getItem('bethel-presenter-chat-address') ?? ''; }
    catch { chat.setError('Could not load the saved Chat address. Choose it in User Management.'); setChatOpen(false); navigate('users'); return; }
    if (!chat.status.configured || !chat.status.addresses.includes(address)) { setChatOpen(false); navigate('users'); return; }
    await chat.run(() => window.presenter.startChat(address));
  }

  async function shortcut(action: ShortcutAction) {
    if (busyRef.current) throw new Error('Presenter is busy. Try again.');
    if (action === 'search' || action === 'go-live') {
      if (page !== 'songs') throw new Error('Open Songs to use this shortcut.');
      if (action === 'search') { document.querySelector<HTMLInputElement>('.song-search')?.focus(); return; }
      const button = document.querySelector<HTMLButtonElement>('.song-go-live');
      if (!button || button.disabled) throw new Error('Go Live is unavailable. Select a supported song and start output.');
      button.click(); return;
    }
    if (action === 'bible-jump') {
      navigate('bible');
      // The page is shown first; a hidden box cannot take the cursor.
      requestAnimationFrame(() => { const box = document.querySelector<HTMLInputElement>('#bible-finder'); box?.focus(); box?.select(); });
      return;
    }
    if (!active) throw new Error('Start output before using this shortcut.');
    if (action === 'next-item') {
      const next = nextServiceItem(service.order?.items ?? [], service.order?.current ?? null);
      if (!next) throw new Error('There is no next item in the service order.');
      await presentService(next.id); return;
    }
    if (action === 'blank') {
      if (projection?.status !== 'live') throw new Error('Output is already blank.');
      await perform(() => window.presenter.blankProjection()); return;
    }
    if (action === 'stop') { await perform(() => window.presenter.stopProjection()); return; }
    const item = mediaLibrary?.items.find((entry) => entry.id === mediaLibrary.assignments[action]);
    if (!item) throw new Error('No media is assigned to that service shortcut.');
    await perform(() => window.presenter.showMedia(item.id));
  }

  const active = projection?.status === 'blank' || projection?.status === 'live';
  const selected = displays?.find((display) => display.id === selectedDisplay);

  return (
    <div className="app" data-theme={appearance.theme} data-icons={iconMotion ? 'moving' : 'still'}>
      <QuickHeader theme={appearance.theme} changeTheme={changeTheme} menuOpen={menuOpen} goHome={() => navigate('home')}
        toggleMenu={() => { setMenuOpen(!menuOpen); setOutputOpen(false); }} projection={projection} busy={busy} perform={perform}
        startOutput={() => { setOutputOpen(false); setMenuOpen(false); setStartOpen(true); }} startDisabled={busy || !projection || loadingDisplays}
        library={mediaLibrary} openMedia={() => navigate('media')}
        remote={{ on: Boolean(remote?.running), disabled: !remote || remoteBusy, error: Boolean(remoteError || remote?.error),
          label: `Remote ${remote ? remote.running ? 'on · turn off' : 'off · turn on' : 'status unknown'}`,
          description: `Remote ${remote ? remote.running ? 'on' : 'off' : 'status unknown'}`, toggle: toggleRemote }}
        obs={{ on: obs.state?.connection === 'connected', lost: obs.state?.connection === 'reconnecting', disabled: !obs.state || obs.busy,
          error: Boolean(obs.error || obs.state?.error), label: `OBS ${obs.state?.connection ?? 'unknown'}`, description: `OBS ${obs.state?.connection ?? 'unknown'}`,
          toggle: () => {
            if (obs.state?.connection === 'connected') {
              if (window.confirm('Disconnect Presenter from OBS? Streaming and recording in OBS will continue.')) void obs.run(() => window.presenter.disconnectObs());
            } else setObsPopup(!obsPopup);
            return false;
          } }}
        obsPopover={obsPopup && obs.state && <div className="header-popover" ref={obsPopupRef}><div className="panel-header"><strong>OBS connection</strong>
          <button type="button" className="icon-button" aria-label="Close OBS connection" onClick={() => setObsPopup(false)}>×</button></div>
          {obs.error && <p className="error" role="alert">{obs.error}</p>}
          <Connection state={obs.state} run={obs.run} busy={obs.busy} /></div>}
        chat={{ on: Boolean(chat.status?.running), disabled: !chat.status || chat.busy, error: Boolean(chat.error || chat.status?.error),
          label: `Chat ${chat.status ? chat.status.running ? 'on' : 'off' : 'status unknown'} · open`,
          description: `Chat ${chat.status ? chat.status.running ? 'on' : 'off' : 'status unknown'}`, toggle: () => { setChatOpen(true); return true; } }}
        requests={(remote?.pending.length ?? 0) + (chat.status?.pending.length ?? 0)}
        openRequests={() => { setRequestNotice(''); navigate('users'); }} openStage={() => navigate('stage')} openService={() => navigate('service')}
        openOutputSettings={() => { setOutputOpen(true); setMenuOpen(false); }} />

      {menuOpen && <nav className="drawer navigation-drawer" aria-label="Main navigation">
        <div className="drawer-heading"><h2>Navigate</h2><button className="icon-button" type="button" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>×</button></div>
        <button type="button" aria-current={page === 'home' ? 'page' : undefined} onClick={() => navigate('home')}>Home</button>
        <button type="button" aria-current={page === 'service' ? 'page' : undefined} onClick={() => navigate('service')}>Service Order</button>
        <hr />
        <button type="button" aria-current={page === 'bible' ? 'page' : undefined} onClick={() => navigate('bible')}>Bible</button>
        <button type="button" aria-current={page === 'songs' ? 'page' : undefined} onClick={() => navigate('songs')}>Songs</button>
        <button type="button" aria-current={page === 'media' ? 'page' : undefined} onClick={() => navigate('media')}>Media</button>
        <button type="button" aria-current={page === 'announcements' ? 'page' : undefined} onClick={() => navigate('announcements')}>Bethel Announcements</button>
        <hr />
        <button type="button" aria-current={page === 'stage' ? 'page' : undefined} onClick={() => navigate('stage')}>Stage View</button>
        <button type="button" aria-current={page === 'obs' ? 'page' : undefined} onClick={() => navigate('obs')}>OBS Remote</button>
        <hr />
        <button type="button" aria-current={page === 'users' ? 'page' : undefined} onClick={() => navigate('users')}>User Management</button>
        <button type="button" aria-current={page === 'settings' ? 'page' : undefined} onClick={() => navigate('settings')}>Settings</button>
      </nav>}

      {outputOpen && <aside className="drawer output-drawer" aria-labelledby="output-settings-title">
        <div className="drawer-heading"><h2 id="output-settings-title">Output settings</h2><button type="button" className="icon-button" aria-label="Close output settings" onClick={() => setOutputOpen(false)}>×</button></div>
        <p className="muted">Output starts blank unless restoring the last Live content. Use the current workspace to send content Live.</p>
        <div className="panel-header"><h3>Connected screens</h3>
          <button type="button" className="button button-outline compact" onClick={() => void refreshDisplays()} disabled={loadingDisplays}>Refresh</button></div>
        {displayError && <p className="error" role="alert">{displayError}</p>}
        {displays && displays.length === 0 && <p className="warning">No displays were detected.</p>}
        <fieldset className="display-options" disabled={active || busy}>
          <legend>Output screen</legend>
          <ul className="display-list">{displays?.map((display) => <li key={display.id}>
            <label className="display-item"><input type="radio" name="output-screen" checked={selectedDisplay === display.id}
              onChange={() => setSelectedDisplay(display.id)} />
              <span className="display-name"><strong>{display.label}</strong><span>{display.width} x {display.height} logical pixels{display.isPrimary ? ' · Primary' : ''}</span></span>
            </label>
          </li>)}</ul>
        </fieldset>
        {selected?.isPrimary && !active && <p className="warning">This is the primary screen. Output may cover the controls; press Escape in the output window to close it.</p>}
        <div className="drawer-section">
          {page === 'bible' && <><h3>Bible output</h3>
          <p className="muted">Changes apply when you next select a verse; the current slide stays unchanged.</p>
          <label className="select-label">Verse text
            <select value={verseRole} onChange={(event) => setVerseRole(roleValue(event.target.value))}>
              <option value="primary">Primary only</option><option value="secondary">Secondary only</option><option value="both">Primary + secondary</option>
            </select>
          </label>
          <label className="select-label">Reference
            <select value={referenceRole} onChange={(event) => setReferenceRole(roleValue(event.target.value))}>
              <option value="primary">Primary only</option><option value="secondary">Secondary only</option><option value="both">Primary + secondary</option>
            </select>
          </label>
          </>}
          <h3>Text appearance</h3>
          <p className="muted">Changes apply on the next send; current output stays unchanged.</p>
          <label className="select-label">Output font
            <select value={slideAppearance.value.font} onChange={(event) => {
              const value = event.target.value;
              if (isProjectionFont(value)) changeSlideAppearance({ ...slideAppearance.value, font: value });
            }}>
              <option value="baloo">Baloo Thambi 2</option><option value="baloo-classic">Baloo Thambi (classic)</option>
              <option value="noto">Noto Sans Tamil</option><option value="inter">Inter</option>
            </select>
          </label>
          {page === 'bible' && <label className="select-label">Secondary Bible font
            <select value={slideAppearance.value.secondaryFont ?? 'same'} onChange={(event) => {
              const value = event.target.value;
              if (value === 'same' || isProjectionFont(value)) changeSlideAppearance({ ...slideAppearance.value, secondaryFont: value });
            }}>
              <option value="same">Use primary font</option><option value="baloo">Baloo Thambi 2</option>
              <option value="baloo-classic">Baloo Thambi (classic)</option><option value="noto">Noto Sans Tamil</option><option value="inter">Inter</option>
            </select>
          </label>}
          <label className="confirmation"><input type="checkbox" checked={slideAppearance.value.shadow}
            onChange={(event) => changeSlideAppearance({ ...slideAppearance.value, shadow: event.target.checked })} />
            <span>Subtle text shadow (off by default)</span>
          </label>
          <label className="confirmation"><input type="checkbox" checked={slideAppearance.value.showSongLabel === true}
            onChange={(event) => changeSlideAppearance({ ...slideAppearance.value, showSongLabel: event.target.checked })} />
            <span>Show song section label on projector</span>
          </label>
        </div>
      </aside>}

      {(appearance.error || slideAppearance.error || bibleOutput.error || actionError || projectionError || projection?.notice || remoteError || chat.error || obs.error) &&
        <div className="global-messages" role="status">{[appearance.error, slideAppearance.error, bibleOutput.error, actionError, projectionError, projection?.notice, remoteError, chat.error, obs.error].filter(Boolean).map((message) => <p className="warning" key={message}>{message}</p>)}</div>}
      {requestNotice && <button className="access-request-toast" onClick={() => { setRequestNotice(''); navigate('users'); }}>{requestNotice} · Review</button>}

      <RecoveryBar busy={busy} perform={perform} chooseScreen={() => setStartOpen(true)} />
      <main className={`workspace-content${page === 'songs' ? ' workspace-content-songs' : page === 'home' ? ' workspace-content-home' : ''}`}>
        {page === 'home' && <Home openBible={() => navigate('bible')} openSongs={() => navigate('songs')}
          openAnnouncements={() => navigate('announcements')} openMedia={() => navigate('media')} openStage={() => navigate('stage')}
          openRemote={() => { setSettingsTab('Remote'); navigate('settings'); }} openObs={() => navigate('obs')}
          openOutputs={() => { setSettingsTab('Remote'); navigate('settings'); }} openChat={() => setChatOpen(true)}
          openDevices={() => navigate('users')} openSettings={() => navigate('settings')} />}
        {page === 'service' && <ServicePage order={service.order} loadError={service.error} projection={projection} media={mediaLibrary} busy={busy}
          perform={perform} present={presentService} step={stepOutput} startOutput={() => setStartOpen(true)} />}
        {page === 'stage' && <StagePage displays={displays} projectorDisplayId={projection?.displayId ?? null} openControls={() => setStageOpen(true)} />}
        <div className="bible-page" hidden={page !== 'bible'}>
          <BiblePanel busy={busy} perform={perform} verseRole={verseRole} setVerseRole={setVerseRole}
            referenceRole={referenceRole} setReferenceRole={setReferenceRole} projection={projection} appearance={slideAppearance.value}
            onManageBibles={() => { setSettingsTab('Bible'); navigate('settings'); }} />
        </div>
        <div className="songs-page-container" hidden={page !== 'songs'}>
          <SongsPanel busy={busy} perform={perform} projection={projection} active={Boolean(active)} appearance={slideAppearance.value} mediaLibrary={mediaLibrary}
            maintenanceRequest={maintenanceRequest} visible={page === 'songs'} />
        </div>
        <Announcements projection={projection} perform={perform} busy={busy} visible={page === 'announcements'}
          openConnection={() => { setSettingsTab('Sync'); navigate('settings'); }} />
        {page === 'media' && <MediaPanel library={mediaLibrary} busy={busy || mediaBusy} active={Boolean(active)}
          perform={perform} performMedia={performMedia} />}
        {page === 'obs' && <ObsPage openOutputs={() => { setSettingsTab('Remote'); navigate('settings'); }} />}
        {page === 'users' && <UserManagement chat={chat} remote={remote} remoteRefresh={refreshRemote}
          openRemote={() => { setSettingsTab('Remote'); navigate('settings'); }} />}
        {page === 'settings' && <Settings initialTab={settingsTab} iconMotion={iconMotion} changeIconMotion={changeIconMotion} displays={displays} selectedDisplay={selectedDisplay}
          setSelectedDisplay={setSelectedDisplay} displayError={displayError} loadingDisplays={loadingDisplays} refreshDisplays={refreshDisplays}
          active={Boolean(active)} busy={busy} projection={projection} perform={perform}
          verseRole={verseRole} setVerseRole={setVerseRole} referenceRole={referenceRole} setReferenceRole={setReferenceRole}
          appearance={slideAppearance.value} changeAppearance={changeSlideAppearance} draft={draft} setDraft={setDraft} navigate={navigate}
          openMaintenance={() => { navigate('songs'); setMaintenanceRequest((value) => value + 1); }}
          mediaLibrary={mediaLibrary} mediaBusy={mediaBusy} performMedia={performMedia} />}
      </main>
      {startOpen && <StartOutput displays={displays} selected={selectedDisplay} select={setSelectedDisplay} loading={loadingDisplays}
        error={displayError} refresh={refreshDisplays} projection={projection} remoteRunning={remoteRunning}
        onClose={() => setStartOpen(false)} onStarted={accept} />}
      {(page === 'bible' || page === 'songs') && <ObsQuick onOpenChange={setObsQuickOpen} />}
      <FloatingChat chat={chat} obsOpen={obsQuickOpen} list={chatOpen} setList={setChatOpen} toggle={() => void toggleChat()}
        manage={() => { setChatOpen(false); navigate('users'); }} />
      <StagePanel open={stageOpen} setOpen={setStageOpen} />
      <Shortcuts invoke={shortcut} />
    </div>
  );
}
