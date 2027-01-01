import { useEffect, useId, useRef, useState } from 'react';
import type { BibleFindResult, BibleFound } from '../shared/display';
import './service.css';

// One box for references ("jn 3 16", "யோவான் 3:16") and words. Enter picks; Enter again on the same verse can send it Live.
export function BibleFinder({ onPick, onAgain, againHint, pickHint, inputId }: {
  onPick: (found: BibleFound, pair: { primaryId: string; secondaryId: string }) => void;
  onAgain?: (found: BibleFound, pair: { primaryId: string; secondaryId: string }) => void;
  againHint?: string; pickHint: string; inputId?: string;
}) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{ query: string; found: BibleFindResult } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<{ query: string; found: BibleFound; pair: { primaryId: string; secondaryId: string } } | null>(null);
  const request = useRef(0), typing = useRef(0), box = useRef<HTMLDivElement>(null), list = useId();
  const items = result?.query === query ? [...result.found.references, ...result.found.matches] : [];

  async function find(value: string): Promise<BibleFindResult | null> {
    const current = ++request.current;
    try {
      const found = await window.presenter.findInBible(value);
      if (current !== request.current) return null;
      setResult({ query: value, found }); setActive(0); setError('');
      return found;
    } catch (reason) {
      if (current === request.current) setError(reason instanceof Error ? reason.message : String(reason));
      return null;
    }
  }
  useEffect(() => {
    request.current++;
    if (!query.trim()) { setResult(null); setError(''); return; }
    typing.current = window.setTimeout(() => void find(query), 160);
    return () => window.clearTimeout(typing.current);
  }, [query]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  useEffect(() => { document.getElementById(`${list}-${active}`)?.scrollIntoView({ block: 'nearest' }); }, [active, list]);

  function pick(found: BibleFound, pair: { primaryId: string; secondaryId: string }) {
    setOpen(false); setPicked({ query, found, pair });
    onPick(found, pair);
  }
  async function enter() {
    if (!open && onAgain && picked?.query === query && picked.found.verse !== null) { onAgain(picked.found, picked.pair); return; }
    if (items.length && result) { pick(items[active] ?? items[0], result.found); return; }
    if (!query.trim() || result?.query === query) return;
    // Enter came before the list did. Only a reference is certain enough to follow straight away.
    window.clearTimeout(typing.current);
    const found = await find(query);
    if (!found) return;
    if (found.references.length) pick(found.references[0], found); else setOpen(true);
  }

  return <div className="bible-finder" ref={box}>
    <input id={inputId} type="search" role="combobox" aria-label="Find a Bible passage" aria-expanded={open && items.length > 0} aria-controls={list}
      aria-activedescendant={open && items.length ? `${list}-${active}` : undefined} autoComplete="off" maxLength={200}
      placeholder="Go to jn 3 16, or search words" value={query}
      onChange={(event) => { setQuery(event.target.value); setPicked(null); setOpen(true); }} onFocus={() => {
        if (!picked) setOpen(true);
        // Reads the Bibles into memory now, so the first search does not have to wait for it.
        void window.presenter.findInBible('').catch(() => undefined);
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.repeat && event.key === 'Enter') return;
        if (event.key === 'Enter') { event.preventDefault(); void enter(); }
        else if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
        else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && items.length) {
          event.preventDefault(); setOpen(true);
          setActive((current) => Math.min(Math.max(current + (event.key === 'ArrowDown' ? 1 : -1), 0), items.length - 1));
        }
      }} />
    {!open && picked?.query === query && picked.found.verse !== null && againHint && <small className="finder-hint" role="status">{againHint}</small>}
    {open && query.trim() && (error || result?.query === query) && <div className="finder-results">
      {error && <p className="error" role="alert">{error}</p>}
      {!error && result?.found.message && <p className="muted" role="status">{result.found.message}</p>}
      <div id={list} role="listbox" aria-label="Bible results">{!error && items.map((item, index) =>
        <button type="button" role="option" id={`${list}-${index}`} key={`${index}:${item.primaryReference}`} tabIndex={-1} aria-selected={index === active}
          onPointerMove={() => setActive(index)} onClick={() => result && pick(item, result.found)}>
          <strong>{item.primaryReference}<small>{item.secondaryReference}</small></strong>
          {item.verse === null ? <span>Open this chapter</span> : [item.primary, item.secondary].filter(Boolean).map((text, at) => <span key={at}>{text}</span>)}
        </button>)}</div>
      {!error && items.length > 0 && <p className="muted finder-foot">{result && result.found.total > result.found.matches.length
        ? `Showing ${result.found.matches.length} of ${result.found.total} verses. Add a word to narrow it. ` : ''}{pickHint}</p>}
    </div>}
  </div>;
}
