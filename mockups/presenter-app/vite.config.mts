import { defineConfig, normalizePath } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

function songMockChanges() {
  const songPanel = resolve(__dirname, '../../src/SongsPanel.tsx');
  let transformed = false;
  return {
    name: 'mock-song-interactions',
    enforce: 'pre' as const,
    transform(source: string, id: string) {
      if (normalizePath(id.split('?')[0]).toLowerCase() !== normalizePath(songPanel).toLowerCase()) return null;
      transformed = true;
      source = source.replaceAll('\r\n', '\n');
      function replaceOnce(before: string, after: string) {
        if (source.split(before).length !== 2) throw new Error(`Mock song transform did not match exactly once: ${before}`);
        source = source.replace(before, after);
      }
      replaceOnce("import { useSongPaneNavigation } from './useSongPaneNavigation';",
        `import { useSongPaneNavigation } from './useSongPaneNavigation';
import { focusMockLive } from '${resolve(__dirname, 'song-mock-focus.ts').replaceAll('\\', '/')}';
import { useMockSongKeyboard } from '${resolve(__dirname, 'song-mock-keyboard.ts').replaceAll('\\', '/')}';`);
      replaceOnce("const songTitle = (song: SongRecord) => song.local?.title ?? song.website?.base.title ?? '';",
        `const songTitle = (song: SongRecord) => song.local?.title ?? song.website?.base.title ?? '';
const mockSongCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });`);
      replaceOnce(`  const localByTitle = new Map<string, SongRecord[]>();`,
        `  visible.sort((a, b) => mockSongCollator.compare(songTitle(a).trim(), songTitle(b).trim()));
  const localByTitle = new Map<string, SongRecord[]>();`);
      replaceOnce("  function goLive(target: SongRecord, index: number) {",
        "  function goLive(target: SongRecord, index: number, activateLive = false) {");
      replaceOnce(`    void perform(() => window.presenter.showSongProjection({ title: data.title,
      slides: data.slides.map((slide) => ({ label: slide.label, text: slide.text })), index, appearance }));`,
        `    const initiatingFocus = document.activeElement;
    void perform(async () => {
      const state = await window.presenter.showSongProjection({ title: data.title,
        slides: data.slides.map((slide) => ({ label: slide.label, text: slide.text })), index, appearance });
      if (activateLive && state.status === 'live' && state.song) focusMockLive(initiatingFocus, state.song.title, state.song.index);
      return state;
    });`);
      replaceOnce("onClick={() => choose(id, true)} onDoubleClick={() => goLive(entry, 0)}",
        "onClick={() => choose(id, true)} onDoubleClick={() => goLive(entry, 0, true)}");
      replaceOnce("onClick={() => choose(entry.id)} onDoubleClick={() => goLive(entry, 0)}",
        "onClick={() => choose(entry.id)} onDoubleClick={() => goLive(entry, 0, true)}");
      replaceOnce("selected === entry.id && !selectedSchedule ? 'selected' : ''",
        "selected === entry.id ? 'selected' : ''");
      replaceOnce("onClick={() => setSelectedSlide(index)} onDoubleClick={() => song && goLive(song, index)}",
        "onClick={() => setSelectedSlide(index)} onDoubleClick={() => song && goLive(song, index, true)}");
      replaceOnce(" {selectedSlide === index && <strong>IN PREVIEW</strong>}", "");
      replaceOnce("disabled={!active || !livePending || busy} onClick={() => void perform(() => window.presenter.showLiveSongSlide(index))}",
        `disabled={!active || !livePending || busy} onClick={(event) => {
            event.stopPropagation();
            event.currentTarget.closest<HTMLElement>('.song-live')?.focus({ preventScroll: true });
            void perform(() => window.presenter.showLiveSongSlide(index));
          }}`);
      replaceOnce(`  const paneNavigation = useSongPaneNavigation();`,
        `  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const paneNavigation = useSongPaneNavigation();
  const mockSongKeyboard = useMockSongKeyboard();`);
      replaceOnce(`    {(error || notice || previewUnavailable) && <div className="song-messages" role="status">{error && <p className="error">{error}</p>}{notice && <p className="notice">{notice}</p>}
      {previewUnavailable && <p className="warning">The selected media background is unavailable.</p>}</div>}`,
        `    {(error || notice || previewUnavailable) && <div className="song-messages">
      {error && <div className="mock-song-message error"><span role="alert">{error}</span><button type="button" aria-label="Dismiss song error" onClick={() => setError(null)}>×</button></div>}
      {notice && <div className="mock-song-message notice"><span role="status">{notice}</span><button type="button" aria-label="Dismiss song notification" onClick={() => setNotice(null)}>×</button></div>}
      {previewUnavailable && <div className="mock-song-message warning" role="status">The selected media background is unavailable.</div>}</div>}`);
      replaceOnce(`    <div className="song-workspace" ref={workspaceRef} {...paneNavigation}>`,
        `    <div className="mock-keyboard-status" aria-live="polite">
      <span className="mock-keyboard-hint">Click a pane or Tab to an item to use arrow keys</span>
      <span className="mock-keyboard-schedule">↑ ↓ Schedule · Enter preview · Enter twice quickly: Live</span>
      <span className="mock-keyboard-library">↑ ↓ Library · Enter preview · Enter twice quickly: Live</span>
      <span className="mock-keyboard-preview">↑ ↓ Preview · Enter select · Enter twice quickly: Live</span>
      <span className="mock-keyboard-live">↑ ↓ Arrow keys control Live · changes output</span>
    </div>
    <div className="song-workspace" ref={workspaceRef} {...paneNavigation} {...mockSongKeyboard}>`);
      return { code: source, map: null };
    },
    buildEnd() {
      if (!transformed) throw new Error('Mock song interactions were not applied.');
    },
  };
}

export default defineConfig({
  root: __dirname,
  base: './',
  publicDir: resolve(__dirname, '../../public'),
  plugins: [songMockChanges(), react()],
  build: { outDir: 'dist', emptyOutDir: true },
});
