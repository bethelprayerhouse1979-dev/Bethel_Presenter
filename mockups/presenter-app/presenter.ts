import type { BibleLibrary, BibleSlide, LogoSettings, MediaLibrary, PresenterAPI, ProjectionContent, ProjectionState, RecentBibleReference, ServiceSlot, SongLive } from '../../shared/display';
import type { SongHistoryItem, SongLibrary, SongOperationResult, SongRecord, SongStage } from '../../shared/songs';
import { obsDefaults } from '../../shared/obs';
import type { StageState } from '../../shared/stage';
import { defaultObsPort, emptyObsDetails } from '../../shared/obsControl';

const mockStage: StageState = { enabled: false, output: 'link', displayId: null, next: 'stanza', message: '', timer: { mode: 'down', seconds: 1800, startedAt: null, elapsed: 0 }, notice: null };
const clone = <T,>(value: T): T => structuredClone(value);
const makeSong = (id: string, title: string, lyrics: string[]): SongRecord => ({
  id, origin: 'local', website: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
  local: { title, titleTamil: null, author: null, copyright: null, slides: lyrics.map((text, index) => ({
    kind: index === 1 ? 'Chorus' : 'Verse', label: index === 1 ? 'Chorus' : `Verse ${index + 1}`, text,
  })) },
});
let songs: SongLibrary = { version: 1, generation: 1, songs: [
  makeSong('a', 'A song of hope', ['Fictional words for a quiet morning\nA gentle light to guide our way', 'Together we sing with thankful hearts\nA melody for this new day', 'An ending line for our example']),
  makeSong('b', 'Morning song', ['This is an imaginary song\nCreated only for discussion', 'A simple chorus, repeated here\nFor preview and rehearsal']),
  makeSong('ten', '10 Example hymn', ['A fictional numbered song.']),
  makeSong('two', '2 Example hymn', ['A fictional numbered song.']),
  makeSong('tamil-t', 'தமிழ் பாடல்', ['A fictional Tamil-titled example.']),
  makeSong('tamil-a', 'அன்பு பாடல்', ['A fictional Tamil-titled example.']),
  makeSong('c', 'A quiet moment', ['A sample stanza for the operator\nThese words are not from a song']),
  { id: 'website', origin: 'website', local: null, hidden: false, acknowledged: false, reviewed: false, issues: [],
    website: { libraryId: 'fictional-library', incoming: null, base: { id: 'website-song', version: 1, revision: null,
      title: 'Shared example song', titleTamil: null, author: null, copyright: null, reviewStatus: 'unverified', warnings: [],
      sections: [{ kind: 'verse', label: 'Verse 1', text: 'A fictional shared song\nFor local review and editing' },
        { kind: 'chorus', label: 'Chorus', text: 'An example chorus for this mock' }] } } },
], schedule: ['a', 'website'] };

let media: MediaLibrary = {
  items: [{ id: 'default-intro', name: 'Intro', type: 'video', loop: false, bundled: true },
    { id: 'default-outro-loop', name: 'Outro loop', type: 'video', loop: true, bundled: true },
    { id: 'default-outro-ending', name: 'Outro ending', type: 'video', loop: false, bundled: true },
    { id: 'example-video', name: 'Fictional announcement', type: 'video', loop: true, bundled: false }],
  assignments: { intro: 'default-intro', prayer: null, announcement: null, communion: null,
    monthlyPromise: null, yearlyPromise: null, specialNotice: null, outro: 'default-outro-loop' },
  backgroundId: null, logo: { style: 'none', position: 'top-right', onMedia: false }, audio: false,
};
const books = ['Genesis', 'Exodus', 'Psalms', 'Matthew', 'John', 'Romans'];
const tamilBooks = ['ஆதியாகமம்', 'யாத்திராகமம்', 'சங்கீதம்', 'மத்தேயு', 'யோவான்', 'ரோமர்'];
let bible: BibleLibrary = { editions: [
  { id: 'tamil', language: 'tamil', title: 'Tamil · example edition', copyright: '', books: tamilBooks, error: null },
  { id: 'english', language: 'english', title: 'English · example edition', copyright: '', books, error: null },
], primaryId: 'tamil', secondaryId: 'english', ready: true, notice: null };
let projection: ProjectionState = { version: 0, status: 'stopped', displayId: null, text: null, bible: null, song: null,
  media: null, background: null, backgroundColor: 'black', playbackId: 0, logo: clone(media.logo), mediaAudio: false, pending: null, notice: null };
let restored: ProjectionContent | null = null;
export function mockRestartDescription(): string {
  if (!restored) return 'The screen will start blank.';
  if (restored.kind === 'song') return `The last Live song will return: ${restored.song.title} · ${restored.song.slides[restored.song.index].label}.`;
  if (restored.kind === 'bible') return `The last Live Bible verse will return: ${restored.bible.reference}.`;
  if (restored.kind === 'media') return `The last Live media will return: ${restored.media.name}.`;
  return 'The last Live text will return.';
}
const listeners = new Set<(state: ProjectionState) => void>();
const recentListeners = new Set<(references: RecentBibleReference[]) => void>();
let recentReferences: RecentBibleReference[] = [];
let backup: SongLibrary | null = null;
let staged: { stage: SongStage; library: SongLibrary } | null = null;
let keyConfigured = false;
let endpoint: string | null = null;

function updateProjection(patch: Partial<ProjectionState>): ProjectionState {
  projection = { ...projection, ...clone(patch), version: projection.version + 1 };
  listeners.forEach((listener) => listener(clone(projection)));
  return clone(projection);
}
function show(content: ProjectionContent): ProjectionState {
  if (projection.status === 'stopped') return updateProjection({ pending: content });
  const song = content.kind === 'song' ? content.song : null;
  const bibleSlide = content.kind === 'bible' ? content.bible : null;
  const result = updateProjection({ status: 'live', pending: content, song, bible: bibleSlide,
    text: content.kind === 'text' ? content.text : song?.slides[song.index]?.text ?? null,
    media: content.kind === 'media' ? content.media : null,
    background: content.kind === 'song' || content.kind === 'bible' ? content.background : null,
    backgroundColor: content.kind === 'song' || content.kind === 'bible' ? content.backgroundColor : 'black',
    logo: content.kind === 'song' ? content.logo : media.logo });
  if (bibleSlide?.location) {
    const item = { ...bibleSlide.location, primaryId: bibleSlide.primaryId, secondaryId: bibleSlide.secondaryId, reference: bibleSlide.reference };
    recentReferences = [item, ...recentReferences.filter((entry) => entry.book !== item.book || entry.chapter !== item.chapter ||
      entry.verse !== item.verse || ![entry.primaryId, entry.secondaryId].some((id) => id === item.primaryId || id === item.secondaryId))];
    recentListeners.forEach((listener) => listener(clone(recentReferences)));
  }
  return result;
}
const backgroundColor = () => media.backgroundId === 'solid-cream' ? 'cream' : media.backgroundId === 'solid-wine' ? 'wine' : 'black';
function makeStage(intent: SongStage['intent']): SongStage {
  const library = intent === 'restore' && backup ? clone(backup) : clone(songs);
  if (intent === 'merge') library.songs.push(makeSong(`sample-${Date.now()}`, 'Imported fictional song', ['This sample import exists only in memory.']));
  if (intent === 'replace') { library.songs = [makeSong('replacement', 'Replacement example', ['Fictional replacement data.'])]; library.schedule = []; }
  const stage: SongStage = { token: `demo-${Date.now()}`, intent, source: 'Fictional example · no file selected',
    date: 'Example date', count: library.songs.length, summary: intent === 'merge' ? 'One fictional song to add; no existing songs removed.' : 'Example operation on fictional data only.' };
  staged = { stage, library };
  return clone(stage);
}
function operation(library: SongLibrary, message: string): SongOperationResult {
  songs = clone(library);
  songs.generation++;
  return { library: clone(songs), message };
}
const syncUnavailable = () => { throw new Error('Mock only: website synchronization is not performed. No connection or credential has been verified.'); };

export const presenter: PresenterAPI = {
  getDisplays: async () => [{ id: 1, label: 'Fictional display', width: 1920, height: 1080, isPrimary: false }],
  getProjection: async () => clone(projection),
  startProjection: async (displayId) => restored ? (updateProjection({ status: 'blank', displayId }), show(restored)) : updateProjection({ status: 'blank', displayId }),
  showProjection: async (text) => show({ kind: 'text', text }),
  showBibleProjection: async (slide: BibleSlide) => show({ kind: 'bible', bible: slide, background: null, backgroundColor: backgroundColor() }),
  showSongProjection: async (song: SongLive) => show({ kind: 'song', song, background: null, backgroundColor: backgroundColor(), logo: clone(media.logo) }),
  showLiveSongSlide: async (index) => {
    if (projection.pending?.kind !== 'song') throw new Error('No fictional song is available.');
    return show({ ...projection.pending, song: { ...projection.pending.song, index } });
  },
  blankProjection: async () => updateProjection({ status: 'blank', text: null, bible: null, song: null, media: null }),
  stopProjection: async () => { restored = projection.status === 'live' ? projection.pending : null; return updateProjection({ status: 'stopped', displayId: null, text: null, bible: null, song: null, media: null }); },
  showMedia: async (id) => {
    const item = media.items.find((entry) => entry.id === id);
    if (!item) throw new Error('Fictional media not found.');
    return show({ kind: 'media', media: item });
  },
  getMediaLibrary: async () => clone(media),
  importMedia: async () => {
    if (media.items.filter((item) => !item.bundled).length >= 50) throw new Error('The fictional gallery is full.');
    media.items.push({ id: `example-${Date.now()}`, name: 'Added fictional video', type: 'video', loop: true, bundled: false });
    return clone(media);
  },
  removeMedia: async (id) => {
    if (projection.media?.id === id || (projection.pending?.kind === 'media' && projection.pending.media.id === id)) {
      throw new Error('The fictional media is used by current or restorable output.');
    }
    media.items = media.items.filter((item) => item.id !== id);
    for (const slot of Object.keys(media.assignments) as ServiceSlot[]) {
      if (media.assignments[slot] === id) media.assignments[slot] = null;
    }
    if (media.backgroundId === id) media.backgroundId = null;
    return clone(media);
  },
  assignMedia: async (slot: ServiceSlot, id, expectedId) => {
    if (media.assignments[slot] !== expectedId) throw new Error('The fictional shortcut changed. Review it again.');
    media.assignments[slot] = id; return clone(media);
  },
  setMediaBackground: async (id) => { media.backgroundId = id; return clone(media); },
  setMediaOptions: async (logo: LogoSettings, audio) => { media.logo = clone(logo); media.audio = audio; return clone(media); },
  branchKeyConfigured: async () => keyConfigured,
  saveBranchKey: async (key) => {
    if (key !== 'demo') throw new Error('Mock only: never enter real credentials. Use the word demo to simulate this control.');
    keyConfigured = true; return true;
  },
  removeBranchKey: async () => { keyConfigured = false; return false; },
  remoteCodeConfigured: async () => false,
  onRemoteSettingsRequest: () => () => {},
  replyRemoteSettings: () => {},
  onRemoteNavigation: () => () => {},
  getRemoteChat: async () => ({ session: 'mock', running: false, online: [], messages: [] }),
  sendRemoteChat: async () => { throw new Error('Mock only: no phone is connected.'); },
  clearRemoteChat: async () => undefined,
  onRemoteChatChanged: () => () => undefined,
  getStage: async () => mockStage,
  startStage: async () => { throw new Error('Mock only: Stage view is unavailable.'); },
  stopStage: async () => mockStage,
  setStageNext: async () => mockStage,
  setStageMessage: async () => mockStage,
  changeStageTimer: async () => mockStage,
  onStageChanged: () => () => undefined,
  getStageView: async () => { throw new Error('Mock only: Stage view is unavailable.'); },
  onStageViewChanged: () => () => undefined,
  getAnnouncements: async () => ({ syncedAt: null, branchName: null, announcements: [] }),
  syncAnnouncements: async () => syncUnavailable(),
  getObsControl: async () => ({ connection: 'disconnected', host: '127.0.0.1', port: defaultObsPort, autoConnect: false,
    passwordSaved: false, error: null, notice: null, ...emptyObsDetails() }),
  findObs: async () => [],
  connectObs: async () => { throw new Error('Mock only: OBS Studio is not contacted.'); },
  disconnectObs: async () => { throw new Error('Mock only: OBS Studio is not contacted.'); },
  forgetObs: async () => { throw new Error('Mock only: OBS Studio is not contacted.'); },
  obsAction: async () => { throw new Error('Mock only: OBS Studio is not contacted.'); },
  getObsPictures: async () => ({ program: null, preview: null }),
  getObsHealth: async () => { throw new Error('Mock only: OBS Studio is not contacted.'); },
  onObsControlChanged: () => () => undefined,
  getObsSettings: async () => ({ version: 1, revision: 0, outputs: clone(obsDefaults) }),
  saveObsSettings: async () => { throw new Error('Mock only: OBS settings are not saved.'); },
  importObsArtwork: async () => { throw new Error('Mock only: OBS artwork is not imported.'); },
  getObsArtwork: async () => { throw new Error('Mock only: OBS artwork is unavailable.'); },
  saveRemoteCode: async () => { throw new Error('Mock only: never enter a real remote code. No code is saved.'); },
  getRemoteStatus: async () => ({ running: false, address: null, url: null, addresses: [], pending: [], devices: [], error: null }),
  startRemote: async () => { throw new Error('Mock only: no remote service is started.'); },
  stopRemote: async () => { throw new Error('Mock only: no remote service is running.'); },
  approveRemoteRequest: async () => { throw new Error('Mock only: no device is approved.'); },
  denyRemoteRequest: async () => { throw new Error('Mock only: no device request is handled.'); },
  revokeRemoteDevice: async () => { throw new Error('Mock only: no device is revoked.'); },
  onRemoteChanged: () => () => {},
  getWebsiteSyncStatus: async () => ({ endpoint, branchKeyConfigured: keyConfigured }),
  configureWebsiteSync: async (_address, key) => {
    if (key && key !== 'demo') throw new Error('Mock only: never enter real credentials. Use the word demo.');
    keyConfigured = keyConfigured || key === 'demo';
    endpoint = 'https://example.invalid';
    return { endpoint, branchKeyConfigured: keyConfigured };
  },
  stageWebsiteSongSync: async () => syncUnavailable(),
  stageWebsiteMediaSync: async () => syncUnavailable(),
  applyWebsiteMediaSync: async () => syncUnavailable(),
  reportMediaFailure: () => {}, reportProjectionLayout: () => {}, reportProjectionFailure: () => {},
  getBibleLibrary: async () => clone(bible),
  getRecentBibleReferences: async () => clone(recentReferences),
  onRecentBibleReferencesChanged: (callback) => {
    recentListeners.add(callback);
    return () => { recentListeners.delete(callback); };
  },
  importBible: async () => { throw new Error('Mock only: no Bible files are opened.'); },
  removeBible: async (id) => {
    bible = { ...bible, editions: bible.editions.filter((edition) => edition.id !== id),
      primaryId: bible.primaryId === id ? null : bible.primaryId,
      secondaryId: bible.secondaryId === id ? null : bible.secondaryId,
      ready: bible.ready && bible.primaryId !== id && bible.secondaryId !== id,
      notice: bible.primaryId === id || bible.secondaryId === id ? 'Choose and confirm both Bibles.' : bible.notice };
    return clone(bible);
  },
  setBibleRoles: async (primaryId, secondaryId, confirmed) => {
    if (!confirmed || primaryId === secondaryId) throw new Error('Select and confirm two different example editions.');
    bible = { ...bible, primaryId, secondaryId, ready: true }; return clone(bible);
  },
  getBibleChapters: async () => [1, 2, 3, 4, 5],
  getBibleVerses: async (_book, chapter) => Array.from({ length: 8 }, (_, index) => {
    const tamil = `இது ஒரு கற்பனை எடுத்துக்காட்டு வசனம் ${chapter}:${index + 1}.`;
    const english = `This is fictional example text for verse ${chapter}:${index + 1}.`;
    return { number: index + 1, primary: bible.primaryId === 'english' ? english : tamil,
      secondary: bible.secondaryId === 'english' ? english : tamil };
  }),
  getSongs: async () => clone(songs),
  updateSongs: async (next, generation) => {
    if (generation !== songs.generation) throw new Error('The fictional library changed; reload and try again.');
    songs = clone(next); songs.generation++; return clone(songs);
  },
  stageSongs: async (intent) => makeStage(intent),
  listSongBackups: async (): Promise<SongHistoryItem[]> => backup ? [{ id: 'demo-backup', date: 'Example date', count: backup.songs.length }] : [],
  stageSongBackup: async () => { if (!backup) throw new Error('No example backup exists.'); return makeStage('restore'); },
  applyStagedSongs: async (token) => {
    if (!staged || staged.stage.token !== token) throw new Error('The example operation is no longer staged.');
    backup = clone(songs); const result = operation(staged.library, 'Example operation applied in memory only.'); staged = null; return result;
  },
  resetSongs: async (confirmation) => {
    if (confirmation !== 'RESET') throw new Error('Type RESET to confirm the example reset.');
    backup = clone(songs); return operation({ version: 1, generation: songs.generation, songs: [], schedule: [] }, 'Example library reset in memory only.');
  },
  exportSongBackup: async () => { backup = clone(songs); return 'Example backup saved in memory only; no file was written.'; },
  exportSongSubmission: async () => 'Example export only; no file was written.',
  onDisplaysChanged: () => () => {},
  onProjectionChanged: (callback) => { listeners.add(callback); return () => { listeners.delete(callback); }; },
};
