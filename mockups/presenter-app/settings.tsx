import React, { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { BibleLanguage, BibleLibrary, BibleRole, DisplayInfo, ProjectionState, SlideAppearance } from '../../shared/display';
import { Slide } from '../../src/Slide';

type SettingsProps = {
  children: React.ReactNode;
  initialTab: 'Display' | 'Bible';
  displays: DisplayInfo[] | null;
  selectedDisplay: number | null;
  setSelectedDisplay: (id: number) => void;
  displayError: string | null;
  loadingDisplays: boolean;
  refreshDisplays: () => Promise<void>;
  active: boolean;
  busy: boolean;
  projection: ProjectionState | null;
  perform: (action: () => Promise<ProjectionState>) => Promise<void>;
  verseRole: BibleRole;
  setVerseRole: (role: BibleRole) => void;
  referenceRole: BibleRole;
  setReferenceRole: (role: BibleRole) => void;
  appearance: SlideAppearance;
  changeAppearance: (value: SlideAppearance) => void;
  draft: string;
  setDraft: (value: string) => void;
  navigate: (page: 'bible' | 'songs' | 'media') => void;
};

const tabs = ['Display', 'Bible', 'Songs', 'Sync', 'Keyboard'] as const;
type Tab = typeof tabs[number];
const languages: BibleLanguage[] = ['tamil', 'english', 'malayalam', 'hindi', 'telugu'];
function role(value: string): BibleRole {
  if (value === 'primary' || value === 'secondary' || value === 'both') return value;
  throw new Error('Invalid Bible output role.');
}

export function MockSettings(props: SettingsProps) {
  const [tab, setTab] = useState<Tab>(props.initialTab);
  const [library, setLibrary] = useState<BibleLibrary | null>(null);
  const [primary, setPrimary] = useState('');
  const [secondary, setSecondary] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [language, setLanguage] = useState<BibleLanguage>('tamil');
  const [bibleBusy, setBibleBusy] = useState(false);
  const [bibleMessage, setBibleMessage] = useState('');
  const [bibleError, setBibleError] = useState('');
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncAddress, setSyncAddress] = useState('https://example.invalid');

  function acceptBible(next: BibleLibrary) {
    setLibrary(next); setPrimary(next.primaryId ?? ''); setSecondary(next.secondaryId ?? ''); setConfirmed(false);
  }
  useEffect(() => {
    let active = true;
    window.presenter.getBibleLibrary().then((next) => { if (active) acceptBible(next); })
      .catch((failure: unknown) => { if (active) setBibleError(`Could not load Bibles: ${String(failure)}`); });
    return () => { active = false; };
  }, []);

  async function bibleAction(action: () => Promise<BibleLibrary | null>, success: string) {
    setBibleBusy(true); setBibleError(''); setBibleMessage('');
    try {
      const next = await action();
      if (next) { acceptBible(next); window.dispatchEvent(new Event('mock-bibles-changed')); setBibleMessage(success); }
    } catch (failure) { setBibleError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBibleBusy(false); }
  }
  function openMaintenance() {
    flushSync(() => props.navigate('songs'));
    const manage = Array.from(document.querySelectorAll<HTMLButtonElement>('[aria-label="Song controls"] button'))
      .find((button) => button.textContent?.trim() === 'Manage songs');
    if (!manage) { setSyncError('Could not open song management in the mock.'); return; }
    flushSync(() => manage.click());
    const importButton = Array.from(document.querySelectorAll<HTMLButtonElement>('[aria-label="Manage songs"] button'))
      .find((button) => button.textContent?.trim() === 'Import & backup');
    importButton?.click();
  }
  function tabKeys(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault(); setTab(tabs[next]); document.getElementById(`mock-tab-${tabs[next]}`)?.focus();
  }
  const output = props.projection;
  return <section className="settings-page mock-settings" aria-labelledby="mock-settings-title">
    <p className="eyebrow">PREFERENCES</p><h1 id="mock-settings-title">Settings</h1>
    <p className="muted mock-settings-intro">Manage this Presenter. Changes in this mock are temporary and reset on reload.</p>
    <div className="mock-settings-tabs" role="tablist" aria-label="Settings sections">
      {tabs.map((name, index) => <button key={name} id={`mock-tab-${name}`} role="tab" type="button"
        aria-selected={tab === name} aria-controls={`mock-settings-${name}`} tabIndex={tab === name ? 0 : -1}
        onKeyDown={(event) => tabKeys(event, index)} onClick={() => setTab(name)}>{name}</button>)}
    </div>
    <div className="mock-settings-body" data-settings-tab={tab}>
      <div id="mock-settings-Display" role="tabpanel" aria-labelledby="mock-tab-Display" hidden={tab !== 'Display'}>
        <div className="mock-settings-section"><h2>Display &amp; output</h2><p className="muted">Choose the output screen and check what the projector will show.</p>
          <div className="mock-inline-heading"><h3>Connected screens</h3><button className="button button-outline compact" disabled={props.loadingDisplays}
            onClick={() => void props.refreshDisplays()}>Refresh</button></div>
          {props.displayError && <p className="error" role="alert">{props.displayError}</p>}
          {props.displays?.length === 0 && <p className="warning">No displays detected.</p>}
          <fieldset className="mock-settings-displays" disabled={props.active || props.busy}>
            <legend>Output screen {props.active && '· stop output to change'}</legend>
            {props.displays?.map((display) => <label key={display.id}><input type="radio" name="settings-output-screen"
              checked={props.selectedDisplay === display.id} onChange={() => {
                props.setSelectedDisplay(display.id);
                window.dispatchEvent(new CustomEvent('mock-screen-choice', { detail: display.id }));
              }} />
              <span><strong>{display.label}</strong><small>{display.width} × {display.height}{display.isPrimary ? ' · Primary screen' : ' · External screen'}</small></span></label>)}
          </fieldset>
          {props.displays?.find((display) => display.id === props.selectedDisplay)?.isPrimary && <p className="warning">Output may cover your controls on the primary screen.</p>}
          <p className="muted">Starting output opens the screen selector. After Stop, the last Live output may return.</p>
        </div>
        <div className="mock-settings-section"><h3>Text appearance</h3><p className="muted">Applies when content is next sent Live; the current output is unchanged.</p>
          <div className="mock-settings-fields"><label className="select-label">Output font<select value={props.appearance.font}
            onChange={(event) => { const font = event.target.value; if (font === 'baloo' || font === 'noto' || font === 'inter') props.changeAppearance({ ...props.appearance, font }); }}>
            <option value="baloo">Baloo Thambi 2</option><option value="noto">Noto Sans Tamil</option><option value="inter">Inter</option></select></label>
            <label className="confirmation"><input type="checkbox" checked={props.appearance.shadow}
              onChange={(event) => props.changeAppearance({ ...props.appearance, shadow: event.target.checked })} /><span>Subtle text shadow</span></label></div>
        </div>
        <div className="mock-settings-section"><h3>Quick type &amp; output preview</h3>
          <p className="muted">Typing is private. Showing the practice slide replaces Live output.</p>
          <div className="mock-preview-grid"><div><label className="select-label">Practice text
            <textarea rows={3} maxLength={200} value={props.draft} onChange={(event) => props.setDraft(event.target.value)} /></label>
            <p className="muted">Up to 200 characters and 8 lines.</p>
            <strong>Practice preview</strong><Slide className="slide-preview" label="Practice slide preview" text={props.draft} appearance={props.appearance} />
            <button className="button button-outline compact" disabled={props.busy || !props.active || !props.draft.trim()}
              onClick={() => void props.perform(() => window.presenter.showProjection(props.draft))}>Show practice slide Live</button></div>
            <div><strong>Current output</strong><Slide className="slide-preview" label="Settings live output preview"
              text={output?.status === 'live' ? output.text : output?.status === 'blank' ? null : 'Output closed'}
              bible={output?.status === 'live' ? output.bible : null} media={output?.status === 'live' ? output.media : null}
              background={output?.status === 'live' ? output.background : null} backgroundColor={output?.status === 'live' ? output.backgroundColor : 'black'}
              appearance={output?.status === 'live' ? output.song?.appearance : undefined} logo={output?.status === 'live' ? output.logo : undefined} playbackId={output?.playbackId} /></div></div>
        </div>
        <div className="mock-settings-section"><h3>Backgrounds &amp; service media</h3>
          <p className="muted">Choose backgrounds, manage local media and assign service screens in the Media workspace.</p>
          <button className="button button-outline compact" onClick={() => props.navigate('media')}>Open Media</button></div>
      </div>
      <div id="mock-settings-Bible" role="tabpanel" aria-labelledby="mock-tab-Bible" hidden={tab !== 'Bible'}>
        <div className="mock-settings-section"><h2>Bible settings</h2><p className="muted">Master Bible pair and projector preferences. The Bible workspace keeps its quick settings.</p>
          {bibleError && <p className="error" role="alert">{bibleError}</p>}{bibleMessage && <p className="notice" role="status">{bibleMessage}</p>}
          <h3>Output language</h3><p className="muted">Changes apply to the next verse selected, not the current Live verse.</p>
          <div className="mock-settings-fields"><label className="select-label">Verse text<select value={props.verseRole} onChange={(event) => props.setVerseRole(role(event.target.value))}>
            <option value="primary">Primary only</option><option value="secondary">Secondary only</option><option value="both">Primary + secondary</option></select></label>
            <label className="select-label">Reference<select value={props.referenceRole} onChange={(event) => props.setReferenceRole(role(event.target.value))}>
              <option value="primary">Primary only</option><option value="secondary">Secondary only</option><option value="both">Primary + secondary</option></select></label></div>
        </div>
        <div className="mock-settings-section"><h3>Installed Bibles</h3><p className="muted">Choose authorized local editions. Files stay in their original location.</p>
          {library?.editions.map((edition) => <div className="mock-edition" key={edition.id}><span><strong>{edition.title}</strong><small>{edition.language}{edition.error ? ` · ${edition.error}` : ''}</small></span>
            <button className="button button-outline compact" disabled={bibleBusy} onClick={() => {
              if (window.confirm(`Remove ${edition.title} from the fictional library?`)) void bibleAction(() => window.presenter.removeBible(edition.id), 'Example Bible removed.');
            }}>Remove</button></div>)}
          <div className="mock-settings-fields"><label className="select-label">Bible language<select value={language}
            onChange={(event) => { const next = languages.find((value) => value === event.target.value); if (next) setLanguage(next); }}>
            {languages.map((value) => <option value={value} key={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></label>
            <button className="button button-outline compact" disabled={bibleBusy} onClick={() => void bibleAction(() => window.presenter.importBible(language), 'Example Bible added.')}>Choose Bible file</button></div>
        </div>
        <div className="mock-settings-section"><h3>Primary and secondary</h3><p className="muted">Verify that book order and verse meanings correspond before saving. Current Live output remains unchanged.</p>
          <div className="mock-settings-fields">{([[primary, setPrimary, 'Primary Bible'], [secondary, setSecondary, 'Secondary Bible']] as const).map(([value, setValue, label]) =>
            <label className="select-label" key={label}>{label}<select value={value} onChange={(event) => { setValue(event.target.value); setConfirmed(false); }}>
              <option value="">Choose Bible</option>{library?.editions.map((edition) => <option value={edition.id} key={edition.id} disabled={!!edition.error}>{edition.title}</option>)}</select></label>)}</div>
          <label className="confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I verified the book order and corresponding verse meanings.</span></label>
          <button className="button button-primary compact" disabled={bibleBusy || !confirmed || !primary || !secondary || primary === secondary}
            onClick={() => void bibleAction(() => window.presenter.setBibleRoles(primary, secondary, confirmed), 'Example Bible pair saved.')}>Save Bibles</button>
        </div>
      </div>
      <div id="mock-settings-Songs" role="tabpanel" aria-labelledby="mock-tab-Songs" hidden={tab !== 'Songs'}>
        <div className="mock-settings-section"><h2>Song library</h2><p className="muted">Manage songs, local reviews, hidden songs and the service schedule in the Songs workspace.</p>
          <button className="button button-outline compact" onClick={() => props.navigate('songs')}>Open Songs</button></div>
        <div className="mock-settings-section"><h3>Import, backup &amp; restore</h3><p className="muted">Merge keeps missing songs and local edits. Replacement, restore and reset require separate review and confirmation.</p>
          <p className="muted">Song backups include local edits, review data, hidden songs and the schedule—not Bibles, media or credentials.</p>
          <button className="button button-outline compact" onClick={openMaintenance}>Open import &amp; backup</button>
          {syncError && <p className="error" role="alert">{syncError}</p>}</div>
        <div className="mock-settings-section"><h3>Live safeguards</h3><p className="muted">Live is a snapshot and supports at most 1,000 slides. Website compatibility for larger songs remains unresolved.</p></div>
      </div>
      <div id="mock-settings-Sync" role="tabpanel" aria-labelledby="mock-tab-Sync" hidden={tab !== 'Sync'}>
        <div className="mock-settings-section"><h2>Website sync</h2><p className="muted">Manual, download-only sync is not verified or available in this mock. Never enter a real key.</p>
          <p className="muted">The branch shares one read-only credential; rotation affects every Presenter using it. Credentials are excluded from backups.</p>
          <p className="muted">The shared library includes unpublished songs; retired songs are excluded from new exports. Missing songs and local edits are not deleted.</p>
          <label className="select-label">Example website address<input type="url" value={syncAddress}
            onChange={(event) => setSyncAddress(event.target.value)} /></label>
          <div className="mock-settings-fields"><button className="button button-outline compact" disabled={syncBusy} onClick={async () => {
            setSyncBusy(true); setSyncError(''); setSyncMessage('');
            try {
              if (syncAddress !== 'https://example.invalid') throw new Error('Mock only: use https://example.invalid; never enter a real address.');
              await window.presenter.configureWebsiteSync(syncAddress, '');
              setSyncMessage('Example address saved in memory only. No connection has been verified.');
            } catch (failure) { setSyncError(failure instanceof Error ? failure.message : String(failure)); }
            finally { setSyncBusy(false); }
          }}>Save example address</button>
          <button className="button button-outline compact" disabled={syncBusy} onClick={async () => {
            setSyncBusy(true); setSyncError(''); setSyncMessage('');
            try { await window.presenter.stageWebsiteSongSync(); setSyncMessage('Example download staged.'); }
            catch (failure) { setSyncError(failure instanceof Error ? failure.message : String(failure)); }
            finally { setSyncBusy(false); }
          }}>Try sync in mock</button></div>
          {syncError && <p className="error" role="alert">{syncError}</p>}{syncMessage && <p role="status">{syncMessage}</p>}
          <p className="muted">Media sync and category selection remain proposed, not implemented here. After a website restore, the Owner coordinates Presenter review manually.</p>
        </div>
      </div>
      <div id="mock-settings-Keyboard" role="tabpanel" aria-labelledby="mock-tab-Keyboard" hidden={tab !== 'Keyboard'}>
        <div className="mock-keyboard-slot" />
      </div>
      <div className="mock-existing-settings">{props.children}</div>
    </div>
  </section>;
}
