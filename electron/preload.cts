import { contextBridge, ipcRenderer } from 'electron';
import type { PresenterAPI, ProjectionState, RecentBibleReference, RemoteNavigation } from '../shared/display';

const api: PresenterAPI = {
  getDisplays: () => ipcRenderer.invoke('displays:list'),
  getProjection: () => ipcRenderer.invoke('projection:get'),
  startProjection: (displayId) => ipcRenderer.invoke('projection:start', displayId),
  attachProjection: (displayId, expectedVersion) => ipcRenderer.invoke('projection:attach', displayId, expectedVersion),
  showProjection: (text) => ipcRenderer.invoke('projection:show', text),
  showBibleProjection: (slide) => ipcRenderer.invoke('projection:show-bible', slide),
  showSongProjection: (song) => ipcRenderer.invoke('projection:show-song', song),
  showLiveSongSlide: (index) => ipcRenderer.invoke('projection:show-live-song-slide', index),
  blankProjection: () => ipcRenderer.invoke('projection:blank'),
  stopProjection: () => ipcRenderer.invoke('projection:stop'),
  showMedia: (id) => ipcRenderer.invoke('projection:show-media', id),
  getMediaLibrary: () => ipcRenderer.invoke('media:library'),
  importMedia: () => ipcRenderer.invoke('media:import'),
  removeMedia: (id) => ipcRenderer.invoke('media:remove', id),
  assignMedia: (slot, id, expectedId) => ipcRenderer.invoke('media:assign', slot, id, expectedId),
  setMediaBackground: (id) => ipcRenderer.invoke('media:background', id),
  setMediaOptions: (logo, audio) => ipcRenderer.invoke('media:options', logo, audio),
  branchKeyConfigured: () => ipcRenderer.invoke('branch-key:status'),
  saveBranchKey: (key) => ipcRenderer.invoke('branch-key:save', key),
  removeBranchKey: () => ipcRenderer.invoke('branch-key:remove'),
  remoteCodeConfigured: () => ipcRenderer.invoke('remote-code:status'),
  saveRemoteCode: (code) => ipcRenderer.invoke('remote-code:save', code),
  getRemoteStatus: () => ipcRenderer.invoke('remote:status'),
  startRemote: (address) => ipcRenderer.invoke('remote:start', address),
  stopRemote: () => ipcRenderer.invoke('remote:stop'),
  approveRemoteRequest: (id, role) => ipcRenderer.invoke('remote:approve', id, role),
  denyRemoteRequest: (id) => ipcRenderer.invoke('remote:deny', id),
  revokeRemoteDevice: (id) => ipcRenderer.invoke('remote:revoke', id),
  onRemoteChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('remote:changed', listener);
    return () => ipcRenderer.removeListener('remote:changed', listener);
  },
  onRemoteSettingsRequest: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, id: string) => callback(id);
    ipcRenderer.on('remote:settings-request', listener);
    return () => ipcRenderer.removeListener('remote:settings-request', listener);
  },
  replyRemoteSettings: (id, settings) => ipcRenderer.send('remote:settings-reply', id, settings),
  onRemoteNavigation: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, navigation: RemoteNavigation) => callback(navigation);
    ipcRenderer.on('remote:navigate', listener);
    return () => ipcRenderer.removeListener('remote:navigate', listener);
  },
  getObsSettings: () => ipcRenderer.invoke('obs:settings'),
  saveObsSettings: (slot, config, revision) => ipcRenderer.invoke('obs:save', slot, config, revision),
  importObsArtwork: () => ipcRenderer.invoke('obs:import-artwork'),
  getObsArtwork: (id) => ipcRenderer.invoke('obs:artwork', id),
  getWebsiteSyncStatus: () => ipcRenderer.invoke('website-song-sync:status'),
  configureWebsiteSync: (endpoint, key) => ipcRenderer.invoke('website-song-sync:configure', endpoint, key),
  stageWebsiteSongSync: () => ipcRenderer.invoke('website-song-sync:stage'),
  stageWebsiteMediaSync: () => ipcRenderer.invoke('website-media-sync:stage'),
  applyWebsiteMediaSync: (token, mediaIds, slots) => ipcRenderer.invoke('website-media-sync:apply', token, mediaIds, slots),
  reportMediaFailure: (id) => ipcRenderer.send('projection:media-error', id),
  reportProjectionLayout: (version, tooSmall, overflow) => ipcRenderer.send('projection:layout', version, tooSmall, overflow),
  reportProjectionFailure: () => ipcRenderer.send('projection:failure'),
  getBibleLibrary: () => ipcRenderer.invoke('bible:library'),
  importBible: (language) => ipcRenderer.invoke('bible:import', language),
  removeBible: (id) => ipcRenderer.invoke('bible:remove', id),
  setBibleRoles: (primaryId, secondaryId, confirmed) => ipcRenderer.invoke('bible:set-roles', primaryId, secondaryId, confirmed),
  getBibleChapters: (book) => ipcRenderer.invoke('bible:chapters', book),
  getBibleVerses: (book, chapter) => ipcRenderer.invoke('bible:verses', book, chapter),
  getRecentBibleReferences: () => ipcRenderer.invoke('bible:recent'),
  onRecentBibleReferencesChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, references: RecentBibleReference[]) => callback(references);
    ipcRenderer.on('bible:recent-changed', listener);
    return () => ipcRenderer.removeListener('bible:recent-changed', listener);
  },
  getSongs: () => ipcRenderer.invoke('songs:library'),
  updateSongs: (library, generation) => ipcRenderer.invoke('songs:update', library, generation),
  saveScheduleFile: () => ipcRenderer.invoke('schedule:save-file'),
  openScheduleFile: () => ipcRenderer.invoke('schedule:open-file'),
  applyScheduleFile: (token) => ipcRenderer.invoke('schedule:apply-file', token),
  stageSongs: (intent) => ipcRenderer.invoke('songs:stage', intent),
  listSongBackups: () => ipcRenderer.invoke('songs:backups'),
  stageSongBackup: (id) => ipcRenderer.invoke('songs:stage-backup', id),
  applyStagedSongs: (token) => ipcRenderer.invoke('songs:apply', token),
  resetSongs: (confirmation) => ipcRenderer.invoke('songs:reset', confirmation),
  exportSongBackup: () => ipcRenderer.invoke('songs:backup'),
  exportSongSubmission: (ids) => ipcRenderer.invoke('songs:submission', ids),
  onDisplaysChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('displays:changed', listener);
    return () => ipcRenderer.removeListener('displays:changed', listener);
  },
  onProjectionChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: ProjectionState) => callback(state);
    ipcRenderer.on('projection:changed', listener);
    return () => ipcRenderer.removeListener('projection:changed', listener);
  },
};

contextBridge.exposeInMainWorld('presenter', api);
