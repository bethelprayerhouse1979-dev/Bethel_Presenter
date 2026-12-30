import { useEffect, useRef, useState } from 'react';
import { isProjectionFont } from '../shared/display';
import type { BibleLanguage, BibleLibrary, BibleRole, DisplayInfo, MediaLibrary, ProjectionState, RemoteStatus, SlideAppearance } from '../shared/display';
import { MediaSettings } from './MediaPanel';
import { Slide } from './Slide';
import { KeyboardSettings } from './Shortcuts';
import { ObsSettings } from './ObsSettings';
import { RemoteQr } from './RemoteQr';
import { remoteAddressKey } from './remoteAddress';
import './settings.css';

const tabs = ['Display', 'Bible', 'Songs', 'Sync', 'Remote', 'Keyboard'] as const;
export type SettingsTab = typeof tabs[number];
const languages: BibleLanguage[] = ['tamil', 'english', 'malayalam', 'hindi', 'telugu'];
export const bibleLibraryChanged = 'presenter-bible-library-changed';

export function Settings(props: {
  initialTab: SettingsTab; iconMotion: boolean; changeIconMotion: (moving: boolean) => void; displays: DisplayInfo[] | null; selectedDisplay: number | null;
  setSelectedDisplay: (id: number) => void; displayError: string | null; loadingDisplays: boolean;
  refreshDisplays: () => Promise<void>; active: boolean; busy: boolean; projection: ProjectionState | null;
  perform: (action: () => Promise<ProjectionState>) => Promise<boolean>;
  verseRole: BibleRole; setVerseRole: (role: BibleRole) => void;
  referenceRole: BibleRole; setReferenceRole: (role: BibleRole) => void;
  appearance: SlideAppearance; changeAppearance: (value: SlideAppearance) => void;
  draft: string; setDraft: (value: string) => void; navigate: (page: 'songs' | 'media') => void;
  openMaintenance: () => void; mediaLibrary: MediaLibrary | null; mediaBusy: boolean;
  performMedia: (action: () => Promise<MediaLibrary | null>) => Promise<void>;
}) {
  const [tab, setTab] = useState<SettingsTab>(props.initialTab);
  const [library, setLibrary] = useState<BibleLibrary | null>(null);
  const [primary, setPrimary] = useState('');
  const [secondary, setSecondary] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [language, setLanguage] = useState<BibleLanguage>('tamil');
  const [working, setWorking] = useState(false);
  const workingRef = useRef(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [syncError, setSyncError] = useState('');
  const [syncMessage, setSyncMessage] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  function accept(next: BibleLibrary) {
    setLibrary(next); setPrimary(next.primaryId ?? ''); setSecondary(next.secondaryId ?? ''); setConfirmed(false);
  }
  useEffect(() => {
    let current = true;
    window.presenter.getBibleLibrary().then((next) => { if (current) accept(next); })
      .catch((reason: unknown) => { if (current) setError(`Could not load Bibles: ${String(reason)}`); });
    window.presenter.getWebsiteSyncStatus().then((next) => { if (current) setEndpoint(next.endpoint ?? ''); })
      .catch((reason: unknown) => { if (current) setSyncError(`Could not load website settings: ${String(reason)}`); });
    return () => { current = false; };
  }, []);
  async function bibleAction(action: () => Promise<BibleLibrary | null>, notice: string) {
    if (workingRef.current) return;
    workingRef.current = true; setWorking(true); setError(''); setMessage('');
    try {
      const next = await action();
      if (next) { accept(next); window.dispatchEvent(new Event(bibleLibraryChanged)); setMessage(notice); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { workingRef.current = false; setWorking(false); }
  }
  function tabKeys(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length :
      event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length :
      event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
    if (next === null) return;
    event.preventDefault(); setTab(tabs[next]); document.getElementById(`settings-tab-${tabs[next]}`)?.focus();
  }
  function role(value: string): BibleRole {
    if (value === 'primary' || value === 'secondary' || value === 'both') return value;
    throw new Error('Invalid Bible output role.');
  }
  const output = props.projection;
  return <section className="settings-page master-settings" aria-labelledby="master-settings-title">
    <p className="eyebrow">PREFERENCES</p><h1 id="master-settings-title">Settings</h1>
    <p className="muted">Manage this Presenter. Changes to presentation preferences apply on the next send, not the current Live output.</p>
    <div className="settings-tabs" role="tablist" aria-label="Settings sections">
      {tabs.map((name, index) => <button type="button" key={name} id={`settings-tab-${name}`} role="tab"
        aria-selected={tab === name} aria-controls={`settings-panel-${name}`} tabIndex={tab === name ? 0 : -1}
        onKeyDown={(event) => tabKeys(event, index)} onClick={() => setTab(name)}>{name}</button>)}
    </div>
    <div className="settings-body">
      <div id="settings-panel-Display" role="tabpanel" aria-labelledby="settings-tab-Display" hidden={tab !== 'Display'}>
        <section className="settings-section"><h2>Display &amp; output</h2>
          <div className="settings-inline"><h3>Connected screens</h3><button className="button button-outline compact"
            disabled={props.loadingDisplays} onClick={() => void props.refreshDisplays()}>Refresh</button></div>
          {props.displayError && <p className="error" role="alert">{props.displayError}</p>}
          {props.displays?.length === 0 && <p className="warning">No displays detected.</p>}
          <fieldset className="settings-displays" disabled={props.active || props.busy}>
            <legend>Output screen{props.active ? ' · stop output to change' : ''}</legend>
            {props.displays?.map((display) => <label key={display.id}><input type="radio" name="settings-output-screen"
              checked={props.selectedDisplay === display.id} onChange={() => props.setSelectedDisplay(display.id)} />
              <span><strong>{display.label}</strong><small>{display.width} × {display.height}{display.isPrimary ? ' · Primary screen' : ' · External screen'}</small></span></label>)}
          </fieldset>
          <p className="muted">Start output offers screen-free or projector mode. After Stop, the last Live content may return. Primary-screen output may cover your controls.</p>
        </section>
        <section className="settings-section"><h3>Home page</h3>
          <label className="confirmation"><input type="checkbox" checked={props.iconMotion} onChange={(event) => props.changeIconMotion(event.target.checked)} />
            <span>Animate the Home icons</span></label>
          <p className="muted">This affects only this window, never the projector or OBS. Icons also stay still when Windows animation effects are off.</p></section>
        <section className="settings-section"><h3>Text appearance</h3><div className="settings-fields">
          <label className="select-label">Output font<select value={props.appearance.font} onChange={(event) => {
            const font = event.target.value;
            if (isProjectionFont(font)) props.changeAppearance({ ...props.appearance, font });
          }}><option value="baloo">Baloo Thambi 2</option><option value="baloo-classic">Baloo Thambi (classic)</option>
            <option value="noto">Noto Sans Tamil</option><option value="inter">Inter</option></select></label>
          <label className="select-label">Secondary Bible font<select value={props.appearance.secondaryFont ?? 'same'} onChange={(event) => {
            const font = event.target.value;
            if (font === 'same' || isProjectionFont(font)) props.changeAppearance({ ...props.appearance, secondaryFont: font });
          }}><option value="same">Use primary font</option><option value="baloo">Baloo Thambi 2</option>
            <option value="baloo-classic">Baloo Thambi (classic)</option><option value="noto">Noto Sans Tamil</option><option value="inter">Inter</option></select></label>
          <label className="confirmation"><input type="checkbox" checked={props.appearance.shadow}
            onChange={(event) => props.changeAppearance({ ...props.appearance, shadow: event.target.checked })} /><span>Subtle text shadow</span></label>
          <label className="confirmation"><input type="checkbox" checked={props.appearance.showSongLabel === true}
            onChange={(event) => props.changeAppearance({ ...props.appearance, showSongLabel: event.target.checked })} /><span>Show song section label on projector</span></label>
        </div></section>
        <section className="settings-section"><h3>Quick type &amp; output preview</h3>
          <p className="muted">Typing is private. Showing practice text replaces Live output.</p>
          <div className="settings-preview-grid"><div><label className="select-label">Practice text<textarea rows={3} maxLength={200}
            value={props.draft} onChange={(event) => props.setDraft(event.target.value)} /></label><p className="muted">Up to 200 characters and 8 lines.</p>
            <Slide className="slide-preview" label="Practice slide preview" text={props.draft} appearance={props.appearance} />
            <button className="button button-outline compact" disabled={props.busy || !props.active || !props.draft.trim()}
              onClick={() => void props.perform(() => window.presenter.showProjection(props.draft))}>Show practice slide Live</button></div>
            <div><strong>Current output</strong><Slide className="slide-preview" label="Settings live output preview"
              text={output?.status === 'live' ? output.text : output?.status === 'blank' ? null : 'Output closed'}
              bible={output?.status === 'live' ? output.bible : null} media={output?.status === 'live' ? output.media : null}
              background={output?.status === 'live' ? output.background : null} backgroundColor={output?.status === 'live' ? output.backgroundColor : 'black'}
              appearance={output?.status === 'live' ? output.song?.appearance : undefined} logo={output?.status === 'live' ? output.logo : undefined}
              songLabel={output?.status === 'live' ? output.song?.slides[output.song.index]?.label : undefined}
              playbackId={output?.playbackId} /></div></div>
        </section>
        <MediaSettings library={props.mediaLibrary} busy={props.mediaBusy} performMedia={props.performMedia} section="display" />
        <section className="settings-section"><h3>Backgrounds &amp; service media</h3><p className="muted">Manage local media and service assignments in Media.</p>
          <button className="button button-outline compact" onClick={() => props.navigate('media')}>Open Media</button></section>
      </div>
      <div id="settings-panel-Bible" role="tabpanel" aria-labelledby="settings-tab-Bible" hidden={tab !== 'Bible'}>
        <section className="settings-section"><h2>Bible settings</h2>
          {error && <p className="error" role="alert">{error}</p>}{message && <p role="status">{message}</p>}
          {!library && !error && <p className="muted">Loading Bibles...</p>}
          <h3>Output language</h3><div className="settings-fields">
            <label className="select-label">Verse text<select value={props.verseRole} onChange={(event) => props.setVerseRole(role(event.target.value))}>
              <option value="primary">Primary only</option><option value="secondary">Secondary only</option><option value="both">Primary + secondary</option></select></label>
            <label className="select-label">Reference<select value={props.referenceRole} onChange={(event) => props.setReferenceRole(role(event.target.value))}>
              <option value="primary">Primary only</option><option value="secondary">Secondary only</option><option value="both">Primary + secondary</option></select></label>
          </div>
        </section>
        <section className="settings-section"><h3>Installed Bibles</h3><p className="muted">Choose authorized local editions. Original files are never deleted.</p>
          {library?.notice && <p className="warning">{library.notice}</p>}
          {library?.editions.length === 0 && <p className="muted">No Bibles added.</p>}
          {library?.editions.map((edition) => <div className="settings-edition" key={edition.id}>
            <span><strong>{edition.title}</strong><small>{edition.language}{edition.copyright ? ` · ${edition.copyright}` : ''}</small>
              {edition.error && <p className="error">{edition.error}</p>}</span>
            <button className="button button-outline compact" disabled={working} onClick={() => {
              if (window.confirm(`Remove ${edition.title} from this Presenter? The original file and current Live output remain unchanged.`))
                void bibleAction(() => window.presenter.removeBible(edition.id), 'Bible removed from this Presenter.');
            }}>Remove</button></div>)}
          <div className="settings-fields"><label className="select-label">Bible language<select value={language}
            onChange={(event) => { const next = languages.find((item) => item === event.target.value); if (next) setLanguage(next); }}>
            {languages.map((item) => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}</select></label>
            <button className="button button-outline compact" disabled={working || !library}
              onClick={() => void bibleAction(() => window.presenter.importBible(language), 'Bible added.')}>Choose Bible file</button></div>
        </section>
        <section className="settings-section"><h3>Primary and secondary</h3><p className="muted">Verify the book order and corresponding verse meanings before saving.</p>
          <div className="settings-fields">{([[primary, setPrimary, 'Primary Bible'], [secondary, setSecondary, 'Secondary Bible']] as const).map(([value, update, label]) =>
            <label className="select-label" key={label}>{label}<select disabled={working} value={value} onChange={(event) => { update(event.target.value); setConfirmed(false); }}>
              <option value="">Choose Bible</option>{library?.editions.map((edition) => <option key={edition.id} value={edition.id} disabled={!!edition.error}>{edition.title}</option>)}</select></label>)}</div>
          {primary && primary === secondary && <p className="warning">Choose two different Bibles.</p>}
          <label className="confirmation"><input type="checkbox" checked={confirmed} disabled={working} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I verified the book order and corresponding verse meanings.</span></label>
          <button className="button button-primary compact" disabled={working || !confirmed || !primary || !secondary || primary === secondary}
            onClick={() => void bibleAction(() => window.presenter.setBibleRoles(primary, secondary, confirmed), 'Bible pair saved.')}>Save Bibles</button>
        </section>
      </div>
      <div id="settings-panel-Songs" role="tabpanel" aria-labelledby="settings-tab-Songs" hidden={tab !== 'Songs'}>
        <section className="settings-section"><h2>Song library</h2><p className="muted">Manage songs, local reviews, hidden songs and the schedule in Songs.</p>
          <button className="button button-outline compact" onClick={() => props.navigate('songs')}>Open Songs</button></section>
        <section className="settings-section"><h3>Import, backup &amp; restore</h3><p className="muted">Merge preserves absent songs and local edits. Replacement, restore and reset require review and confirmation.</p>
          <p className="muted">Song backups include local edits, reviews, flags, hidden songs and the song schedule, not Bibles, media or credentials.</p>
          <button className="button button-outline compact" onClick={props.openMaintenance}>Open import &amp; backup</button></section>
        <section className="settings-section"><h3>Live safeguards</h3><p className="muted">Live is a snapshot. Songs exceeding 1,000 slides cannot go Live. Complete support for larger website songs remains unresolved; no silent truncation is permitted.</p></section>
      </div>
      <div id="settings-panel-Sync" role="tabpanel" aria-labelledby="settings-tab-Sync" hidden={tab !== 'Sync'}>
        <section className="settings-section"><h2>Website sync</h2><p className="muted">Downloading songs is manual. Review and confirm the merge in Songs &gt; Import &amp; backup.</p>
          <p className="muted">The download-only sync includes shared unpublished songs, excludes retired songs from new exports and never deletes absent copies or overwrites local edits.</p>
          <p className="muted">Check and review media separately in Media. After a website restore, the Owner coordinates Presenter review manually.</p>
          <label className="select-label">Website address<input type="url" value={endpoint} disabled={syncBusy}
            onChange={(event) => setEndpoint(event.target.value)} placeholder="HTTPS address supplied by the Owner" /></label>
          <button className="button button-outline compact" disabled={syncBusy || !endpoint.trim()} onClick={async () => {
            setSyncBusy(true); setSyncError(''); setSyncMessage('');
            try {
              const status = await window.presenter.configureWebsiteSync(endpoint, '');
              setEndpoint(status.endpoint); setSyncMessage('Website address saved locally. No connection or branch key has been verified.');
            } catch (reason) { setSyncError(reason instanceof Error ? reason.message : String(reason)); }
            finally { setSyncBusy(false); }
          }}>Save website address</button>
          <p className="muted">Save the branch key below first. Saving an address makes no network request. When you sync, the saved branch key is sent to this website address.</p>
          {syncError && <p className="error" role="alert">{syncError}</p>}{syncMessage && <p role="status">{syncMessage}</p>}
        </section>
        <MediaSettings library={props.mediaLibrary} busy={props.mediaBusy} performMedia={props.performMedia} section="sync" />
      </div>
      <div id="settings-panel-Remote" role="tabpanel" aria-labelledby="settings-tab-Remote" hidden={tab !== 'Remote'}>
        {tab === 'Remote' && <RemoteAccessSettings />}
      </div>
      <div id="settings-panel-Keyboard" role="tabpanel" aria-labelledby="settings-tab-Keyboard" hidden={tab !== 'Keyboard'}>
        {tab === 'Keyboard' && <KeyboardSettings />}
      </div>
    </div>
  </section>;
}

function RemoteAccessSettings() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const refreshId = useRef(0);

  useEffect(() => {
    let active = true;
    window.presenter.remoteCodeConfigured().then((value) => { if (active) setConfigured(value); })
      .catch((reason: unknown) => { if (active) setError(`Could not load remote code status: ${reason instanceof Error ? reason.message : String(reason)}`); });
    const reload = () => {
      const request = ++refreshId.current;
      window.presenter.getRemoteStatus().then((value) => {
        if (active && request === refreshId.current) {
          setStatus(value);
          setAddress((current) => value.address ?? (value.addresses.includes(current) ? current : value.addresses[0] ?? ''));
        }
      }).catch((reason: unknown) => {
        if (active && request === refreshId.current) setError(`Could not load remote status: ${reason instanceof Error ? reason.message : String(reason)}`);
      });
    };
    const unsubscribe = window.presenter.onRemoteChanged(reload);
    reload();
    return () => { active = false; refreshId.current += 1; unsubscribe(); };
  }, []);

  async function remoteAction(action: () => Promise<RemoteStatus>, notice: string) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const value = await action();
      refreshId.current += 1;
      setStatus(value);
      setAddress((current) => value.address ?? (value.addresses.includes(current) ? current : value.addresses[0] ?? ''));
      setMessage(notice);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function save() {
    if (busy) return;
    setError(''); setMessage('');
    if (code !== confirmation) { setError('The codes do not match.'); return; }
    if (configured && !window.confirm('Changing the code revokes all approved devices. They must reconnect and be approved again. Continue?')) return;
    setBusy(true);
    try {
      setConfigured(await window.presenter.saveRemoteCode(code));
      setCode(''); setConfirmation('');
      setMessage('Code saved. Any previously approved devices must reconnect and be approved again.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  return <section className="settings-section">
    <h2>Remote access</h2>
    <p className="warning">Remote control, OBS outputs and Projector Mirror are in local testing. Verify behavior on the target network, OBS and projector before use.</p>
    <p className="muted">The local HTTP connection does not encrypt the code or remote traffic. Use a restricted staff-only network. HTTPS is future work.</p>
    <p>{configured === null ? 'Checking code status...' : configured ? 'A remote code is saved on this Windows account.' : 'No remote code is saved.'}</p>
    <div className="settings-fields">
      <label className="select-label">{configured ? 'New code' : 'Set code'}<input type="password" autoComplete="new-password" value={code}
        minLength={4} maxLength={128} disabled={busy || configured === null} onChange={(event) => setCode(event.target.value)} /></label>
      <label className="select-label">Confirm code<input type="password" autoComplete="new-password" value={confirmation}
        minLength={4} maxLength={128} disabled={busy || configured === null} onChange={(event) => setConfirmation(event.target.value)} /></label>
      <button type="button" className="button button-primary compact" disabled={busy || configured === null || code.length < 4 || !confirmation}
        onClick={() => void save()}>{busy ? 'Saving...' : 'Save code'}</button>
    </div>
    <p className="muted">Use 4 to 128 characters. The code is protected by Windows secure storage and is not included in song backups.</p>
    <h3>Remote service</h3>
    <div className="settings-fields">
      <label className="select-label">Network address<select value={address} disabled={busy || !status || status.running}
        onChange={(event) => setAddress(event.target.value)}>
        {status?.addresses.map((item) => <option key={item} value={item}>{item}{item === '127.0.0.1' ? ' · this computer only' : ''}</option>)}
      </select></label>
      <button type="button" className="button button-primary compact" disabled={busy || !status || (!status.running && (!configured || !address))}
        onClick={() => status && void remoteAction(async () => {
          if (status.running) return window.presenter.stopRemote();
          const next = await window.presenter.startRemote(address);
          try { localStorage.setItem(remoteAddressKey, address); }
          catch { setError('Remote started, but the network address could not be saved for next time.'); }
          return next;
        },
          status.running ? 'Remote service stopped.' : 'Remote service started. Approve devices below.')}>
        {status?.running ? 'Stop Remote' : 'Start Remote'}
      </button>
    </div>
    {status?.running && <p>Listening at <code>{status.url}</code>{status.address === '127.0.0.1' && ' · accessible on this computer only'}</p>}
    {status?.running && status.address === '127.0.0.1' && <p className="warning">A phone cannot use the loopback address. Stop Remote and choose the laptop's network address to display a QR code.</p>}
    {status?.running && status.url && status.address !== '127.0.0.1' && <RemoteQr url={status.url} />}
    <h3>Projector Mirror</h3>
    <label className="confirmation"><input type="checkbox" checked={status?.mirrorEnabled ?? false} disabled={busy || !status}
      onChange={(event) => {
        const enabled = event.target.checked;
        void remoteAction(() => window.presenter.setMirrorEnabled(enabled), enabled ? 'Projector Mirror turned on.' : 'Projector Mirror turned off.');
      }} />Enable Projector Mirror</label>
    <p className="muted">Shows the projector picture in OBS or a browser. Leave it off when not needed to reduce load on this computer.{status?.mirrorEnabled && !status.running ? ' Start Remote to use it.' : ''}</p>
    {status?.url && status.mirrorEnabled && <div>
      <p>Projector Mirror: <code>{new URL(status.url).origin}/mirror</code></p>
      <p>Separate mirror monitor: <code>{new URL(status.url).origin}/mirror-monitor</code></p>
      <p className="muted">Picture only, up to 5 frames per second. The mirror freezes if its connection fails; keep the monitor visible outside the broadcast. High-resolution capture can increase network and GPU load.</p>
    </div>}
    {status?.url && <button type="button" className="button button-outline compact" onClick={() => {
      if (status.url) void navigator.clipboard.writeText(status.url).then(() => setMessage('Remote address copied.'))
        .catch(() => setError('Could not copy the address. Select it above and copy it manually.'));
    }}>Copy remote address</button>}
    {status?.error && <p className="error" role="alert">{status.error}</p>}
    <p className="muted">Listening does not verify Wi-Fi reachability. Changing the code revokes all approvals.</p>
    <section className="settings-device-list" aria-label="Remote devices">
    <h3>Remote devices</h3>
    <p className="muted">Approval shows access rights, not whether a device is currently online.</p>
    <h4>Approval requests</h4>
    {status && status.pending.length === 0 && <p className="muted">No pending requests.</p>}
    {status?.pending.map((request) => <div className="settings-edition" key={request.id}>
      <span><strong>{request.name}</strong><small>Waiting for laptop approval</small></span>
      <button type="button" className="button button-outline compact" disabled={busy}
        onClick={() => void remoteAction(() => window.presenter.approveRemoteRequest(request.id, 'view'), 'Device approved for viewing.')}>View only</button>
      <button type="button" className="button button-outline compact" disabled={busy}
        onClick={() => void remoteAction(() => window.presenter.approveRemoteRequest(request.id, 'control'), 'Device approved for control.')}>Control</button>
      <button type="button" className="button button-outline compact" disabled={busy}
        onClick={() => void remoteAction(() => window.presenter.denyRemoteRequest(request.id), 'Request declined.')}>Decline</button>
    </div>)}
    <h4>Approved devices</h4>
    {status && status.devices.length === 0 && <p className="muted">No approved devices.</p>}
    {status?.devices.map((device) => <div className="settings-edition" key={device.id}>
      <span><strong>{device.name}</strong><small>{device.role === 'control' ? 'Control' : 'View only'}</small></span>
      <button type="button" className="button button-outline compact" disabled={busy} onClick={() => {
        if (window.confirm(`Revoke access for ${device.name}?`)) void remoteAction(() => window.presenter.revokeRemoteDevice(device.id), 'Device access revoked.');
      }}>Revoke</button>
    </div>)}
    </section>
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    <ObsSettings remoteUrl={status?.url ?? null} />
  </section>;
}
