import { useState } from 'react';
import type { SongContent, SongSlide } from '../shared/songs';

const kinds = ['Stanza', 'Verse', 'Chorus', 'Pre-chorus', 'Bridge', 'Tag', 'Intro', 'Outro', 'Other'];
const heading = /^(?:stanza|verse|chorus|pre[\s-]*chorus|bridge|tag|intro|outro)(?:\s+\d+)?\s*:?$/i;
const blankSlide = (index: number): SongSlide => ({ kind: 'Stanza', label: `Stanza ${index}`, text: '' });
const blocks = (text: string): string[] => text.replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n+/).filter((part) => part.trim());

export function SongEditor({ initial, onSave, onClose, busy, saveError }: {
  initial: SongContent | null;
  onSave: (content: SongContent) => Promise<void>;
  onClose: () => void;
  busy: boolean;
  saveError: string | null;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [titleTamil, setTitleTamil] = useState(initial?.titleTamil ?? '');
  const [author, setAuthor] = useState(initial?.author ?? '');
  const [copyright, setCopyright] = useState(initial?.copyright ?? '');
  const [slides, setSlides] = useState<SongSlide[]>(initial ? structuredClone(initial.slides) : []);
  const [whole, setWhole] = useState(initial?.slides.map((slide) => slide.text).join('\n\n') ?? '');
  const [mode, setMode] = useState<'entry' | 'cards' | 'whole'>(initial ? 'cards' : 'entry');
  const [error, setError] = useState<string | null>(null);

  function close() {
    const originalText = initial?.slides.map((slide) => slide.text).join('\n\n') ?? '';
    const dirty = title !== (initial?.title ?? '') || titleTamil !== (initial?.titleTamil ?? '') ||
      author !== (initial?.author ?? '') || copyright !== (initial?.copyright ?? '') ||
      JSON.stringify(slides) !== JSON.stringify(initial?.slides ?? []) ||
      ((mode === 'entry' || mode === 'whole') && whole !== (mode === 'entry' ? originalText : slides.map((slide) => slide.text).join('\n\n')));
    if (dirty && !window.confirm('Discard unsaved song changes?')) return;
    onClose();
  }

  function applyWhole() {
    const parts = blocks(whole);
    if (!parts.length) { setError('Enter lyrics, or start with a blank slide.'); return; }
    if (mode === 'whole' && parts.length !== slides.length &&
        !window.confirm(`The slide count changed from ${slides.length} to ${parts.length}. Reset labels to Stanza labels?`)) return;
    setSlides(parts.map((part, index) => mode === 'whole' && parts.length === slides.length
      ? { ...slides[index], text: part } : { ...blankSlide(index + 1), text: part }));
    setMode('cards');
    setError(null);
  }

  function update(index: number, patch: Partial<SongSlide>) {
    setSlides((items) => items.map((item, position) => position === index ? { ...item, ...patch } : item));
  }

  function move(index: number, delta: number) {
    const next = index + delta;
    if (next < 0 || next >= slides.length) return;
    setSlides((items) => {
      const copy = [...items];
      [copy[index], copy[next]] = [copy[next], copy[index]];
      return copy;
    });
  }

  async function save() {
    if (!title.trim() || !slides.length || slides.some((slide) => !slide.label.trim() || !slide.text.trim())) {
      setError('Enter a title, label and lyrics for every slide.'); return;
    }
    setError(null);
    const optional = (value: string, original: string | null | undefined) =>
      value === (original ?? '') ? original ?? null : value.trim() ? value : null;
    await onSave({ title: title === initial?.title ? title : title.trim(), titleTamil: optional(titleTamil, initial?.titleTamil),
      author: optional(author, initial?.author), copyright: optional(copyright, initial?.copyright), slides });
  }

  return <div className="song-modal-backdrop"><section className="song-modal" role="dialog" aria-modal="true" aria-labelledby="song-editor-title">
    <div className="panel-header"><div><p className="eyebrow">ON THIS COMPUTER</p><h2 id="song-editor-title">{initial ? 'Edit song' : 'New local song'}</h2></div>
      <button className="button button-outline compact" onClick={close} disabled={busy}>Close</button></div>
    <p className="muted">Changes stay on this computer. The website and current Live output are unchanged.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {saveError && <p className="error" role="alert">{saveError}</p>}
    {slides.length > 1000 && <p className="warning" role="status">This song has {slides.length} slides. Reduce it to 1,000 or fewer before saving a local edit or sending it Live. The website version remains unchanged.</p>}
    <label className="song-label">Song title<input value={title} maxLength={1000} onChange={(event) => setTitle(event.target.value)} /></label>
    <div className="song-edit-fields"><label className="song-label">Tamil title (optional)<input value={titleTamil} maxLength={1000} onChange={(event) => setTitleTamil(event.target.value)} /></label>
      <label className="song-label">Author (optional)<input value={author} maxLength={1000} onChange={(event) => setAuthor(event.target.value)} /></label></div>
    <label className="song-label">Copyright (optional)<input value={copyright} maxLength={2000} onChange={(event) => setCopyright(event.target.value)} /></label>
    {mode === 'entry' && <>
      <label className="song-label">Type or paste the whole song<textarea rows={10} value={whole} onChange={(event) => setWhole(event.target.value)} /></label>
      <p className="muted">A blank line starts another slide. Review the labels and lyrics before saving.</p>
      <div className="song-actions"><button className="button button-primary compact" onClick={applyWhole}>Generate slides</button>
        <button className="button button-outline compact" onClick={() => {
          if (whole.trim() && !window.confirm('Start with a blank slide? The pasted text will not be added.')) return;
          setSlides([blankSlide(1)]); setMode('cards');
        }}>Start with a blank slide</button></div>
    </>}
    {mode === 'whole' && <>
      <label className="song-label">Entire song<textarea rows={12} value={whole} onChange={(event) => setWhole(event.target.value)} /></label>
      <p className="muted">Blank lines separate slides. Labels remain in position if the number of slides is unchanged; review them.</p>
      <div className="song-actions"><button className="button button-primary compact" onClick={applyWhole}>Review slides</button>
        <button className="button button-outline compact" onClick={() => {
          if (whole !== slides.map((slide) => slide.text).join('\n\n') && !window.confirm('Discard whole-song text changes?')) return;
          setMode('cards');
        }}>Discard text changes</button></div>
    </>}
    {mode === 'cards' && <>
      <div className="panel-header"><strong>Slides &amp; labels</strong><button className="button button-outline compact" onClick={() => {
        setWhole(slides.map((slide) => slide.text).join('\n\n')); setMode('whole');
      }}>Edit entire song</button></div>
      <p className="muted">Labels are for the operator and do not appear on the projector.</p>
      {slides.map((slide, index) => {
        const first = slide.text.split(/\r\n|\r|\n/)[0].trim();
        return <div className="song-edit-card" key={index}>
          <div className="panel-header"><strong>Slide {index + 1}</strong><div className="song-actions">
            <button className="button button-outline compact" onClick={() => setSlides((items) => [...items.slice(0, index + 1), { ...items[index] }, ...items.slice(index + 1)])}>Duplicate</button>
            <button className="button button-outline compact" disabled={index === 0} aria-label={`Move slide ${index + 1} up`} onClick={() => move(index, -1)}>↑</button>
            <button className="button button-outline compact" disabled={index === slides.length - 1} aria-label={`Move slide ${index + 1} down`} onClick={() => move(index, 1)}>↓</button>
            <button className="button button-outline compact" disabled={slides.length === 1} onClick={() => {
              if (window.confirm(`Remove slide ${index + 1}?`)) setSlides((items) => items.filter((_, position) => position !== index));
            }}>Remove</button></div></div>
          <div className="song-edit-fields">
            <label className="song-label">Section type<select value={kinds.includes(slide.kind) ? slide.kind : 'Other'} onChange={(event) => {
              const next = event.target.value;
              const defaultLabel = slide.label === slide.kind || new RegExp(`^${slide.kind.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\d+$`).test(slide.label);
              update(index, { kind: next, label: defaultLabel ? (next === 'Verse' || next === 'Stanza' ? `${next} ${index + 1}` : next) : slide.label });
            }}>{kinds.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
            <label className="song-label">Slide label<input maxLength={500} value={slide.label} onChange={(event) => update(index, { label: event.target.value })} /></label>
          </div>
          <label className="song-label">Lyrics<textarea rows={4} maxLength={100000} value={slide.text} onChange={(event) => update(index, { text: event.target.value })} /></label>
          {heading.test(first) && slide.text.includes('\n') && <button className="button button-outline compact" onClick={() => {
            const lines = slide.text.split(/\r\n|\r|\n/);
            const label = lines.shift()?.trim().replace(/:\s*$/, '') ?? '';
            if (!lines.join('\n').trim()) { setError('A label must be followed by lyrics.'); return; }
            const kind = kinds.find((item) => label.toLowerCase().startsWith(item.toLowerCase())) ?? 'Other';
            update(index, { label, kind, text: lines.join('\n') });
          }}>Use first line as label</button>}
        </div>;
      })}
      <div className="song-actions"><button className="button button-outline compact" onClick={() => setSlides((items) => [...items, blankSlide(items.length + 1)])}>+ Add slide</button>
        {!initial && <button className="button button-outline compact" onClick={() => {
          if (window.confirm('Return to song entry and discard slide-card changes?')) setMode('entry');
        }}>Back to song entry</button>}</div>
    </>}
    <div className="song-dialog-footer"><button className="button button-outline compact" onClick={close} disabled={busy}>Cancel</button>
      <button className="button button-primary compact" disabled={busy || mode !== 'cards'} onClick={() => void save()}>{initial ? 'Save local changes' : 'Add local song'}</button></div>
  </section></div>;
}
