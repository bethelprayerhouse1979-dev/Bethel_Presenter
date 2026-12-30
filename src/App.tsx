import { useCallback, useEffect, useRef, useState } from 'react';
import { serviceLabels, serviceSlots } from '../shared/display';
import type { BibleRole, DisplayInfo, MediaLibrary, ProjectionState, SlideAppearance } from '../shared/display';
import { useProjection } from './useProjection';
import { BiblePanel } from './BiblePanel';
import { MediaPanel } from './MediaPanel';
import { SongsPanel } from './SongsPanel';
import { Settings } from './Settings';
import { Home } from './Home';
import type { SettingsSection, SettingsTab } from './Settings';
import { StartOutput } from './StartOutput';
import { AnnouncementsPage } from './AnnouncementsPage';
import { RemoteChat } from './RemoteChat';
import { StagePanel } from './StagePanel';
import { StagePage } from './StagePage';
import { ObsPage } from './ObsPage';
import { ObsQuick } from './ObsQuick';
import { Shortcuts } from './Shortcuts';
import type { ShortcutAction } from './Shortcuts';

type Theme = 'light' | 'dark';
type Page = 'home' | 'bible' | 'songs' | 'media' | 'announcements' | 'stage' | 'obs' | 'settings';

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
        (parsed.font !== 'baloo' && parsed.font !== 'noto' && parsed.font !== 'inter') || typeof parsed.shadow !== 'boolean') {
      return { value: fallback, error: 'Saved output font settings are invalid. Review them in Output settings.' };
    }
    return { value: { font: parsed.font, shadow: parsed.shadow }, error: null };
  } catch {
    return { value: fallback, error: 'Output font settings could not be loaded on this device.' };
  }
}

export function App() {
  const [appearance, setAppearance] = useState(initialTheme);
  const [slideAppearance, setSlideAppearance] = useState(initialSlideAppearance);
  const [page, setPage] = useState<Page>('home');
  const [songToolbar, setSongToolbar] = useState<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [outputOpen, setOutputOpen] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [sidePanel, setSidePanel] = useState<'chat' | 'stage' | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('Display');
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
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
  const [remoteRunning, setRemoteRunning] = useState<boolean | null>(null);
  const [draft, setDraft] = useState('Welcome to Bethel Prayer House');
  const [actionError, setActionError] = useState<string | null>(null);
  const [mediaLibrary, setMediaLibrary] = useState<MediaLibrary | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const mediaBusyRef = useRef(false);
  const displayRequest = useRef(0);
  const { projection, error: projectionError, accept } = useProjection();

  useEffect(() => {
    let activeEffect = true;
    let request = 0;
    const refresh = () => {
      const current = ++request;
      window.presenter.getRemoteStatus().then((status) => {
        if (activeEffect && current === request) setRemoteRunning(status.running);
      }).catch(() => { if (activeEffect && current === request) setRemoteRunning(null); });
    };
    const unsubscribe = window.presenter.onRemoteChanged(refresh);
    refresh();
    return () => { activeEffect = false; unsubscribe(); };
  }, []);

  useEffect(() => window.presenter.onRemoteSettingsRequest((id) => {
    window.presenter.replyRemoteSettings(id, {
      verse: bibleOutput.verse, reference: bibleOutput.reference, appearance: slideAppearance.value,
      valid: !bibleOutput.error && !slideAppearance.error && !busyRef.current,
    });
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
    setSettingsSection(null);
    setMenuOpen(false);
  }

  function openSettings(tab: SettingsTab, section: SettingsSection | null = null) {
    navigate('settings');
    setSettingsTab(tab);
    setSettingsSection(section);
  }

  async function shortcut(action: ShortcutAction) {
    if (busyRef.current) throw new Error('Presenter is busy. Try again.');
    if (action === 'search' || action === 'go-live') {
      if (page !== 'songs') throw new Error('Open Songs to use this shortcut.');
      if (action === 'search') { document.querySelector<HTMLInputElement>('.song-search')?.focus(); return; }
      const button = songToolbar?.querySelector<HTMLButtonElement>('.song-go-live');
      if (!button || button.disabled) throw new Error('Go Live is unavailable. Select a supported song and start output.');
      button.click(); return;
    }
    if (!active) throw new Error('Start output before using this shortcut.');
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
    <div className="app" data-theme={appearance.theme} data-page={page} data-output={active ? 'open' : 'closed'}>
      <div className="app-top">
      <header className="header">
        <div className="brand">
          <button type="button" className="icon-button" aria-label="Navigation menu" aria-expanded={menuOpen}
            onClick={() => { setMenuOpen(!menuOpen); setOutputOpen(false); }}>☰</button>
          <img src="./assets/logo.png" alt="" className="logo" />
          <div><p className="brand-name">Bethel Prayer House</p><p className="brand-product">PRESENTER</p></div>
        </div>
        <div className="header-actions">
          <button type="button" role="switch" aria-label="Dark mode" aria-checked={appearance.theme === 'dark'}
            className="theme-control" onClick={changeTheme}><span>Dark</span><span className="switch-track" aria-hidden="true"><span /></span></button>
          <div className="output-indicator" aria-live="polite">
            <span className={`output-status status-${projection?.status ?? 'stopped'}`}>
              {projection?.status === 'live' ? 'LIVE' : projection?.status === 'blank' ? 'BLANK' : 'OUTPUT CLOSED'}
            </span>
            {active && <span className="output-status">{projection?.displayId === null ? 'OBS & REMOTE ONLY' : 'PROJECTOR + OBS & REMOTE'}</span>}
            {active && <span className="output-status">{remoteRunning === null ? 'SERVICE STATUS UNKNOWN' : remoteRunning ? 'REMOTE SERVICE ON' : 'REMOTE SERVICE OFF'}</span>}
          </div>
          {!active ? (
            <button type="button" className="button button-primary" disabled={busy || !projection || loadingDisplays}
              onClick={() => { setOutputOpen(false); setMenuOpen(false); setStartOpen(true); }}>
              Start output
            </button>
          ) : (
            <>
              {projection?.displayId === null && <button type="button" className="button button-outline" disabled={busy}
                onClick={() => { setOutputOpen(false); setMenuOpen(false); setStartOpen(true); }}>Add projector</button>}
              <button type="button" className="button button-outline" disabled={busy || projection?.status !== 'live'}
                onClick={() => void perform(() => window.presenter.blankProjection())}>Blank output</button>
              <button type="button" className="button button-outline" disabled={busy}
                onClick={() => void perform(() => window.presenter.stopProjection())}>Stop output</button>
            </>
          )}
          <button type="button" className="icon-button" aria-label="Output settings" aria-expanded={outputOpen}
            onClick={() => { setOutputOpen(!outputOpen); setMenuOpen(false); }}>⋯</button>
        </div>
      </header>
      <nav className={`service-bar${page === 'songs' ? ' song-service-bar' : ''}`} aria-label="Service shortcuts">
        <div className="service-list">
        {serviceSlots.map((slot) => {
          const item = mediaLibrary?.items.find((entry) => entry.id === mediaLibrary.assignments[slot]);
          return <button type="button" className="button button-outline compact" key={slot} disabled={!active || busy || !item}
            aria-pressed={Boolean(active && item && projection?.media?.id === item.id)}
            title={!item ? `No ${serviceLabels[slot]} media assigned` : !active ? 'Start output first' : item.name}
            onClick={() => item && void perform(() => window.presenter.showMedia(item.id))}>{serviceLabels[slot]}</button>;
        })}
        </div>
        <div className="service-song-controls" ref={setSongToolbar} hidden={page !== 'songs'} />
      </nav>
      </div>

      {menuOpen && <nav className="drawer navigation-drawer" aria-label="Main navigation">
        <div className="drawer-heading"><h2>Navigate</h2><button className="icon-button" type="button" aria-label="Close navigation" onClick={() => setMenuOpen(false)}>×</button></div>
        <button type="button" aria-current={page === 'home' ? 'page' : undefined} onClick={() => navigate('home')}>Home</button>
        <button type="button" aria-current={page === 'bible' ? 'page' : undefined} onClick={() => navigate('bible')}>Bible</button>
        <button type="button" aria-current={page === 'media' ? 'page' : undefined} onClick={() => navigate('media')}>Media</button>
        <button type="button" aria-current={page === 'settings' ? 'page' : undefined} onClick={() => navigate('settings')}>Settings</button>
        <button type="button" aria-current={page === 'songs' ? 'page' : undefined} onClick={() => navigate('songs')}>Songs</button>
        <button type="button" aria-current={page === 'announcements' ? 'page' : undefined} onClick={() => navigate('announcements')}>Announcements</button>
          <button type="button" aria-current={page === 'stage' ? 'page' : undefined} onClick={() => navigate('stage')}>Stage View</button>
        <button type="button" aria-current={page === 'obs' ? 'page' : undefined} onClick={() => navigate('obs')}>OBS Remote</button>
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
              if (value === 'baloo' || value === 'noto' || value === 'inter') changeSlideAppearance({ ...slideAppearance.value, font: value });
            }}>
              <option value="baloo">Baloo Thambi 2</option><option value="noto">Noto Sans Tamil</option><option value="inter">Inter</option>
            </select>
          </label>
          <label className="confirmation"><input type="checkbox" checked={slideAppearance.value.shadow}
            onChange={(event) => changeSlideAppearance({ ...slideAppearance.value, shadow: event.target.checked })} />
            <span>Subtle text shadow (off by default)</span>
          </label>
        </div>
      </aside>}

      {(appearance.error || slideAppearance.error || bibleOutput.error || actionError || projectionError || projection?.notice) &&
        <div className="global-messages" role="status">{[appearance.error, slideAppearance.error, bibleOutput.error, actionError, projectionError, projection?.notice].filter(Boolean).map((message) => <p className="warning" key={message}>{message}</p>)}</div>}

      <main className={`workspace-content${page === 'songs' ? ' workspace-content-songs' : page === 'home' ? ' workspace-content-home' : ''}`}>
        {page === 'home' && <Home openBible={() => navigate('bible')} openSongs={() => navigate('songs')} openObs={() => navigate('obs')} openAnnouncements={() => navigate('announcements')}
          openMedia={() => navigate('media')} openStage={() => navigate('stage')} openChat={() => setSidePanel('chat')} openRemote={() => openSettings('Remote')}
          openOutputs={() => openSettings('Remote', 'outputs')} openDevices={() => openSettings('Remote', 'devices')} openSettings={() => openSettings('Display')} />}
        {page === 'stage' && <StagePage displays={displays} projectorDisplayId={projection?.displayId ?? null} openControls={() => setSidePanel('stage')} />}
        <div className="bible-page" hidden={page !== 'bible'}>
          <BiblePanel busy={busy} perform={perform} verseRole={verseRole} setVerseRole={setVerseRole}
            referenceRole={referenceRole} setReferenceRole={setReferenceRole} projection={projection} appearance={slideAppearance.value}
            onManageBibles={() => openSettings('Bible')} />
        </div>
        <div className="songs-page-container" hidden={page !== 'songs'}>
          <SongsPanel busy={busy} perform={perform} projection={projection} active={Boolean(active)} appearance={slideAppearance.value} mediaLibrary={mediaLibrary}
            toolbarTarget={songToolbar} visible={page === 'songs'} maintenanceRequest={maintenanceRequest} />
        </div>
        {page === 'media' && <MediaPanel library={mediaLibrary} busy={busy || mediaBusy} active={Boolean(active)}
          perform={perform} performMedia={performMedia} />}
        {page === 'announcements' && <AnnouncementsPage projection={projection} active={Boolean(active)} busy={busy} perform={perform}
          appearance={slideAppearance.value} mediaLibrary={mediaLibrary} openSync={() => openSettings('Sync')} />}
        {page === 'obs' && <ObsPage openOutputs={() => openSettings('Remote', 'outputs')} />}
        {page === 'settings' && <Settings initialTab={settingsTab} initialSection={settingsSection} displays={displays} selectedDisplay={selectedDisplay}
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
      {(page === 'bible' || page === 'songs') && <ObsQuick />}
      <StagePanel open={sidePanel === 'stage'} setOpen={(open) => setSidePanel((current) => open ? 'stage' : current === 'stage' ? null : current)} />
      <RemoteChat open={sidePanel === 'chat'} setOpen={(open) => setSidePanel((current) => open ? 'chat' : current === 'chat' ? null : current)} stageOpen={sidePanel === 'stage'} />
      <Shortcuts invoke={shortcut} />
    </div>
  );
}
