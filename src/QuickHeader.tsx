import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { serviceLabels, serviceSlots } from '../shared/display';
import type { MediaLibrary, ProjectionState, ServiceSlot } from '../shared/display';
import { ServiceStrip } from './ServiceStrip';
import './quick.css';

const paths: Record<ServiceSlot | 'remote' | 'obs' | 'chat' | 'requests' | 'stage' | 'output' | 'projector' | 'gear' | 'pin' | 'quick' | 'order', ReactNode> = {
  intro: <path d="M5 4v16M9 5l11 7-11 7z" />,
  offering: <path d="M12 8c-3-6-9-2-4 2l4 3 4-3c5-4-1-8-4-2zM3 17h4l4 3h6l4-4" />,
  testimonies: <path d="M4 5h16v11H9l-5 4zm4 4h8m-8 3h5" />,
  godsWord: <path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zm0 0v14" />,
  dedication: <path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.3 6-5.4-3-5.4 3 1.3-6-4.5-4.1 6-.7z" />,
  weddingBanns: <><circle cx="9" cy="14" r="6" /><circle cx="15" cy="14" r="6" /><path d="m10 4 2 3 2-3z" /></>,
  prayer: <path d="M12 3v18M6 9h12" />,
  announcement: <path d="M3 10v4h4l9 5V5l-9 5H3zm4 4 2 6m10-11a5 5 0 0 1 0 6" />,
  communion: <path d="M6 4h12c0 5-2 8-6 8S6 9 6 4zm6 8v7m-4 1h8" />,
  monthlyPromise: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-12 4h2v3H9z" /></>,
  yearlyPromise: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m4 3v5m4-5v5" /></>,
  specialNotice: <path d="M12 3 2 20h20L12 3zm0 6v5m0 3h.01" />,
  outro: <path d="M19 4v16M4 5l11 7-11 7z" />,
  remote: <><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M10 5h4m-3 14h2" /></>,
  obs: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3" /><path d="M12 3v6m8 7-5-3M4 16l5-3" /></>,
  chat: <path d="M4 5h16v12H9l-5 3V5zm4 4h8m-8 4h5" />,
  requests: <><circle cx="10" cy="8" r="3" /><path d="M4 19c0-4 2-6 6-6 2 0 3.5.5 4.5 1.5M18 11v6m-3-3h6" /></>,
  stage: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M12 16v4m-4 0h8M8 10h8" /></>,
  output: <path d="M4 7h10m4 0h2M4 17h4m4 0h8M16 5v4M10 15v4" />,
  projector: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M12 16v4m-4 0h8m-4-13v6m-3-3h6" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></>,
  order: <path d="M4 6h2m3 0h11M4 12h2m3 0h11M4 18h2m3 0h11" />,
  pin: <path d="M9 4h6l-1 6 3 3H7l3-3-1-6zm3 9v7" />,
  quick: <><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></>,
};
const Icon = ({ name }: { name: keyof typeof paths }) => <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>;

const shortLabels: Partial<Record<ServiceSlot, string>> = {
  announcement: 'Announcements', monthlyPromise: 'Monthly', yearlyPromise: 'Yearly', specialNotice: 'Notice',
};

export interface ServiceStatus { label: string; on: boolean; disabled: boolean; error: boolean; description: string;
  /** Resolves true when it opened something the Controls panel would cover. */
  toggle: () => boolean | Promise<boolean> }

function Tile({ icon, label, name, count, pressed, warn, error, disabled, title, onClick }: {
  icon: keyof typeof paths; label: string; name?: string; count?: number; pressed?: boolean; warn?: boolean; error?: boolean;
  disabled?: boolean; title?: string; onClick: () => void;
}) {
  return <button type="button" className={`qs-tile${warn ? ' is-warn' : ''}${error ? ' is-error' : ''}`} aria-label={name} aria-pressed={pressed}
    data-tile={icon} disabled={disabled} title={title ?? label} onClick={onClick}>
    <Icon name={icon} /><span>{label}</span>{Boolean(count) && <b>{count}</b>}
  </button>;
}

export function QuickHeader(props: {
  theme: 'light' | 'dark'; changeTheme: () => void; toggleMenu: () => void; menuOpen: boolean; goHome: () => void;
  projection: ProjectionState | null; busy: boolean; perform: (action: () => Promise<ProjectionState>) => Promise<boolean>;
  startOutput: () => void; startDisabled: boolean; library: MediaLibrary | null; openMedia: () => void;
  remote: ServiceStatus; obs: ServiceStatus & { lost: boolean }; obsPopover: ReactNode; chat: ServiceStatus;
  requests: number; openRequests: () => void; openStage: () => void; openOutputSettings: () => void; openService: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [armed, setArmed] = useState(false);
  const armedAt = useRef(0);
  const startedAt = useRef(0);
  const root = useRef<HTMLElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const { projection, library, busy, remote, obs, chat } = props;
  const status = projection?.status ?? 'stopped';
  const active = status !== 'stopped';
  const noProjector = active && projection?.displayId === null;

  useEffect(() => { setArmed(false); if (active) startedAt.current = Date.now(); }, [active]);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(timer);
  }, [armed]);
  useEffect(() => {
    if (!open || pinned) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); handle.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open, pinned]);

  // The short guards stop a double-click on Start from also arming or confirming Stop.
  function stop() {
    const now = Date.now();
    if (now - startedAt.current < 700) return;
    if (!armed) { armedAt.current = now; setArmed(true); return; }
    if (now - armedAt.current < 400) return;
    setArmed(false);
    void props.perform(() => window.presenter.stopProjection());
  }
  function run(action: () => void) { action(); if (!pinned) setOpen(false); }
  async function toggle(service: ServiceStatus) { if (await service.toggle() && !pinned) setOpen(false); }

  const dots = [remote, obs, chat];

  const liveSlot = serviceSlots.find((slot) => active && projection?.media && projection.media.id === library?.assignments[slot]);
  function serviceTile(slot: ServiceSlot) {
    const item = library?.items.find((entry) => entry.id === library.assignments[slot]);
    const onAir = active && Boolean(item) && projection?.media?.id === item?.id;
    return <Tile key={slot} icon={slot} label={shortLabels[slot] ?? serviceLabels[slot]} name={serviceLabels[slot]} pressed={onAir}
      disabled={!active || busy || !item}
      title={!item ? `${serviceLabels[slot]}: no media assigned` : !active ? `${serviceLabels[slot]}: start output first` : `${serviceLabels[slot]}: ${item.name}, goes straight to Live`}
      onClick={() => item && run(() => void props.perform(() => window.presenter.showMedia(item.id)))} />;
  }

  return <header className="quick-bar" ref={root}>
    <div className="qb-left">
      <button type="button" className="icon-button" aria-label="Navigation menu" aria-expanded={props.menuOpen} onClick={() => { setOpen(pinned); props.toggleMenu(); }}>☰</button>
      <button type="button" className="qb-brand" aria-label="Bethel Presenter · Home" onClick={props.goHome}>
        <img src="./assets/logo.png" alt="" /><strong>Bethel Prayer House</strong><small>Presenter</small>
      </button>
    </div>
    <button type="button" ref={handle} className="qb-handle" aria-expanded={open} aria-controls="quick-settings"
      title={dots.map((item) => item.description).join(' · ')} onClick={() => setOpen(!open)}>
      <Icon name="quick" /><span>Controls</span>
      <span className="qb-dots" aria-hidden="true">{dots.map((item) => <i key={item.label} data-on={item.on || undefined} />)}</span>
      {(obs.lost || dots.some((item) => item.error)) && <i className="qb-warn" title={obs.lost ? 'OBS connection lost' : 'A service needs attention'} />}
      {props.requests > 0 && <b title={`${props.requests} access request waiting`}>{props.requests}</b>}
      <svg className="qb-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <div className="qb-right">
      <button type="button" role="switch" aria-label="Dark mode" aria-checked={props.theme === 'dark'} className="theme-control" onClick={props.changeTheme}>
        <span className="qb-dark">Dark</span><span className="switch-track" aria-hidden="true"><span /></span></button>
      <button type="button" className={`qb-button qb-blank${status === 'blank' ? ' is-show' : ''}`} data-hidden={!active || undefined}
        disabled={!active || busy || (status === 'blank' && !projection?.pending)}
        onClick={() => void props.perform(() => status === 'blank' ? window.presenter.showOutput() : window.presenter.blankProjection())}>
        {status === 'blank' ? 'Show output' : 'Blank output'}</button>
      {active
        ? <button type="button" className={`qb-button qb-stop${armed ? ' is-armed' : ''}`} disabled={busy} onClick={stop}>
            <span aria-hidden="true">■</span> {armed ? 'Sure? Stop' : 'Stop output'}</button>
        : <button type="button" className="qb-button qb-start" disabled={props.startDisabled} onClick={() => { setOpen(pinned); props.startOutput(); }}>
            <span aria-hidden="true">▶</span> Start output</button>}
      <span className="qb-state" role="status">
        <span className="output-status" data-state={status}>{status === 'live' ? 'LIVE' : status === 'blank' ? 'BLANK' : 'OFF AIR'}</span>
        {noProjector && <small>OBS only</small>}
      </span>
    </div>

    {open && !pinned && <div className="qs-scrim" aria-hidden="true" onClick={() => setOpen(false)} />}
    {open && <section id="quick-settings" className="qs-panel" data-pinned={pinned || undefined} aria-label="Controls">
      <div className="qs-row" role="group" aria-label="Service shortcuts, sent directly to Live">
        <ServiceStrip liveKey={liveSlot} first={serviceTile('intro')} last={serviceTile('outro')}>
          {serviceSlots.filter((slot) => slot !== 'intro' && slot !== 'outro').map(serviceTile)}
        </ServiceStrip>
        <button type="button" className="qs-mini" title="Assign shortcuts in Media" aria-label="Assign shortcuts in Media" onClick={() => run(props.openMedia)}><Icon name="gear" /></button>
      </div>
      <div className="qs-row" role="group" aria-label="Connections and output">
        <div className="qs-tiles">
          <Tile icon="remote" label="Remote" name={remote.label} title={remote.description} pressed={remote.on} error={remote.error}
            disabled={remote.disabled} onClick={() => void toggle(remote)} />
          <Tile icon="obs" label={obs.lost ? 'OBS reconnecting' : 'OBS'} name={obs.label} title={obs.description} warn={obs.lost}
            pressed={obs.on} error={obs.error} disabled={obs.disabled} onClick={() => void toggle(obs)} />
          <Tile icon="chat" label="Chat" name={chat.label} title={chat.description} pressed={chat.on} error={chat.error}
            disabled={chat.disabled} onClick={() => void toggle(chat)} />
          <Tile icon="requests" label="Requests" name={`Access requests · ${props.requests} pending`} count={props.requests} onClick={() => run(props.openRequests)} />
          <Tile icon="order" label="Service order" onClick={() => run(props.openService)} />
          <Tile icon="stage" label="Stage view" onClick={() => run(props.openStage)} />
          <Tile icon="output" label="Output settings" onClick={() => run(props.openOutputSettings)} />
          {noProjector && <Tile icon="projector" label="Add projector" warn disabled={busy} onClick={() => run(props.startOutput)} />}
        </div>
        <button type="button" className="qs-mini" aria-pressed={pinned} title={pinned ? 'Unpin' : 'Keep open'} aria-label="Keep controls open"
          onClick={() => setPinned(!pinned)}><Icon name="pin" /></button>
      </div>
      {props.obsPopover}
    </section>}
  </header>;
}
