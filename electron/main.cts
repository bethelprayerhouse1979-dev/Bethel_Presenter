import { app, BrowserWindow, dialog, ipcMain, net, protocol, screen } from 'electron';
import fs = require('node:fs/promises');
import path = require('node:path');
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { isProjectionFont } from '../shared/display';
import type { BackgroundColor, BibleLocation, BibleSlide, DisplayInfo, ProjectionContent, ProjectionState, RecentBibleReference, RemoteCommand, RemoteNavigation, RemoteOutputSettings, SongLive } from '../shared/display';
import { songContent, songLiveError } from '../shared/songs';
import { getBibleChapters, getBibleLibrary, getBibleVerses, importBible, initializeDefaultBibles, removeBible, setBibleRoles } from './bible.cjs';
import { applyWebsiteMediaSync, assignMedia, ensureMediaAvailable, getMediaLibrary, importMedia, initializeMedia, mediaFile, removeMedia, setBackground, setOptions, stageWebsiteMediaSync } from './media.cjs';
import { applyStagedSongs, exportSongBackup, exportSongSubmission, getSongs, listSongBackups, resetSongs, songOperationState, stageManagedBackup, stageSongs, updateSongs } from './songs.cjs';
import { branchKeyConfigured, removeBranchKey, saveBranchKey } from './branchKey.cjs';
import { configureWebsiteSync, getWebsiteSyncStatus, stageWebsiteSongSync } from './songSync.cjs';
import { remoteCodeConfigured, revokeRemoteDevice, saveRemoteCode } from './remoteAccess.cjs';
import { approveRequest, denyRequest, getObsRenderStatus, RemoteActionError, remoteAccessChanged, remoteStatus, startRemote, stopRemote } from './remoteService.cjs';
import { initializeMirrorSetting, saveMirrorEnabled } from './mirrorSetting.cjs';
import { getObsSettings, importObsArtwork, readObsArtwork, saveObsSettings } from './obs.cjs';
import { applyScheduleFile, openScheduleFile, saveScheduleFile } from './schedules.cjs';
import { closeObsControl, connectObs, disconnectObs, findObs, forgetObs, getObsControl, obsAction, obsHealth, obsPictures, restartObsPreview, startObsControl } from './obsControl.cjs';
import { chatCodeMatches } from './chatAccess.cjs';
import { approveChat, changeMember, chatStatus, configureChat, createGroup, deleteGroup, denyChat, observeChat, removeInactiveChat, revokeChat, sendPresenter, startChat, stopChat } from './chatService.cjs';
import { changeStageTimer, getStage, initializeStage, invalidateStageBible, isStageWindow, reconcileStageDisplay, refreshStage, setStageLayout, setStageMessage, setStageNext, stageChanging, stageDisplayRemoved, stageSnapshot, startStage, stopStage, wakeStage } from './stage.cjs';
import { applyAnnouncements, cleanupAnnouncementAssets, downloadAnnouncementImages, finishAnnouncementSession, getAnnouncements, initializeAnnouncementCache, planAnnouncementDownload, resolveAnnouncementAsset, saveAnnouncementDesign, setAnnouncementCacheMode, setAnnouncementOffline, setAnnouncementPreview, setAnnouncementProtection, stageAnnouncements } from './announcements.cjs';
import { announcementText, parseAnnouncementLive } from '../shared/announcementPresentation';
import type { AnnouncementLive } from '../shared/announcements';

protocol.registerSchemesAsPrivileged(['presenter-media', 'presenter-announcement'].map((scheme) => ({ scheme, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } })));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let controller: BrowserWindow | null = null;
let output: BrowserWindow | null = null;
let outputTransition = false;
let quitting = false;
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => {
  if (controller && !controller.isDestroyed()) {
    if (controller.isMinimized()) controller.restore();
    controller.focus();
  }
});
let announcementShutdownComplete = false;
let announcementShutdownStarted = false;
app.on('will-quit', (event) => {
  if (announcementShutdownComplete) return;
  event.preventDefault();
  if (announcementShutdownStarted) return;
  announcementShutdownStarted = true;
  void finishAnnouncementSession().catch((error: unknown) => {
    dialog.showErrorBox('Announcement images could not be cleared', `Some session images may remain on this computer. Presenter will retry next time it starts.\n\n${String(error)}`);
  }).finally(() => {
    announcementShutdownComplete = true;
    app.quit();
  });
});
app.on('before-quit', () => {
  quitting = true;
  closeObsControl();
  stopStage();
  void stopRemote().catch(() => console.error('The remote service could not be stopped cleanly.'));
  void stopChat().catch(() => console.error('The chat service could not be stopped cleanly.'));
});
let restoreAfterStop: ProjectionContent | null = null;
let recentBibleReferences: RecentBibleReference[] = [];
let remoteBusy = false;
let remoteSettingsWaiter: { id: string; resolve: (value: RemoteOutputSettings) => void } | null = null;
let remoteLayoutWaiter: { version: number; resolve: (value: 'confirmed' | 'unknown') => void; navigation: RemoteNavigation } | null = null;
let lateRemoteNavigation: { version: number; navigation: RemoteNavigation } | null = null;
let mirrorCache: { version: number; time: number; bytes: Buffer } | null = null;
let mirrorCapture: Promise<Buffer> | null = null;
let bibleChangeEpoch = 0;
let pendingBibleChanges = 0;
let remoteAccessEpoch = 0;
let pendingRemoteAccessChanges = 0;
let projection: ProjectionState = {
  version: 0, status: 'stopped', displayId: null, text: null, bible: null, song: null, pending: null, notice: null,
  media: null, background: null, backgroundColor: 'black', playbackId: 0, logo: { style: 'none', position: 'top-right', onMedia: false }, mediaAudio: false,
};

function updateProjection(next: Partial<Omit<ProjectionState, 'version'>>): ProjectionState {
  if (!('announcement' in next) && ['text', 'bible', 'song', 'media'].some((key) => key in next)) next = { ...next, announcement: null };
  projection = { ...projection, ...next, version: projection.version + 1 };
  refreshStage();
  if (remoteLayoutWaiter && remoteLayoutWaiter.version !== projection.version) {
    const waiter = remoteLayoutWaiter;
    remoteLayoutWaiter = null;
    waiter.resolve('unknown');
  }
  if (lateRemoteNavigation && lateRemoteNavigation.version !== projection.version) lateRemoteNavigation = null;
  for (const window of [controller, output]) {
    if (window && !window.isDestroyed()) window.webContents.send('projection:changed', projection);
  }
  return projection;
}

function validRemoteSettings(value: unknown): value is RemoteOutputSettings {
  if (!value || typeof value !== 'object' || !('verse' in value) || !('reference' in value) ||
      !('appearance' in value) || !value.appearance || typeof value.appearance !== 'object' ||
      !('font' in value.appearance) || !('shadow' in value.appearance) || !('valid' in value)) return false;
  return (value.verse === 'primary' || value.verse === 'secondary' || value.verse === 'both') &&
    (value.reference === 'primary' || value.reference === 'secondary' || value.reference === 'both') &&
    isProjectionFont(value.appearance.font) &&
    typeof value.appearance.shadow === 'boolean' &&
    (!('showSongLabel' in value.appearance) || typeof value.appearance.showSongLabel === 'boolean') &&
    (!('secondaryFont' in value.appearance) || value.appearance.secondaryFont === 'same' || isProjectionFont(value.appearance.secondaryFont)) &&
    typeof value.valid === 'boolean';
}

function requestRemoteSettings(): Promise<RemoteOutputSettings> {
  if (!controller || controller.isDestroyed()) throw new RemoteActionError('Presenter controls are unavailable.');
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (remoteSettingsWaiter?.id === id) remoteSettingsWaiter = null;
      reject(new RemoteActionError('Presenter controls did not respond. Try again.'));
    }, 3000);
    remoteSettingsWaiter = { id, resolve: (value) => { clearTimeout(timer); resolve(value); } };
    controller?.webContents.send('remote:settings-request', id);
  });
}

async function presentRemote(command: RemoteCommand, authorized: () => Promise<boolean>): Promise<'confirmed' | 'unknown'> {
  if (remoteBusy) throw new RemoteActionError('Presenter is busy with another remote action. Try again.');
  remoteBusy = true;
  try {
    if (!outputAvailable()) throw new RemoteActionError('Start output on the laptop first.');
    const version = projection.version;
    const bibleEpoch = bibleChangeEpoch;
    const settings = await requestRemoteSettings();
    if (!settings.valid) throw new RemoteActionError('Presenter is busy or its output settings need attention.');
    const mediaSettings = getMediaLibrary();
    const backgroundColor: BackgroundColor = mediaSettings.backgroundId === 'solid-cream' ? 'cream' :
      mediaSettings.backgroundId === 'solid-wine' ? 'wine' : 'black';
    const background = mediaSettings.backgroundId && backgroundColor === 'black' ? await ensureMediaAvailable(mediaSettings.backgroundId)
      .catch(() => { throw new RemoteActionError('The slide background file is unavailable. Choose another background on the laptop.'); }) : null;
    let update: Partial<Omit<ProjectionState, 'version'>>;
    let navigation: RemoteNavigation;
    if (command.kind === 'bible') {
      const library = await getBibleLibrary();
      const primary = library.editions.find((item) => item.id === command.primaryId && !item.error);
      const secondary = library.editions.find((item) => item.id === command.secondaryId && !item.error);
      if (!library.ready || library.primaryId !== command.primaryId || library.secondaryId !== command.secondaryId ||
          !primary || !secondary || !primary.books[command.book - 1] || !secondary.books[command.book - 1]) {
        throw new RemoteActionError('The selected Bibles changed. Reload the books on the remote.');
      }
      const verse = (await getBibleVerses(command.book, command.chapter)).find((item) => item.number === command.verse);
      if (!verse || (settings.verse !== 'secondary' && !verse.primary) || (settings.verse !== 'primary' && !verse.secondary)) {
        throw new RemoteActionError('This verse is unavailable in the selected output languages.');
      }
      const suffix = `${command.chapter}:${command.verse}`;
      const primaryReference = `${primary.books[command.book - 1]} ${suffix}`;
      const secondaryReference = `${secondary.books[command.book - 1]} ${suffix}`;
      const text = [settings.verse !== 'secondary' ? verse.primary : null, settings.verse !== 'primary' ? verse.secondary : null].filter(Boolean).join('\n\n').trim();
      const reference = [settings.reference !== 'secondary' ? primaryReference : null, settings.reference !== 'primary' ? secondaryReference : null].filter(Boolean).join(' / ').trim();
      if (!text || text.length > 6002 || text.split(/\r\n|\r|\n/).length > 8 || !reference || reference.length > 300 ||
          reference.split(/\r\n|\r|\n/).length > 2) throw new RemoteActionError('This verse is too long to display.');
      const location = { book: command.book, chapter: command.chapter, verse: command.verse };
      const bible: BibleSlide = { text, reference, primaryId: primary.id, secondaryId: secondary.id, appearance: settings.appearance, verseRole: settings.verse,
        location, translations: { primary: { text: verse.primary, reference: primaryReference }, secondary: { text: verse.secondary, reference: secondaryReference } } };
      update = { status: 'live', text: null, bible, song: null, media: null, background, backgroundColor, logo: mediaSettings.logo,
        pending: { kind: 'bible', bible, background, backgroundColor }, notice: null };
      navigation = { kind: 'bible', location, primaryId: primary.id, secondaryId: secondary.id };
    } else {
      const library = await getSongs();
      if (library.generation !== command.generation) throw new RemoteActionError('The schedule changed. Reload it.');
      const item = library.songs.find((entry) => entry.id === command.id && !entry.hidden && library.schedule.includes(entry.id));
      if (!item) throw new RemoteActionError('The song is no longer scheduled.');
      const content = songContent(item);
      const restriction = songLiveError(content.slides.length);
      if (restriction) throw new RemoteActionError(restriction);
      if (!content.slides[command.index]) throw new RemoteActionError('That slide is no longer available.');
      if (!content.title.trim() || content.title.length > 1000 || content.slides.some((slide) =>
        slide.label.length > 500 || !slide.text.trim() || slide.text.length > 100_000)) {
        throw new RemoteActionError('This song contains a slide that cannot be displayed. Review it on the laptop.');
      }
      const song: SongLive = { id: command.id, title: content.title, slides: content.slides.map(({ label, text }) => ({ label, text })),
        index: command.index, appearance: settings.appearance };
      update = { status: 'live', text: song.slides[song.index].text, bible: null, song, media: null, background, backgroundColor,
        logo: mediaSettings.logo, pending: { kind: 'song', song, background, backgroundColor, logo: mediaSettings.logo }, notice: null };
      navigation = { kind: 'song', id: command.id, index: command.index };
    }
    const currentSettings = await requestRemoteSettings();
    if (!currentSettings.valid || JSON.stringify(settings) !== JSON.stringify(currentSettings)) throw new RemoteActionError('Output settings changed. Try again.');
    let songEpoch: number | null = null;
    if (command.kind === 'bible') {
      const library = await getBibleLibrary();
      if (!library.ready || library.primaryId !== command.primaryId || library.secondaryId !== command.secondaryId) throw new RemoteActionError('The selected Bibles changed. Reload the books.');
      if (pendingBibleChanges || bibleChangeEpoch !== bibleEpoch) throw new RemoteActionError('Bible settings are changing. Try again.');
    } else {
      if ((await getSongs()).generation !== command.generation) throw new RemoteActionError('The schedule changed. Reload it.');
      const state = songOperationState();
      if (state.pending) throw new RemoteActionError('The song library is changing. Try again.');
      songEpoch = state.epoch;
    }
    const accessEpoch = remoteAccessEpoch;
    if (pendingRemoteAccessChanges) throw new RemoteActionError('Remote access is changing. Try again.');
    if (!await authorized()) throw new RemoteActionError('Control access or the connection is no longer available.');
    if (pendingRemoteAccessChanges || remoteAccessEpoch !== accessEpoch || (command.kind === 'bible' && (pendingBibleChanges || bibleChangeEpoch !== bibleEpoch)) ||
        (command.kind === 'song' && (songOperationState().pending || songOperationState().epoch !== songEpoch))) {
      throw new RemoteActionError('Permissions or library settings changed. Try again.');
    }
    if (!outputAvailable() || projection.version !== version || getMediaLibrary().backgroundId !== mediaSettings.backgroundId ||
        JSON.stringify(getMediaLibrary().logo) !== JSON.stringify(mediaSettings.logo)) {
      throw new RemoteActionError('Presenter output or media settings changed. Try again.');
    }
    const next = updateProjection(update);
    return await new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (remoteLayoutWaiter?.version === next.version) {
          if (projection.version === next.version) lateRemoteNavigation = { version: next.version, navigation };
          remoteLayoutWaiter = null;
          resolve('unknown');
        }
      }, 5000);
      remoteLayoutWaiter = { version: next.version, navigation, resolve: (result) => { clearTimeout(timer); resolve(result); } };
    });
  } finally { remoteBusy = false; }
}

async function changeBible<T>(action: () => Promise<T>): Promise<T> {
  bibleChangeEpoch += 1;
  pendingBibleChanges += 1;
  try { return await action(); } finally { pendingBibleChanges -= 1; invalidateStageBible(); }
}

async function changeRemoteAccess<T>(action: () => Promise<T>): Promise<T> {
  remoteAccessEpoch += 1;
  pendingRemoteAccessChanges += 1;
  try { return await action(); } finally { pendingRemoteAccessChanges -= 1; }
}

let codeChangeQueue: Promise<void> = Promise.resolve();
function changeAccessCode<T>(action: () => Promise<T>): Promise<T> {
  const result = codeChangeQueue.then(action);
  codeChangeQueue = result.then(() => undefined, () => undefined);
  return result;
}

function requireController(event: Electron.IpcMainInvokeEvent): void {
  if (!controller || event.sender !== controller.webContents) {
    throw new Error('Only the presenter controls can perform this action.');
  }
}

function requireKnownWindow(event: Electron.IpcMainInvokeEvent): void {
  if (event.sender !== controller?.webContents && event.sender !== output?.webContents) {
    throw new Error('Unknown presenter window.');
  }
}

function outputAvailable(): boolean {
  return Boolean(!outputTransition && output && !output.isDestroyed() && projection.status !== 'stopped');
}

async function captureMirrorFrame(): Promise<Buffer | null> {
  const window = output;
  if (!window || window.isDestroyed() || projection.displayId === null || projection.status !== 'live') return null;
  const version = projection.version;
  if (mirrorCache?.version === version && Date.now() - mirrorCache.time < 200) return mirrorCache.bytes;
  if (!mirrorCapture) {
    const capture = window.webContents.capturePage().then((image) => {
      if (output !== window || window.isDestroyed() || projection.displayId === null || projection.status !== 'live' || projection.version !== version) {
        throw new Error('Projector output changed during capture.');
      }
      if (image.isEmpty()) throw new Error('Projector capture returned an empty image.');
      const bytes = image.toPNG();
      if (!bytes.length) throw new Error('Projector capture could not be encoded.');
      mirrorCache = { version, time: Date.now(), bytes };
      return bytes;
    });
    mirrorCapture = capture;
    const clearCapture = () => { if (mirrorCapture === capture) mirrorCapture = null; };
    void capture.then(clearCapture, clearCapture);
  }
  const capture = mirrorCapture;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const bytes = await Promise.race([capture, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        // A capture that never finishes must not block every later frame.
        if (mirrorCapture === capture) mirrorCapture = null;
        reject(new Error('Projector capture timed out.'));
      }, 3000);
    })]);
    if (output !== window || projection.displayId === null || projection.status !== 'live' || projection.version !== version || mirrorCache?.version !== version) {
      throw new Error('Projector output changed during capture.');
    }
    return bytes;
  } finally { if (timer) clearTimeout(timer); }
}

function stopOutput(notice: string | null): ProjectionState {
  if (projection.status !== 'stopped') {
    restoreAfterStop = notice === null && projection.status === 'live'
      ? projection.announcement ? { kind: 'announcement', announcement: projection.announcement }
        : projection.media ? { kind: 'media', media: projection.media }
        : projection.song ? { kind: 'song', song: projection.song, background: projection.background, backgroundColor: projection.backgroundColor, logo: projection.logo }
        : projection.bible ? { kind: 'bible', bible: projection.bible, background: projection.background, backgroundColor: projection.backgroundColor }
        : projection.text ? { kind: 'text', text: projection.text } : null
      : null;
  }
  if (output && !output.isDestroyed()) {
    const window = output;
    output = null;
    window.hide();
    window.close();
  }
  if (projection.status !== 'stopped') {
    output = null;
    return updateProjection({ status: 'stopped', displayId: null, text: null, bible: null, song: null, media: null, background: null, backgroundColor: 'black', notice });
  }
  return projection;
}

function createController(): void {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 760,
    minHeight: 560,
    title: 'Bethel Presenter',
    autoHideMenuBar: true,
    backgroundColor: '#fdfbf7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  controller = window;
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('render-process-gone', () => {
    stopStage();
    stopOutput('Presenter controls closed unexpectedly. Output was stopped.');
  });
  window.on('closed', () => {
    controller = null;
    stopStage();
    stopOutput(null);
  });
  void window.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html')).catch((error: unknown) => {
    if (quitting || window.isDestroyed() || controller !== window) return;
    dialog.showErrorBox('Unable to start Bethel Presenter', String(error));
    app.quit();
  });
}

async function openOutput(displayId: unknown, preserve: boolean, notice: string | null = null, expectedVersion?: unknown): Promise<ProjectionState> {
  if (outputTransition) throw new Error('Output is changing. Try again.');
  if (expectedVersion !== undefined && expectedVersion !== projection.version) throw new Error('Live output changed. Review it and try again.');
  if (preserve ? projection.status === 'stopped' || !output : projection.status !== 'stopped' || Boolean(output)) {
    throw new Error(preserve ? 'Start output before adding a projector.' : 'Stop the current output before starting again.');
  }
  if (displayId !== null && (typeof displayId !== 'number' || !Number.isSafeInteger(displayId))) throw new Error('Select a valid screen.');
  const display = displayId === null ? null : screen.getAllDisplays().find((item) => item.id === displayId);
  if (displayId !== null && !display) throw new Error('The selected screen is no longer connected. Refresh and select a screen.');
  if (display && stageChanging()) throw new Error('Stage view is changing. Try again.');
  if (display && getStage().enabled && getStage().displayId === display.id) throw new Error('Stage view is using this screen. Choose another screen.');
  outputTransition = true;
  const previous = output;
  let window: BrowserWindow;
  try {
    window = new BrowserWindow({
      ...(display ? display.bounds : { width: 1280, height: 720 }),
      title: 'Bethel Presenter Output',
      fullscreen: display !== null,
      frame: false,
      show: false,
      backgroundColor: '#000000',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
  } catch (error) {
    outputTransition = false;
    throw error;
  }
  window.webContents.setAudioMuted(displayId === null);
  output = window;
  let restored = restoreAfterStop;
  if (restored?.kind === 'announcement') {
    try {
      const current = await getAnnouncements();
      if (output !== window || window.isDestroyed()) throw new Error('Output changed while the previous announcement was being checked.');
      const previousAnnouncement = restored.announcement;
      const currentPost = current.snapshot?.announcements.find((post) => post.id === previousAnnouncement.postId);
      if (!current.connectionMatches || current.snapshot?.sourceId !== previousAnnouncement.sourceId || current.snapshot.branchId !== previousAnnouncement.branchId ||
          !currentPost || currentPost.revision !== previousAnnouncement.revision || (currentPost.visibility.expiresAt !== null && Date.parse(currentPost.visibility.expiresAt) <= Date.now()) ||
          previousAnnouncement.slides.some((slide) => slide.imageDigest && !current.availableDigests.includes(slide.imageDigest))) {
        restored = null;
        notice = 'The previous announcement changed, expired, was removed, or has unavailable images. Select and confirm a current announcement before sending again.';
      }
    } catch (error) {
      window.close(); output = previous; outputTransition = false;
      throw new Error('The previous announcement could not be checked before restoring output.', { cause: error });
    }
  }
  if (!preserve) updateProjection({
    status: restored ? 'live' : 'blank', displayId,
    text: restored?.kind === 'text' ? restored.text : restored?.kind === 'song' ? restored.song.slides[restored.song.index].text :
      restored?.kind === 'announcement' ? announcementText(restored.announcement.slides[restored.announcement.index]) : null,
    announcement: restored?.kind === 'announcement' ? restored.announcement : null,
    bible: restored?.kind === 'bible' ? restored.bible : null,
    song: restored?.kind === 'song' ? restored.song : null,
    media: restored?.kind === 'media' ? restored.media : null,
    background: restored?.kind === 'bible' || restored?.kind === 'song' ? restored.background : null,
    backgroundColor: restored?.kind === 'bible' || restored?.kind === 'song' ? restored.backgroundColor : 'black',
    logo: restored?.kind === 'song' ? restored.logo : getMediaLibrary().logo,
    playbackId: projection.playbackId + 1,
    pending: projection.pending?.kind === 'announcement' && !restored ? null : projection.pending, notice,
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault();
      stopOutput('Output closed with Escape.');
    }
  });
  window.webContents.on('render-process-gone', () => {
    if (output === window) stopOutput('Output stopped because the presentation window failed.');
  });
  window.on('closed', () => {
    if (output !== window) return;
    output = null;
    restoreAfterStop = null;
    updateProjection({ status: 'stopped', displayId: null, text: null, bible: null, song: null, media: null, background: null, backgroundColor: 'black', pending: projection.pending, notice: null });
  });

  try {
    await window.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'), { query: { view: 'output' } });
    if (output !== window || window.isDestroyed()) throw new Error('The output closed before it was ready.');
    if (display) {
      if (!screen.getAllDisplays().some((item) => item.id === display.id)) throw new Error('The selected screen disconnected before it was ready.');
      if (expectedVersion !== undefined && expectedVersion !== projection.version) throw new Error('Live output changed. Review it and try again.');
      window.show();
    }
    if (preserve) updateProjection({ displayId, notice });
    if (previous && !previous.isDestroyed()) { previous.hide(); previous.close(); }
    restoreAfterStop = null;
    return projection;
  } catch (error) {
    if (output === window && preserve && previous && !previous.isDestroyed()) {
      output = previous;
      window.close();
    } else if (output === window) stopOutput('The presentation window could not be opened.');
    if (projection.status === 'stopped' && previous && !previous.isDestroyed()) previous.close();
    throw error;
  } finally { outputTransition = false; }
}

void app.whenReady().then(async () => {
  await initializeAnnouncementCache();
  await initializeDefaultBibles();
  await initializeMedia();
  await initializeMirrorSetting();
  const mediaSettings = getMediaLibrary();
  projection = { ...projection, logo: mediaSettings.logo, mediaAudio: mediaSettings.audio };
  protocol.handle('presenter-announcement', async (request) => {
    try {
      const url = new URL(request.url);
      if (request.method !== 'GET' || url.hostname !== 'asset' || url.search || url.hash || !/^\/[a-f0-9]{64}$/.test(url.pathname)) return new Response(null, { status: 400 });
      const asset = await resolveAnnouncementAsset(url.pathname.slice(1));
      if (!asset) return new Response(null, { status: 404 });
      const bytes = await fs.readFile(asset.path);
      return new Response(bytes, { headers: { 'Content-Type': asset.contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    } catch {
      console.error('An announcement image could not be read.');
      return new Response(null, { status: 500 });
    }
  });
  ipcMain.handle('announcements:get', (event) => { requireController(event); return getAnnouncements(); });
  ipcMain.handle('announcements:stage', (event) => { requireController(event); return stageAnnouncements(); });
  ipcMain.handle('announcements:apply', (event, token: unknown, confirmed: unknown) => {
    requireController(event);
    return applyAnnouncements(token, confirmed);
  });
  ipcMain.handle('announcements:plan', (event, postIds: unknown) => { requireController(event); return planAnnouncementDownload(postIds); });
  ipcMain.handle('announcements:download', (event, token: unknown) => {
    requireController(event);
    return downloadAnnouncementImages(token, (message) => { if (!event.sender.isDestroyed()) event.sender.send('announcements:progress', message); });
  });
  ipcMain.handle('announcements:offline', (event, key: unknown, keep: unknown) => { requireController(event); return setAnnouncementOffline(key, keep); });
  ipcMain.handle('announcements:preview', (event, postId: unknown) => { requireController(event); setAnnouncementPreview(postId); });
  ipcMain.handle('announcements:design', (event, id: unknown, design: unknown) => { requireController(event); return saveAnnouncementDesign(id, design); });
  ipcMain.handle('announcements:cache-mode', (event, mode: unknown) => { requireController(event); return setAnnouncementCacheMode(mode); });
  const announcementDigestsInUse = (): string[] => [projection.announcement, projection.pending?.kind === 'announcement' ? projection.pending.announcement : null,
    restoreAfterStop?.kind === 'announcement' ? restoreAfterStop.announcement : null]
    .flatMap((live) => live?.slides.flatMap((slide) => slide.imageDigest ? [slide.imageDigest] : []) ?? []);
  setAnnouncementProtection(announcementDigestsInUse);
  ipcMain.handle('announcements:cleanup', (event) => {
    requireController(event);
    return cleanupAnnouncementAssets(announcementDigestsInUse());
  });
  function presentAnnouncement(announcement: AnnouncementLive): ProjectionState {
    return updateProjection({ status: 'live', text: announcementText(announcement.slides[announcement.index]), announcement,
      bible: null, song: null, media: null, background: null, backgroundColor: 'black',
      pending: { kind: 'announcement', announcement }, notice: null });
  }
  ipcMain.handle('projection:announcement', async (event, value: unknown, confirmed: unknown) => {
    requireController(event);
    if (!outputAvailable()) throw new Error('Start output before sending an announcement.');
    const version = projection.version;
    const next = parseAnnouncementLive(value);
    const library = await getAnnouncements(), snapshot = library.snapshot;
    const post = snapshot?.announcements.find((item) => item.id === next.postId);
    if (!library.connectionMatches || !snapshot || snapshot.sourceId !== next.sourceId || snapshot.branchId !== next.branchId ||
        !post || post.revision !== next.revision) throw new Error('This announcement was removed, updated, or belongs to another connection. Refresh the workspace.');
    next.branchName = snapshot.branchName;
    if (post.visibility.expiresAt && Date.parse(post.visibility.expiresAt) <= Date.now() && confirmed !== true) throw new Error('Confirm sending this expired website-listed announcement first.');
    const referencedImages = new Set([...(post.kind === 'meetings' && post.poster ? [post.poster.assetId] : []),
      ...(post.kind === 'gallery' ? post.images.map((image) => image.assetId) : []),
      ...[post.body.en, post.body.ta].flatMap((doc) => doc?.blocks.flatMap((block) => block.t === 'img' ? [block.imageId] : []) ?? [])]);
    for (const slide of next.slides) if (slide.imageDigest && (!library.availableDigests.includes(slide.imageDigest) ||
      !snapshot.assets.some((asset) => asset.sha256 === slide.imageDigest && referencedImages.has(asset.id)))) throw new Error('A required announcement image is not available for this post.');
    if (!outputAvailable() || projection.version !== version) throw new Error('Output changed before the announcement could be sent. Review and send again.');
    return presentAnnouncement(next);
  });
  ipcMain.handle('projection:announcement-slide', (event, index: unknown) => {
    requireController(event);
    if (!outputAvailable() || projection.pending?.kind !== 'announcement') throw new Error('No Live announcement snapshot is available.');
    const live = projection.pending.announcement;
    if (typeof index !== 'number' || !Number.isSafeInteger(index) || !live.slides[index]) throw new Error('Invalid Live announcement slide.');
    return presentAnnouncement({ ...live, index });
  });
  ipcMain.on('projection:announcement-error', (event, digest: unknown) => {
    if (event.sender === output?.webContents && typeof digest === 'string' &&
        projection.announcement?.slides.some((slide) => slide.imageDigest === digest) &&
        !projection.notice?.startsWith('A frozen announcement image could not')) {
      updateProjection({ notice: 'A frozen announcement image could not be displayed. Blank output and repair the cache.' });
    }
  });
  protocol.handle('presenter-media', async (request) => {
    try {
      const url = new URL(request.url);
      if ((request.method !== 'GET' && request.method !== 'HEAD') || url.hostname !== 'asset' ||
          url.search || url.hash || !/^\/[a-z0-9-]+$/.test(url.pathname)) return new Response(null, { status: 400 });
      const file = mediaFile(url.pathname.slice(1));
      const stats = await fs.stat(file);
      if (!stats.isFile() || !Number.isSafeInteger(stats.size)) return new Response(null, { status: 404 });
      const extension = path.extname(file).toLowerCase();
      const headers = new Headers({
        'Accept-Ranges': 'bytes',
        'Content-Type': extension === '.mp4' ? 'video/mp4' : extension === '.png' ? 'image/png' : 'image/jpeg',
        'Cache-Control': 'no-store',
      });
      const range = request.headers.get('range');
      let start = 0;
      let end = stats.size - 1;
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match || (!match[1] && !match[2]) || stats.size === 0) {
          headers.set('Content-Range', `bytes */${stats.size}`);
          return new Response(null, { status: 416, headers });
        }
        if (match[1]) {
          start = Number(match[1]);
          end = match[2] ? Number(match[2]) : end;
        } else {
          const suffix = Number(match[2]);
          if (!Number.isSafeInteger(suffix) || suffix <= 0) {
            headers.set('Content-Range', `bytes */${stats.size}`);
            return new Response(null, { status: 416, headers });
          }
          start = Math.max(0, stats.size - suffix);
        }
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= stats.size || end < start) {
          headers.set('Content-Range', `bytes */${stats.size}`);
          return new Response(null, { status: 416, headers });
        }
        end = Math.min(end, stats.size - 1);
        headers.set('Content-Range', `bytes ${start}-${end}/${stats.size}`);
      }
      headers.set('Content-Length', String(stats.size ? end - start + 1 : 0));
      const status = range ? 206 : 200;
      if (request.method === 'HEAD') return new Response(null, { status, headers });
      const response = await net.fetch(pathToFileURL(file).href, {
        headers: range ? { Range: `bytes=${start}-${end}` } : undefined,
        signal: request.signal,
      });
      if (!response.ok) throw new Error(`Unable to open media (${response.status}).`);
      return new Response(response.body, { status, headers });
    } catch (error) {
      console.error('Media could not be loaded:', error);
      return new Response(null, { status: 404 });
    }
  });
  ipcMain.handle('media:library', (event) => {
    requireController(event);
    return getMediaLibrary();
  });
  ipcMain.handle('media:import', (event) => {
    requireController(event);
    if (!controller) throw new Error('Presenter controls are unavailable.');
    return importMedia(controller);
  });
  ipcMain.handle('media:remove', async (event, id: unknown) => {
    requireController(event);
    const result = await removeMedia(id, (candidate) => Boolean(
      projection.media?.id === candidate || projection.background?.id === candidate ||
      (restoreAfterStop?.kind === 'media' && restoreAfterStop.media.id === candidate) ||
      ((restoreAfterStop?.kind === 'bible' || restoreAfterStop?.kind === 'song') && restoreAfterStop.background?.id === candidate)));
    if ((projection.pending?.kind === 'media' && projection.pending.media.id === id) ||
        ((projection.pending?.kind === 'bible' || projection.pending?.kind === 'song') && projection.pending.background?.id === id)) updateProjection({ pending: null });
    return result;
  });
  ipcMain.handle('media:assign', (event, slot: unknown, id: unknown, expectedId: unknown) => {
    requireController(event);
    return assignMedia(slot, id, expectedId);
  });
  ipcMain.handle('media:background', (event, id: unknown) => {
    requireController(event);
    return setBackground(id);
  });
  ipcMain.handle('media:options', async (event, logo: unknown, audio: unknown) => {
    requireController(event);
    const settings = await setOptions(logo, audio);
    updateProjection({ logo: projection.song ? projection.logo : settings.logo, mediaAudio: settings.audio });
    return settings;
  });
  ipcMain.handle('branch-key:status', (event) => { requireController(event); return branchKeyConfigured(); });
  ipcMain.handle('branch-key:save', (event, key: unknown) => { requireController(event); return saveBranchKey(key); });
  ipcMain.handle('branch-key:remove', (event) => { requireController(event); return removeBranchKey(); });
  ipcMain.handle('remote-code:status', (event) => { requireController(event); return remoteCodeConfigured(); });
  ipcMain.handle('remote-code:save', async (event, code: unknown) => {
    requireController(event);
    return changeAccessCode(() => changeRemoteAccess(async () => {
      if (await chatCodeMatches(code)) throw new Error('The Remote code must be different from the chat code.');
      const result = await saveRemoteCode(code);
      remoteAccessChanged();
      return result;
    }));
  });
  const notifyRemote = () => {
    if (controller && !controller.isDestroyed()) controller.webContents.send('remote:changed');
  };
  ipcMain.on('remote:settings-reply', (event, id: unknown, value: unknown) => {
    if (event.sender !== controller?.webContents || !remoteSettingsWaiter || id !== remoteSettingsWaiter.id || !validRemoteSettings(value)) return;
    const waiter = remoteSettingsWaiter;
    remoteSettingsWaiter = null;
    waiter.resolve(value);
  });
  ipcMain.handle('remote:status', (event) => { requireController(event); return remoteStatus(); });
  ipcMain.handle('remote:start', (event, address: unknown) => {
    requireController(event); return startRemote(address, () => projection, () => recentBibleReferences, presentRemote, captureMirrorFrame, notifyRemote);
  });
  ipcMain.handle('remote:stop', (event) => { requireController(event); return stopRemote(); });
  ipcMain.handle('remote:mirror', async (event, enabled: unknown) => {
    requireController(event);
    try { await saveMirrorEnabled(enabled); } finally { mirrorCache = null; notifyRemote(); }
    return remoteStatus();
  });
  ipcMain.handle('remote:approve', (event, id: unknown, role: unknown) => {
    requireController(event); return approveRequest(id, role);
  });
  ipcMain.handle('remote:deny', async (event, id: unknown) => {
    requireController(event); denyRequest(id); return remoteStatus();
  });
  ipcMain.handle('remote:revoke', async (event, id: unknown) => {
    requireController(event);
    return changeRemoteAccess(async () => { await revokeRemoteDevice(id); wakeStage(); notifyRemote(); return remoteStatus(); });
  });
  initializeStage(() => projection, (state) => {
    if (controller && !controller.isDestroyed()) controller.webContents.send('stage:changed', state);
  });
  ipcMain.handle('stage:get', (event) => { requireController(event); return getStage(); });
  ipcMain.handle('stage:start', (event, options: unknown) => {
    requireController(event);
    if (outputTransition) throw new Error('Output is changing. Try again.');
    return startStage(options, projection.displayId);
  });
  ipcMain.handle('stage:stop', (event) => { requireController(event); return stopStage(); });
  ipcMain.handle('stage:next', (event, next: unknown) => { requireController(event); return setStageNext(next); });
  ipcMain.handle('stage:layout', (event, layout: unknown) => { requireController(event); return setStageLayout(layout); });
  ipcMain.handle('stage:message', (event, message: unknown) => { requireController(event); return setStageMessage(message); });
  ipcMain.handle('stage:timer', (event, action: unknown) => { requireController(event); return changeStageTimer(action); });
  ipcMain.handle('stage:view', (event) => {
    if (!isStageWindow(event.sender)) requireController(event);
    return stageSnapshot();
  });
  observeChat(() => { if (controller && !controller.isDestroyed()) controller.webContents.send('chat:changed'); });
  ipcMain.handle('chat:status', (event) => { requireController(event); return chatStatus(); });
  ipcMain.handle('chat:code', (event, code: unknown) => { requireController(event); return changeAccessCode(() => configureChat(code)); });
  ipcMain.handle('chat:start', (event, address: unknown) => { requireController(event); return startChat(address); });
  ipcMain.handle('chat:stop', (event) => { requireController(event); return stopChat(); });
  ipcMain.handle('chat:approve', (event, id: unknown) => { requireController(event); return approveChat(id); });
  ipcMain.handle('chat:deny', (event, id: unknown) => { requireController(event); return denyChat(id); });
  ipcMain.handle('chat:revoke', (event, id: unknown) => { requireController(event); return revokeChat(id); });
  ipcMain.handle('chat:remove-inactive', (event, id: unknown) => { requireController(event); return removeInactiveChat(id); });
  ipcMain.handle('chat:create-group', (event, name: unknown, memberId: unknown) => { requireController(event); return createGroup(name, memberId); });
  ipcMain.handle('chat:delete-group', (event, id: unknown) => { requireController(event); return deleteGroup(id); });
  ipcMain.handle('chat:member', (event, groupId: unknown, memberId: unknown, add: unknown) => { requireController(event); return changeMember(groupId, memberId, add); });
  ipcMain.handle('chat:send', (event, groupId: unknown, text: unknown) => { requireController(event); return sendPresenter(groupId, text); });
  ipcMain.handle('obs:settings', (event) => { requireController(event); return getObsSettings(); });
  ipcMain.handle('obs:render-status', (event, slot: unknown) => { requireController(event); return getObsRenderStatus(slot); });
  ipcMain.handle('obs:save', (event, slot: unknown, config: unknown, revision: unknown) => {
    requireController(event); return saveObsSettings(slot, config, revision);
  });
  ipcMain.handle('obs:import-artwork', (event) => {
    requireController(event);
    if (!controller) throw new Error('Presenter controls are unavailable.');
    return importObsArtwork(controller);
  });
  ipcMain.handle('obs:artwork', async (event, id: unknown) => {
    requireController(event); return `data:image/png;base64,${(await readObsArtwork(id)).toString('base64')}`;
  });
  ipcMain.handle('obs-control:get', (event) => { requireController(event); return getObsControl(); });
  ipcMain.handle('obs-control:find', (event, port: unknown) => { requireController(event); return findObs(port); });
  ipcMain.handle('obs-control:connect', (event, request: unknown) => { requireController(event); return connectObs(request); });
  ipcMain.handle('obs-control:disconnect', (event) => { requireController(event); return disconnectObs(); });
  ipcMain.handle('obs-control:forget', (event) => { requireController(event); return forgetObs(); });
  ipcMain.handle('obs-control:action', (event, action: unknown) => { requireController(event); return obsAction(action); });
  ipcMain.handle('obs-control:restart-preview', (event, scene: unknown) => { requireController(event); return restartObsPreview(scene); });
  ipcMain.handle('obs-control:pictures', (event) => { requireController(event); return obsPictures(); });
  ipcMain.handle('obs-control:health', (event) => { requireController(event); return obsHealth(); });
  ipcMain.handle('website-song-sync:status', (event) => { requireController(event); return getWebsiteSyncStatus(); });
  ipcMain.handle('website-song-sync:configure', (event, endpoint: unknown, key: unknown) => {
    requireController(event); return configureWebsiteSync(endpoint, key);
  });
  ipcMain.handle('website-song-sync:stage', (event) => { requireController(event); return stageWebsiteSongSync(); });
  ipcMain.handle('website-media-sync:stage', (event) => { requireController(event); return stageWebsiteMediaSync(); });
  ipcMain.handle('website-media-sync:apply', (event, token: unknown, mediaIds: unknown, slots: unknown) => {
    requireController(event); return applyWebsiteMediaSync(token, mediaIds, slots);
  });
  ipcMain.handle('bible:library', (event) => {
    requireController(event);
    return getBibleLibrary();
  });
  ipcMain.handle('bible:import', (event, language: unknown) => {
    requireController(event);
    if (!controller) throw new Error('Presenter controls are unavailable.');
    const window = controller;
    return importBible(window, language, changeBible);
  });
  ipcMain.handle('bible:remove', (event, id: unknown) => {
    requireController(event);
    return changeBible(() => removeBible(id));
  });
  ipcMain.handle('bible:set-roles', (event, primaryId: unknown, secondaryId: unknown, confirmed: unknown) => {
    requireController(event);
    return changeBible(() => setBibleRoles(primaryId, secondaryId, confirmed));
  });
  ipcMain.handle('bible:chapters', (event, book: unknown) => {
    requireController(event);
    return getBibleChapters(book);
  });
  ipcMain.handle('bible:verses', (event, book: unknown, chapter: unknown) => {
    requireController(event);
    return getBibleVerses(book, chapter);
  });
  ipcMain.handle('bible:recent', (event): RecentBibleReference[] => {
    requireController(event);
    return recentBibleReferences;
  });
  ipcMain.handle('songs:library', (event) => { requireController(event); return getSongs(); });
  ipcMain.handle('songs:update', (event, value: unknown, generation: unknown) => { requireController(event); return updateSongs(value, generation); });
  ipcMain.handle('schedule:save-file', (event) => {
    requireController(event);
    if (!controller) throw new Error('Presenter controls are unavailable.');
    return saveScheduleFile(controller);
  });
  ipcMain.handle('schedule:open-file', (event) => {
    requireController(event);
    if (!controller) throw new Error('Presenter controls are unavailable.');
    return openScheduleFile(controller);
  });
  ipcMain.handle('schedule:apply-file', (event, token: unknown) => {
    requireController(event);
    return applyScheduleFile(token);
  });
  ipcMain.handle('songs:stage', (event, intent: unknown) => {
    requireController(event);
    if (!controller) throw new Error('Presenter controls are unavailable.');
    return stageSongs(controller, intent);
  });
  ipcMain.handle('songs:apply', (event, token: unknown) => { requireController(event); return applyStagedSongs(token); });
  ipcMain.handle('songs:backups', (event) => { requireController(event); return listSongBackups(); });
  ipcMain.handle('songs:stage-backup', (event, id: unknown) => { requireController(event); return stageManagedBackup(id); });
  ipcMain.handle('songs:reset', (event, confirmation: unknown) => { requireController(event); return resetSongs(confirmation); });
  ipcMain.handle('songs:backup', (event) => {
    requireController(event);
    if (!controller) throw new Error('Presenter controls are unavailable.');
    return exportSongBackup(controller);
  });
  ipcMain.handle('songs:submission', (event, ids: unknown) => {
    requireController(event);
    if (!controller) throw new Error('Presenter controls are unavailable.');
    return exportSongSubmission(controller, ids);
  });
  ipcMain.handle('displays:list', (event): DisplayInfo[] => {
    requireController(event);
    const primaryId = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((display, index) => ({
      id: display.id,
      label: display.label || `Display ${index + 1}`,
      width: display.size.width,
      height: display.size.height,
      isPrimary: display.id === primaryId,
    }));
  });
  ipcMain.handle('projection:get', (event): ProjectionState => {
    requireKnownWindow(event);
    return projection;
  });
  ipcMain.handle('projection:start', (event, displayId: unknown) => {
    requireController(event);
    return openOutput(displayId, false);
  });
  ipcMain.handle('projection:attach', (event, displayId: unknown, expectedVersion: unknown) => {
    requireController(event);
    if (projection.displayId !== null || displayId === null) throw new Error('A projector is already active or the selected screen is invalid.');
    if (typeof expectedVersion !== 'number' || !Number.isSafeInteger(expectedVersion)) throw new Error('Review Live output before adding a projector.');
    return openOutput(displayId, true, null, expectedVersion);
  });
  ipcMain.handle('projection:show', (event, value: unknown): ProjectionState => {
    requireController(event);
    if (!outputAvailable()) throw new Error('Start output or wait for the output change to finish.');
    if (typeof value !== 'string' || !value.trim() || value.length > 200 || value.split(/\r\n|\r|\n/).length > 8) {
      throw new Error('Enter 1 to 200 characters on no more than 8 lines.');
    }
    const text = value.trim();
    return updateProjection({ status: 'live', displayId: projection.displayId, text, bible: null, song: null, media: null, background: null, backgroundColor: 'black', logo: getMediaLibrary().logo, pending: { kind: 'text', text }, notice: null });
  });
  ipcMain.handle('projection:show-bible', async (event, value: unknown): Promise<ProjectionState> => {
    requireController(event);
    if (!value || typeof value !== 'object' || !('text' in value) || !('reference' in value) ||
        typeof value.text !== 'string' || !value.text.trim() || value.text.length > 6002 ||
        value.text.split(/\r\n|\r|\n/).length > 8 || typeof value.reference !== 'string' ||
        !value.reference.trim() || value.reference.length > 300 || value.reference.split(/\r\n|\r|\n/).length > 2 ||
        !('primaryId' in value) || typeof value.primaryId !== 'string' || !value.primaryId || value.primaryId.length > 100 ||
        !('secondaryId' in value) || typeof value.secondaryId !== 'string' || !value.secondaryId || value.secondaryId.length > 100 ||
        !('appearance' in value) || !value.appearance || typeof value.appearance !== 'object' ||
        !('font' in value.appearance) || !isProjectionFont(value.appearance.font) ||
        !('shadow' in value.appearance) || typeof value.appearance.shadow !== 'boolean' ||
        ('secondaryFont' in value.appearance && value.appearance.secondaryFont !== 'same' && !isProjectionFont(value.appearance.secondaryFont))) {
      throw new Error('This verse or its output settings are invalid or too long to display.');
    }
    let location: BibleLocation | undefined;
    if ('location' in value && value.location !== undefined) {
      const item = value.location;
      if (!item || typeof item !== 'object' ||
          !('book' in item) || typeof item.book !== 'number' || !Number.isSafeInteger(item.book) || item.book < 1 ||
          !('chapter' in item) || typeof item.chapter !== 'number' || !Number.isSafeInteger(item.chapter) || item.chapter < 1 ||
          !('verse' in item) || typeof item.verse !== 'number' || !Number.isSafeInteger(item.verse) || item.verse < 1) {
        throw new Error('Invalid Bible reference.');
      }
      location = { book: item.book, chapter: item.chapter, verse: item.verse };
    }
    let translations: BibleSlide['translations'];
    if ('translations' in value && value.translations !== undefined) {
      const entries = value.translations;
      if (!entries || typeof entries !== 'object' || !('primary' in entries) || !('secondary' in entries)) {
        throw new Error('Invalid Bible translation snapshot.');
      }
      const part = (entry: unknown): { text: string | null; reference: string } => {
        if (!entry || typeof entry !== 'object' || !('text' in entry) ||
            (entry.text !== null && (typeof entry.text !== 'string' || entry.text.length > 3000)) ||
            !('reference' in entry) || typeof entry.reference !== 'string' || !entry.reference.trim() || entry.reference.length > 300) {
          throw new Error('Invalid Bible translation snapshot.');
        }
        return { text: entry.text, reference: entry.reference };
      };
      translations = { primary: part(entries.primary), secondary: part(entries.secondary) };
    }
    let verseRole: BibleSlide['verseRole'];
    if ('verseRole' in value && value.verseRole !== undefined) {
      if (value.verseRole !== 'primary' && value.verseRole !== 'secondary' && value.verseRole !== 'both') {
        throw new Error('Invalid Bible output language.');
      }
      verseRole = value.verseRole;
    }
    const bible: BibleSlide = {
      text: value.text.trim(), reference: value.reference.trim(), primaryId: value.primaryId, secondaryId: value.secondaryId,
      appearance: { font: value.appearance.font, shadow: value.appearance.shadow,
        secondaryFont: 'secondaryFont' in value.appearance && (value.appearance.secondaryFont === 'same' ||
          isProjectionFont(value.appearance.secondaryFont)) ? value.appearance.secondaryFont : 'same' },
      ...(location ? { location } : {}),
      ...(translations ? { translations } : {}),
      ...(verseRole ? { verseRole } : {}),
    };
    const backgroundId = getMediaLibrary().backgroundId;
    const backgroundColor: BackgroundColor = backgroundId === 'solid-cream' ? 'cream' : backgroundId === 'solid-wine' ? 'wine' : 'black';
    const background = backgroundId && backgroundColor === 'black' ? await ensureMediaAvailable(backgroundId) : null;
    const pending = { kind: 'bible' as const, bible, background, backgroundColor };
    if (projection.status === 'stopped') return updateProjection({ ...projection, pending, notice: null });
    if (!outputAvailable()) throw new Error('Output is unavailable or changing. Try again.');
    return updateProjection({ status: 'live', displayId: projection.displayId, text: null, bible, song: null, media: null, background, backgroundColor, logo: getMediaLibrary().logo, pending, notice: null });
  });
  ipcMain.handle('projection:show-song', async (event, value: unknown): Promise<ProjectionState> => {
    requireController(event);
    if (!outputAvailable()) throw new Error('Start output before sending a song live.');
    if (!value || typeof value !== 'object' || !('title' in value) || typeof value.title !== 'string' || !value.title.trim() || value.title.length > 1000 ||
        !('slides' in value) || !Array.isArray(value.slides) || !value.slides.length || value.slides.length > 1000 ||
        !('index' in value) || typeof value.index !== 'number' || !Number.isSafeInteger(value.index) || value.index < 0 || value.index >= value.slides.length ||
        ('id' in value && value.id !== undefined && (typeof value.id !== 'string' || !value.id || value.id.length > 200)) ||
        !('appearance' in value) || !value.appearance || typeof value.appearance !== 'object' ||
        !('font' in value.appearance) || !isProjectionFont(value.appearance.font) ||
        !('shadow' in value.appearance) || typeof value.appearance.shadow !== 'boolean' ||
        ('showSongLabel' in value.appearance && typeof value.appearance.showSongLabel !== 'boolean')) throw new Error('Invalid song or output settings.');
    const slides: SongLive['slides'] = value.slides.map((entry: unknown) => {
      if (!entry || typeof entry !== 'object' || !('label' in entry) || typeof entry.label !== 'string' || entry.label.length > 500 ||
          !('text' in entry) || typeof entry.text !== 'string' || !entry.text.trim() || entry.text.length > 100_000) throw new Error('Invalid song slide.');
      return { label: entry.label, text: entry.text };
    });
    const song: SongLive = { ...('id' in value && typeof value.id === 'string' ? { id: value.id } : {}),
      title: value.title, slides, index: value.index, appearance: { font: value.appearance.font, shadow: value.appearance.shadow,
        showSongLabel: 'showSongLabel' in value.appearance && value.appearance.showSongLabel === true } };
    const settings = getMediaLibrary();
    const backgroundColor: BackgroundColor = settings.backgroundId === 'solid-cream' ? 'cream' : settings.backgroundId === 'solid-wine' ? 'wine' : 'black';
    const background = settings.backgroundId && backgroundColor === 'black' ? await ensureMediaAvailable(settings.backgroundId) : null;
    if (!outputAvailable()) throw new Error('The output screen is no longer available.');
    const pending = { kind: 'song' as const, song, background, backgroundColor, logo: settings.logo };
    return updateProjection({ status: 'live', text: song.slides[song.index].text, bible: null, song, media: null, background, backgroundColor,
      logo: settings.logo, pending, notice: null });
  });
  ipcMain.handle('projection:show-live-song-slide', (event, index: unknown): ProjectionState => {
    requireController(event);
    if (!outputAvailable() || projection.pending?.kind !== 'song') throw new Error('No live song snapshot is available.');
    const pending = projection.pending;
    if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0 || index >= pending.song.slides.length) throw new Error('Invalid song slide.');
    const song = { ...pending.song, index };
    return updateProjection({ status: 'live', text: song.slides[index].text, bible: null, song, media: null,
      background: pending.background, backgroundColor: pending.backgroundColor, logo: pending.logo,
      pending: { ...pending, song }, notice: null });
  });
  ipcMain.handle('projection:show-media', async (event, id: unknown): Promise<ProjectionState> => {
    requireController(event);
    if (!outputAvailable()) throw new Error('Start output before showing media.');
    const media = await ensureMediaAvailable(id);
    if (!outputAvailable()) throw new Error('The output screen is no longer available.');
    return updateProjection({ status: 'live', text: null, bible: null, song: null, media, background: null, backgroundColor: 'black', logo: getMediaLibrary().logo,
      playbackId: projection.playbackId + 1, pending: { kind: 'media', media }, notice: null });
  });
  ipcMain.handle('projection:blank', (event): ProjectionState => {
    requireController(event);
    if (!outputAvailable()) throw new Error('Start output or wait for the output change to finish.');
    return updateProjection({ status: 'blank', displayId: projection.displayId, text: null, bible: null, song: null, media: null, background: null, backgroundColor: 'black', pending: projection.pending, notice: null });
  });
  ipcMain.handle('projection:unblank', async (event): Promise<ProjectionState> => {
    requireController(event);
    if (!outputAvailable()) throw new Error('Start output or wait for the output change to finish.');
    const held = projection.pending;
    if (projection.status !== 'blank' || !held) throw new Error('There is nothing blanked to show.');
    const version = projection.version;
    if (held.kind === 'media') await ensureMediaAvailable(held.media.id);
    if (!outputAvailable() || projection.version !== version) throw new Error('Output changed. Review it and try again.');
    if (held.kind === 'announcement') return presentAnnouncement(held.announcement);
    return updateProjection({ status: 'live',
      text: held.kind === 'text' ? held.text : held.kind === 'song' ? held.song.slides[held.song.index].text : null,
      bible: held.kind === 'bible' ? held.bible : null,
      song: held.kind === 'song' ? held.song : null,
      media: held.kind === 'media' ? held.media : null,
      background: held.kind === 'bible' || held.kind === 'song' ? held.background : null,
      backgroundColor: held.kind === 'bible' || held.kind === 'song' ? held.backgroundColor : 'black',
      logo: held.kind === 'song' ? held.logo : getMediaLibrary().logo,
      playbackId: projection.playbackId + 1, notice: null });
  });
  ipcMain.handle('projection:stop', (event): ProjectionState => {
    requireController(event);
    return stopOutput(null);
  });
  ipcMain.on('projection:layout', (event, version: unknown, tooSmall: unknown, overflow: unknown) => {
    if (!output || event.sender !== output.webContents || version !== projection.version || projection.status !== 'live' ||
        typeof tooSmall !== 'boolean' || typeof overflow !== 'boolean' || projection.notice?.startsWith('The current media could not') ||
        projection.notice?.startsWith('A frozen announcement image could not')) return;
    if (remoteLayoutWaiter?.version === version) {
      const waiter = remoteLayoutWaiter;
      remoteLayoutWaiter = null;
      if (!overflow && controller && !controller.isDestroyed()) controller.webContents.send('remote:navigate', waiter.navigation);
      waiter.resolve(overflow ? 'unknown' : 'confirmed');
    } else if (lateRemoteNavigation?.version === version) {
      if (!overflow && controller && !controller.isDestroyed()) controller.webContents.send('remote:navigate', lateRemoteNavigation.navigation);
      lateRemoteNavigation = null;
    }
    if (!overflow && projection.bible?.location) {
      const { book, chapter, verse } = projection.bible.location;
      const next: RecentBibleReference = { book, chapter, verse, primaryId: projection.bible.primaryId,
        secondaryId: projection.bible.secondaryId, reference: projection.bible.reference };
      const first = recentBibleReferences[0];
      if (!first || first.book !== book || first.chapter !== chapter || first.verse !== verse ||
          first.primaryId !== next.primaryId || first.secondaryId !== next.secondaryId || first.reference !== next.reference) {
        recentBibleReferences = [next, ...recentBibleReferences.filter((entry) =>
          entry.book !== book || entry.chapter !== chapter || entry.verse !== verse ||
          ![entry.primaryId, entry.secondaryId].some((id) => id === next.primaryId || id === next.secondaryId))];
        if (controller && !controller.isDestroyed()) controller.webContents.send('bible:recent-changed', recentBibleReferences);
      }
    }
    if (projection.notice?.startsWith('The projector disconnected.')) return;
    const notice = overflow ? 'The current slide does not fit on the output screen. Blank it and use shorter content.'
      : tooSmall ? 'The current slide is very small on the output screen. Check readability before presenting.' : null;
    if (projection.notice !== notice) updateProjection({ ...projection, notice });
  });
  ipcMain.on('projection:failure', (event) => {
    if (output && event.sender === output.webContents) stopOutput('Output stopped because its presentation state could not be loaded.');
  });
  ipcMain.on('projection:media-error', (event, id: unknown) => {
    if (output && event.sender === output.webContents && typeof id === 'string' &&
        (projection.media?.id === id || projection.background?.id === id)) {
      updateProjection({ notice: 'The current media could not be displayed. Check the file and codec, or choose another item.' });
    }
  });

  const notifyDisplaysChanged = () => {
    if (controller && !controller.isDestroyed()) controller.webContents.send('displays:changed');
  };
  screen.on('display-added', () => { reconcileStageDisplay(); notifyDisplaysChanged(); });
  screen.on('display-metrics-changed', () => { reconcileStageDisplay(); notifyDisplaysChanged(); });
  screen.on('display-removed', (_event, display) => {
    stageDisplayRemoved(display.id);
    reconcileStageDisplay();
    if (projection.displayId === display.id) {
      if (output && !output.isDestroyed()) {
        output.webContents.setAudioMuted(true);
        output.hide();
      }
      updateProjection({ displayId: null, notice: 'The projector disconnected. Switching to OBS and Remote only.' });
      void openOutput(null, true, 'The projector disconnected. OBS and Remote Live continue without a screen.')
        .catch((error: unknown) => stopOutput(`The projector disconnected and screen-free output could not start: ${error instanceof Error ? error.message : String(error)}`));
    }
    notifyDisplaysChanged();
  });

  createController();
  startObsControl((state) => {
    if (controller && !controller.isDestroyed()) controller.webContents.send('obs-control:changed', state);
  });
  app.on('activate', () => {
    if (!controller) createController();
  });
}).catch((error: unknown) => {
  dialog.showErrorBox('Unable to start Bethel Presenter', String(error));
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
