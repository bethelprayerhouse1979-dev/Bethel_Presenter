import { contextBridge, ipcRenderer } from 'electron';
import type { ServiceOrder } from '../shared/serviceOrder';
import type { PresenterAPI, ProjectionState, RecentBibleReference, RemoteNavigation } from '../shared/display';
import type { ObsControlState } from '../shared/obsControl';
import type { StageSnapshot, StageState } from '../shared/stage';

const api: PresenterAPI = {
  getServiceOrder: () => ipcRenderer.invoke('service:get'),
  updateServiceOrder: (items, revision) => ipcRenderer.invoke('service:update', items, revision),
  resetServicePosition: () => ipcRenderer.invoke('service:reset'),
  onServiceOrderChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, order: ServiceOrder) => callback(order);
    ipcRenderer.on('service:changed', listener);
    return () => ipcRenderer.removeListener('service:changed', listener);
  },
  presentServiceItem: (id, settings) => ipcRenderer.invoke('service:present', id, settings),
  stepProjection: (direction, settings) => ipcRenderer.invoke('projection:step', direction, settings),
  onAnnouncementRequest: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, id: string, postId: string) => callback(id, postId);
    ipcRenderer.on('service:announcement-request', listener);
    return () => ipcRenderer.removeListener('service:announcement-request', listener);
  },
  replyAnnouncement: (id, value) => ipcRenderer.send('service:announcement-reply', id, value),
  findInBible: (query) => ipcRenderer.invoke('bible:find', query),
  getRecovery: () => ipcRenderer.invoke('recovery:get'),
  restoreRecovery: () => ipcRenderer.invoke('recovery:restore'),
  dismissRecovery: () => ipcRenderer.invoke('recovery:dismiss'),
  onRecoveryChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('recovery:changed', listener);
    return () => ipcRenderer.removeListener('recovery:changed', listener);
  },
  getAnnouncements: () => ipcRenderer.invoke('announcements:get'),
  onAnnouncementProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, message: string) => callback(message);
    ipcRenderer.on('announcements:progress', listener);
    return () => ipcRenderer.removeListener('announcements:progress', listener);
  },
  stageAnnouncements: () => ipcRenderer.invoke('announcements:stage'),
  applyAnnouncements: (token, confirmed) => ipcRenderer.invoke('announcements:apply', token, confirmed),
  planAnnouncementDownload: (postIds) => ipcRenderer.invoke('announcements:plan', postIds),
  downloadAnnouncementImages: (token) => ipcRenderer.invoke('announcements:download', token),
  setAnnouncementOffline: (key, keep) => ipcRenderer.invoke('announcements:offline', key, keep),
  setAnnouncementPreview: (postId) => ipcRenderer.invoke('announcements:preview', postId),
  saveAnnouncementDesign: (id, design) => ipcRenderer.invoke('announcements:design', id, design),
  cleanupAnnouncementAssets: () => ipcRenderer.invoke('announcements:cleanup'),
  setAnnouncementCacheMode: (mode) => ipcRenderer.invoke('announcements:cache-mode', mode),
  showAnnouncementProjection: (value, confirmed) => ipcRenderer.invoke('projection:announcement', value, confirmed),
  showLiveAnnouncementSlide: (index) => ipcRenderer.invoke('projection:announcement-slide', index),
  reportAnnouncementFailure: (digest) => ipcRenderer.send('projection:announcement-error', digest),
  getStage: () => ipcRenderer.invoke('stage:get'),
  startStage: (options) => ipcRenderer.invoke('stage:start', options),
  stopStage: () => ipcRenderer.invoke('stage:stop'),
  setStageNext: (next) => ipcRenderer.invoke('stage:next', next),
  setStageLayout: (layout) => ipcRenderer.invoke('stage:layout', layout),
  setStageMessage: (message) => ipcRenderer.invoke('stage:message', message),
  changeStageTimer: (action) => ipcRenderer.invoke('stage:timer', action),
  onStageChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: StageState) => callback(state);
    ipcRenderer.on('stage:changed', listener);
    return () => ipcRenderer.removeListener('stage:changed', listener);
  },
  getStageView: () => ipcRenderer.invoke('stage:view'),
  onStageViewChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: StageSnapshot) => callback(snapshot);
    ipcRenderer.on('stage:view-changed', listener);
    return () => ipcRenderer.removeListener('stage:view-changed', listener);
  },
  getDisplays: () => ipcRenderer.invoke('displays:list'),
  getProjection: () => ipcRenderer.invoke('projection:get'),
  startProjection: (displayId) => ipcRenderer.invoke('projection:start', displayId),
  attachProjection: (displayId, expectedVersion) => ipcRenderer.invoke('projection:attach', displayId, expectedVersion),
  showProjection: (text) => ipcRenderer.invoke('projection:show', text),
  showBibleProjection: (slide) => ipcRenderer.invoke('projection:show-bible', slide),
  showSongProjection: (song) => ipcRenderer.invoke('projection:show-song', song),
  showLiveSongSlide: (index) => ipcRenderer.invoke('projection:show-live-song-slide', index),
  blankProjection: () => ipcRenderer.invoke('projection:blank'),
  showOutput: () => ipcRenderer.invoke('projection:unblank'),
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
  setMirrorEnabled: (enabled) => ipcRenderer.invoke('remote:mirror', enabled),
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
  getChatStatus: () => ipcRenderer.invoke('chat:status'),
  saveChatCode: (code) => ipcRenderer.invoke('chat:code', code),
  startChat: (address) => ipcRenderer.invoke('chat:start', address),
  stopChat: () => ipcRenderer.invoke('chat:stop'),
  approveChatRequest: (id) => ipcRenderer.invoke('chat:approve', id),
  denyChatRequest: (id) => ipcRenderer.invoke('chat:deny', id),
  revokeChatDevice: (id) => ipcRenderer.invoke('chat:revoke', id),
  removeInactiveChatDevice: (id) => ipcRenderer.invoke('chat:remove-inactive', id),
  createChatGroup: (name, memberId) => ipcRenderer.invoke('chat:create-group', name, memberId),
  deleteChatGroup: (id) => ipcRenderer.invoke('chat:delete-group', id),
  changeChatMember: (groupId, memberId, add) => ipcRenderer.invoke('chat:member', groupId, memberId, add),
  sendChat: (groupId, text) => ipcRenderer.invoke('chat:send', groupId, text),
  onChatChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('chat:changed', listener);
    return () => ipcRenderer.removeListener('chat:changed', listener);
  },
  getObsSettings: () => ipcRenderer.invoke('obs:settings'),
  getObsRenderStatus: (slot) => ipcRenderer.invoke('obs:render-status', slot),
  saveObsSettings: (slot, config, revision) => ipcRenderer.invoke('obs:save', slot, config, revision),
  importObsArtwork: () => ipcRenderer.invoke('obs:import-artwork'),
  getObsArtwork: (id) => ipcRenderer.invoke('obs:artwork', id),
  getObsControl: () => ipcRenderer.invoke('obs-control:get'),
  findObs: (port) => ipcRenderer.invoke('obs-control:find', port),
  connectObs: (request) => ipcRenderer.invoke('obs-control:connect', request),
  disconnectObs: () => ipcRenderer.invoke('obs-control:disconnect'),
  forgetObs: () => ipcRenderer.invoke('obs-control:forget'),
  obsAction: (action) => ipcRenderer.invoke('obs-control:action', action),
  restartObsPreview: (scene) => ipcRenderer.invoke('obs-control:restart-preview', scene),
  getObsPictures: () => ipcRenderer.invoke('obs-control:pictures'),
  getObsHealth: () => ipcRenderer.invoke('obs-control:health'),
  onObsControlChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: ObsControlState) => callback(state);
    ipcRenderer.on('obs-control:changed', listener);
    return () => ipcRenderer.removeListener('obs-control:changed', listener);
  },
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
