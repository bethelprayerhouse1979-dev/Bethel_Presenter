import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

// Intro and Outro stay put; everything between them scrolls when it does not fit.
export function ServiceStrip({ first, last, liveKey, children }: { first: ReactNode; last: ReactNode; liveKey?: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ over: false, left: false, right: false, liveLeft: false, liveRight: false });

  function measure() {
    const element = track.current;
    if (!element) return;
    const max = element.scrollWidth - element.clientWidth;
    const view = element.getBoundingClientRect();
    const live = element.querySelector('[aria-pressed="true"]')?.getBoundingClientRect();
    const next = {
      over: max > 1, left: element.scrollLeft > 2, right: element.scrollLeft < max - 2,
      liveLeft: Boolean(live && live.left < view.left - 2), liveRight: Boolean(live && live.right > view.right + 2),
    };
    setEdges((previous) => Object.entries(next).every(([key, value]) => previous[key as keyof typeof next] === value) ? previous : next);
  }
  const page = (direction: 1 | -1) => track.current?.scrollBy({ left: direction * track.current.clientWidth * .7, behavior: 'smooth' });

  useEffect(measure);
  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // React registers wheel listeners as passive, which cannot redirect a vertical wheel sideways.
    const wheel = (event: WheelEvent) => {
      if (element.scrollWidth <= element.clientWidth) return;
      event.preventDefault();
      element.scrollLeft += event.deltaY + event.deltaX;
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => { observer.disconnect(); element.removeEventListener('wheel', wheel); };
  }, []);
  useEffect(() => {
    track.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [liveKey]);

  const arrow = (direction: 1 | -1, enabled: boolean, live: boolean) => edges.over &&
    <button type="button" className={`qs-nav${live ? ' has-live' : ''}`} disabled={!enabled} onClick={() => page(direction)}
      aria-label={`${direction < 0 ? 'Earlier' : 'Later'} service shortcuts${live ? ', includes the Live item' : ''}`}>
      {direction < 0 ? '‹' : '›'}</button>;

  return <div className="qs-strip">
    <div className="qs-end">{first}</div>
    <div className="qs-middle">
      {arrow(-1, edges.left, edges.liveLeft)}
      <div ref={track} className={`qs-track${edges.left ? ' fade-l' : ''}${edges.right ? ' fade-r' : ''}`} onScroll={measure}>{children}</div>
      {arrow(1, edges.right, edges.liveRight)}
    </div>
    <div className="qs-end">{last}</div>
  </div>;
}
