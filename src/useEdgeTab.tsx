import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import './edge-tab.css';

type Edge = 'left' | 'right' | 'bottom';
type Position = { edge: Edge; fraction: number };
type Bounds = { width: number; height: number; top: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function initialPosition(key: string, fallback: Position, name: string): { position: Position; error: string } {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { position: fallback, error: '' };
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('edge' in value) || !('fraction' in value) ||
        (value.edge !== 'left' && value.edge !== 'right' && value.edge !== 'bottom') ||
        typeof value.fraction !== 'number' || !Number.isFinite(value.fraction) || value.fraction < 0 || value.fraction > 1) {
      throw new Error('Invalid position');
    }
    return { position: { edge: value.edge, fraction: value.fraction }, error: '' };
  } catch {
    return { position: fallback, error: `The saved ${name} tab position could not be loaded.` };
  }
}

function measure(): Bounds {
  const bar = document.querySelector('.quick-bar');
  return { width: window.innerWidth, height: window.innerHeight,
    top: clamp(bar?.getBoundingClientRect().bottom ?? 0, 0, window.innerHeight) };
}

function point(position: Position, bounds: Bounds) {
  if (position.edge === 'bottom') return {
    x: position.fraction * Math.max(0, bounds.width - 76), y: Math.max(bounds.top, bounds.height - 22), width: 76, height: 22,
  };
  return { x: position.edge === 'left' ? 0 : Math.max(0, bounds.width - 22),
    y: bounds.top + position.fraction * Math.max(0, bounds.height - bounds.top - 76), width: 22, height: 76 };
}

function nearestPosition(x: number, y: number, bounds: Bounds): Position {
  const edge: Edge = y >= bounds.top && bounds.height - y <= Math.min(x, bounds.width - x) ? 'bottom'
    : x < bounds.width / 2 ? 'left' : 'right';
  return edge === 'bottom'
    ? { edge, fraction: clamp((x - 38) / Math.max(1, bounds.width - 76), 0, 1) }
    : { edge, fraction: clamp((y - bounds.top - 38) / Math.max(1, bounds.height - bounds.top - 76), 0, 1) };
}

export function useEdgeTab(storageKey: string, fallback: Position, name: string) {
  const [saved, setSaved] = useState(() => initialPosition(storageKey, fallback, name));
  const [bounds, setBounds] = useState(measure);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [panelHeight, setPanelHeight] = useState(0);
  const handle = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; original: Position; moved: boolean } | null>(null);
  const positionRef = useRef(saved.position);
  const dragged = useRef(false);

  useEffect(() => {
    const update = () => setBounds(measure());
    const observer = new ResizeObserver(update);
    const bar = document.querySelector('.quick-bar');
    if (bar) observer.observe(bar);
    window.addEventListener('resize', update);
    update();
    return () => { observer.disconnect(); window.removeEventListener('resize', update); };
  }, []);
  useLayoutEffect(() => {
    if (!panel) return;
    const update = () => setPanelHeight(panel.getBoundingClientRect().height);
    const observer = new ResizeObserver(update);
    observer.observe(panel);
    update();
    return () => observer.disconnect();
  }, [panel]);

  // Keeps a dropped tab from covering another one.
  function clearOfOthers(position: Position): Position {
    const others = [...document.querySelectorAll('.edge-tab')].filter((tab) => tab !== handle.current)
      .map((tab) => tab.getBoundingClientRect());
    const overlaps = (next: Position) => {
      const box = point(next, bounds);
      return others.some((other) => box.x < other.right + 4 && box.x + box.width + 4 > other.left &&
        box.y < other.bottom + 4 && box.y + box.height + 4 > other.top);
    };
    if (!overlaps(position)) return position;
    for (let step = 1; step <= 20; step++) {
      for (const fraction of [position.fraction - step / 20, position.fraction + step / 20]) {
        const next = { edge: position.edge, fraction };
        if (fraction >= 0 && fraction <= 1 && !overlaps(next)) return next;
      }
    }
    return position;
  }
  function setPosition(position: Position, persist: boolean) {
    positionRef.current = position;
    if (!persist) { setSaved((current) => ({ ...current, position })); return; }
    try {
      localStorage.setItem(storageKey, JSON.stringify(position));
      setSaved({ position, error: '' });
    } catch { setSaved({ position, error: `The ${name} tab moved, but its position could not be saved.` }); }
  }

  const location = point(saved.position, bounds);

  return {
    handle, panel, setPanel, error: saved.error,
    focusHandle: () => requestAnimationFrame(() => handle.current?.focus({ preventScroll: true })),
    handleProps: (open: () => void) => ({
      ref: handle,
      style: { left: location.x, top: location.y },
      title: 'Click to open; drag to move along the left, right or bottom edge.',
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0) return;
        dragged.current = false;
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, original: positionRef.current, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
        const current = drag.current;
        if (!current || current.id !== event.pointerId) return;
        if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 8) return;
        current.moved = true;
        dragged.current = true;
        setPosition(nearestPosition(event.clientX, event.clientY, bounds), false);
      },
      onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
        const current = drag.current;
        if (current?.id === event.pointerId && current.moved) setPosition(clearOfOthers(positionRef.current), true);
        drag.current = null;
      },
      onPointerCancel: () => { if (drag.current?.moved) setPosition(drag.current.original, false); drag.current = null; dragged.current = false; },
      onLostPointerCapture: () => { drag.current = null; },
      onClick: () => { if (!dragged.current) open(); dragged.current = false; },
    }),
    className: `edge-tab edge-${saved.position.edge}`,
    panelStyle: (maxWidth: number): CSSProperties => {
      const width = Math.min(maxWidth, Math.max(0, bounds.width - 20));
      const { edge } = saved.position;
      const left = edge === 'left' ? location.x + location.width + 10
        : edge === 'right' ? location.x - width - 10 : location.x + location.width / 2 - width / 2;
      const top = edge === 'bottom' ? location.y - panelHeight - 10 : location.y + location.height / 2 - panelHeight / 2;
      return { left: clamp(left, 10, Math.max(10, bounds.width - width - 10)),
        top: clamp(top, bounds.top + 6, Math.max(bounds.top + 6, bounds.height - panelHeight - 6)),
        maxHeight: Math.max(0, bounds.height - bounds.top - 12) };
    },
    moveButtons: <div className="edge-position"><span>Move tab:</span>{(['left', 'right', 'bottom'] as const).map((edge) =>
      <button type="button" className="button button-outline compact" key={edge} aria-pressed={saved.position.edge === edge}
        onClick={() => setPosition(clearOfOthers({ edge, fraction: fallback.fraction }), true)}>{edge}</button>)}</div>,
  };
}
