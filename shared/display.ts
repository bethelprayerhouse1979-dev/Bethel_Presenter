import type { AnnouncementApplyResult, AnnouncementCacheMode, AnnouncementDesign, AnnouncementDownloadPlan, AnnouncementDownloadResult, AnnouncementLibrary, AnnouncementLive, AnnouncementStage } from './announcements';

export interface DisplayInfo {
  id: number;
  label: string;
  width: number;
  height: number;
  isPrimary: boolean;
}

export interface ProjectionState {
  version: number;
  status: 'stopped' | 'blank' | 'live';
  displayId: number | null;
  text: string | null;
  bible: BibleSlide | null;
  song: SongLive | null;
  announcement?: AnnouncementLive | null;
  media: MediaItem | null;
  background: MediaItem | null;
  backgroundColor: BackgroundColor;
  playbackId: number;
  logo: LogoSettings;
  mediaAudio: boolean;
  pending: ProjectionContent | null;
  notice: string | null;
}

export type ProjectionContent = { kind: 'text'; text: string } |
  { kind: 'announcement'; announcement: AnnouncementLive } |
  { kind: 'bible'; bible: BibleSlide; background: MediaItem | null; backgroundColor: BackgroundColor } |
  { kind: 'song'; song: SongLive; background: MediaItem | null; backgroundColor: BackgroundColor; logo: LogoSettings } |
  { kind: 'media'; media: MediaItem };
export type BackgroundColor = 'black' | 'cream' | 'wine';

export const serviceSlots = ['intro', 'prayer', 'offering', 'announcement', 'testimonies', 'godsWord',
  'monthlyPromise', 'communion', 'specialNotice', 'yearlyPromise', 'dedication', 'weddingBanns', 'outro'] as const;
export type ServiceSlot = typeof serviceSlots[number];
// Saved settings and version 1 website manifests predate these slots.
export const addedServiceSlots: readonly ServiceSlot[] = ['offering', 'testimonies', 'godsWord', 'dedication', 'weddingBanns'];
export const serviceLabels: Record<ServiceSlot, string> = {
  intro: 'Intro', prayer: 'Prayer', announcement: 'Announcement', communion: 'Communion',
  specialNotice: 'Special notice', monthlyPromise: 'Monthly promise', yearlyPromise: 'Yearly promise', outro: 'Outro',
  offering: 'Offering', testimonies: 'Testimonies', godsWord: "God's Word", dedication: 'Dedication',
    weddingBanns: 'Wedding Banns',
};
export interface MediaItem {
  id: string;
  name: string;
  type: 'image' | 'video';
  loop: boolean;
  bundled: boolean;
}
export interface LogoSettings {
  style: 'none' | 'static-red' | 'static-white' | 'animated-red' | 'animated-white';
  position: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
  onMedia: boolean;
}
export interface MediaLibrary {
  items: MediaItem[];
  assignments: Record<ServiceSlot, string | null>;
  backgroundId: string | null;
  logo: LogoSettings;
  audio: boolean;
}

export interface MediaSyncStage {
  token: string;
  media: { id: string; name: string; sizeBytes: number; available: boolean }[];
  shortcuts: Record<ServiceSlot, {
    state: 'not_managed' | 'unassigned' | 'assigned';
    current: string | null;
    website: string | null;
    mediaId: string | null;
  }>;
  freeSlots: number;
}
export interface MediaSyncResult {
  library: MediaLibrary;
  failures: { id: string; name: string; error: string }[];
  skippedSlots: ServiceSlot[];
}

export type ProjectionFont = 'baloo' | 'baloo-classic' | 'noto' | 'inter';
export function isProjectionFont(value: unknown): value is ProjectionFont {
  return value === 'baloo' || value === 'baloo-classic' || value === 'noto' || value === 'inter';
}
export interface SlideAppearance {
  font: ProjectionFont;
  shadow: boolean;
  showSongLabel?: boolean;
  secondaryFont?: ProjectionFont | 'same';
}

export interface BibleSlide {
  text: string;
  reference: string;
  primaryId: string;
  secondaryId: string;
  appearance: SlideAppearance;
  verseRole?: BibleRole;
  location?: BibleLocation;
  translations?: {
    primary: { text: string | null; reference: string };
    secondary: { text: string | null; reference: string };
  };
}

export interface BibleLocation { book: number; chapter: number; verse: number }
export interface RecentBibleReference extends BibleLocation {
  primaryId: string;
  secondaryId: string;
  reference: string;
}
export type RemoteRole = 'control' | 'view';
export interface RemoteDevice { id: string; name: string; role: RemoteRole }
export interface RemotePending { id: string; name: string }
export interface RemoteStatus {
  running: boolean;
  address: string | null;
  url: string | null;
  addresses: string[];
  pending: RemotePending[];
  devices: RemoteDevice[];
  mirrorEnabled: boolean;
  error: string | null;
}
export type RemoteCommand =
  | { kind: 'bible'; book: number; chapter: number; verse: number; primaryId: string; secondaryId: string }
  | { kind: 'song'; id: string; generation: number; index: number }
  | { kind: 'output'; action: 'blank' | 'show' }
  | { kind: 'step'; direction: 1 | -1 }
  | { kind: 'shortcut'; slot: ServiceSlot }
  | { kind: 'service'; id: string };
// "sent" is used where the output has nothing to measure, such as Blank or a video.
export type RemoteResult = 'confirmed' | 'unknown' | 'sent';
export interface RemoteOutputSettings {
  verse: BibleRole;
  reference: BibleRole;
  appearance: SlideAppearance;
  valid: boolean;
}
export type RemoteNavigation =
  | { kind: 'bible'; location: BibleLocation; primaryId: string; secondaryId: string }
  | { kind: 'song'; id: string; index: number };

export interface SongLive {
  id?: string;
  title: string;
  slides: { label: string; text: string }[];
  index: number;
  appearance: SlideAppearance;
}

export type BibleLanguage = 'english' | 'tamil' | 'malayalam' | 'hindi' | 'telugu';
export type BibleRole = 'primary' | 'secondary' | 'both';

export interface BibleEdition {
  id: string;
  language: BibleLanguage;
  title: string;
  copyright: string;
  books: string[];
  error: string | null;
}

export interface BibleLibrary {
  editions: BibleEdition[];
  primaryId: string | null;
  secondaryId: string | null;
  ready: boolean;
  notice: string | null;
}

export interface BibleVerse {
  number: number;
  primary: string | null;
  secondary: string | null;
}

export interface BibleFound {
  book: number;
  chapter: number;
  verse: number | null;
  endVerse: number | null;
  primaryReference: string;
  secondaryReference: string;
  primary: string | null;
  secondary: string | null;
}
export interface BibleFindResult {
  primaryId: string;
  secondaryId: string;
  references: BibleFound[];
  matches: BibleFound[];
  total: number;
  message: string | null;
}
export interface RecoveryOffer {
  savedAt: number;
  status: 'live' | 'blank';
  title: string;
  screen: 'none' | 'connected' | 'missing';
  screenLabel: string | null;
}

export interface PresenterAPI {
  getServiceOrder(): Promise<ServiceOrder>;
  updateServiceOrder(items: ServiceItem[], revision: number): Promise<ServiceOrder>;
  resetServicePosition(): Promise<ServiceOrder>;
  onServiceOrderChanged(callback: (order: ServiceOrder) => void): () => void;
  presentServiceItem(id: string, settings: RemoteOutputSettings): Promise<ProjectionState>;
  stepProjection(direction: 1 | -1, settings: RemoteOutputSettings): Promise<ProjectionState>;
  onAnnouncementRequest(callback: (id: string, postId: string) => void): () => void;
  replyAnnouncement(id: string, value: { live: AnnouncementLive } | { error: string }): void;
  findInBible(query: string): Promise<BibleFindResult>;
  getRecovery(): Promise<RecoveryOffer | null>;
  restoreRecovery(): Promise<ProjectionState>;
  dismissRecovery(): Promise<void>;
  onRecoveryChanged(callback: () => void): () => void;
  getAnnouncements(): Promise<AnnouncementLibrary>;
  onAnnouncementProgress(callback: (message: string) => void): () => void;
  stageAnnouncements(): Promise<AnnouncementStage>;
  applyAnnouncements(token: string, confirmEmpty: boolean): Promise<AnnouncementApplyResult>;
  planAnnouncementDownload(postIds: string[]): Promise<AnnouncementDownloadPlan>;
  downloadAnnouncementImages(token: string): Promise<AnnouncementDownloadResult>;
  setAnnouncementOffline(key: string, keep: boolean): Promise<AnnouncementLibrary>;
  setAnnouncementPreview(postId: string): Promise<void>;
  saveAnnouncementDesign(postId: string, design: AnnouncementDesign): Promise<AnnouncementLibrary>;
  cleanupAnnouncementAssets(): Promise<AnnouncementLibrary>;
  setAnnouncementCacheMode(mode: AnnouncementCacheMode): Promise<AnnouncementLibrary>;
  showAnnouncementProjection(value: AnnouncementLive, confirmExpired: boolean): Promise<ProjectionState>;
  showLiveAnnouncementSlide(index: number): Promise<ProjectionState>;
  reportAnnouncementFailure(digest: string): void;
  getStage(): Promise<StageState>;
  startStage(options: StageStart): Promise<StageState>;
  stopStage(): Promise<StageState>;
  setStageNext(next: StageNext): Promise<StageState>;
  setStageLayout(layout: { layout: StageLayout; corner: StageCorner; placement: StagePlacement }): Promise<StageState>;
  setStageMessage(message: string): Promise<StageState>;
  changeStageTimer(action: StageTimerAction): Promise<StageState>;
  onStageChanged(callback: (state: StageState) => void): () => void;
  getStageView(): Promise<StageSnapshot>;
  onStageViewChanged(callback: (snapshot: StageSnapshot) => void): () => void;
  getDisplays(): Promise<DisplayInfo[]>;
  getProjection(): Promise<ProjectionState>;
  startProjection(displayId: number | null): Promise<ProjectionState>;
  attachProjection(displayId: number, expectedVersion: number): Promise<ProjectionState>;
  showProjection(text: string): Promise<ProjectionState>;
  showBibleProjection(slide: BibleSlide): Promise<ProjectionState>;
  showSongProjection(song: SongLive): Promise<ProjectionState>;
  showLiveSongSlide(index: number): Promise<ProjectionState>;
  blankProjection(): Promise<ProjectionState>;
  showOutput(): Promise<ProjectionState>;
  stopProjection(): Promise<ProjectionState>;
  showMedia(id: string): Promise<ProjectionState>;
  getMediaLibrary(): Promise<MediaLibrary>;
  importMedia(): Promise<MediaLibrary | null>;
  removeMedia(id: string): Promise<MediaLibrary>;
  assignMedia(slot: ServiceSlot, id: string | null, expectedId: string | null): Promise<MediaLibrary>;
  setMediaBackground(id: string | null): Promise<MediaLibrary>;
  setMediaOptions(logo: LogoSettings, audio: boolean): Promise<MediaLibrary>;
  branchKeyConfigured(): Promise<boolean>;
  saveBranchKey(key: string): Promise<boolean>;
  removeBranchKey(): Promise<boolean>;
  remoteCodeConfigured(): Promise<boolean>;
  saveRemoteCode(code: string): Promise<boolean>;
  getRemoteStatus(): Promise<RemoteStatus>;
  startRemote(address: string): Promise<RemoteStatus>;
  stopRemote(): Promise<RemoteStatus>;
  setMirrorEnabled(enabled: boolean): Promise<RemoteStatus>;
  approveRemoteRequest(id: string, role: RemoteRole): Promise<RemoteStatus>;
  denyRemoteRequest(id: string): Promise<RemoteStatus>;
  revokeRemoteDevice(id: string): Promise<RemoteStatus>;
  onRemoteChanged(callback: () => void): () => void;
  onRemoteSettingsRequest(callback: (id: string) => void): () => void;
  replyRemoteSettings(id: string, settings: RemoteOutputSettings): void;
  onRemoteNavigation(callback: (navigation: RemoteNavigation) => void): () => void;
  getChatStatus(): Promise<ChatStatus>;
  saveChatCode(code: string): Promise<ChatStatus>;
  startChat(address: string): Promise<ChatStatus>;
  stopChat(): Promise<ChatStatus>;
  approveChatRequest(id: string): Promise<ChatStatus>;
  denyChatRequest(id: string): Promise<ChatStatus>;
  revokeChatDevice(id: string): Promise<ChatStatus>;
  removeInactiveChatDevice(id: string): Promise<ChatStatus>;
  createChatGroup(name: string, memberId: string): Promise<ChatStatus>;
  deleteChatGroup(id: string): Promise<ChatStatus>;
  changeChatMember(groupId: string, memberId: string, add: boolean): Promise<ChatStatus>;
  sendChat(groupId: string, text: string): Promise<ChatStatus>;
  onChatChanged(callback: () => void): () => void;
  getObsSettings(): Promise<ObsSettings>;
  getObsRenderStatus(slot: ObsSlot): Promise<ObsRenderStatus>;
  saveObsSettings(slot: ObsSlot, config: ObsConfig, revision: number): Promise<ObsSettings>;
  importObsArtwork(): Promise<{ id: string; name: string; dataUrl: string } | null>;
  getObsArtwork(id: string): Promise<string>;
  getObsControl(): Promise<ObsControlState>;
  findObs(port: number): Promise<ObsDiscovery>;
  connectObs(request: ObsConnectRequest): Promise<ObsControlState>;
  disconnectObs(): Promise<ObsControlState>;
  forgetObs(): Promise<ObsControlState>;
  obsAction(action: ObsAction): Promise<void>;
  restartObsPreview(scene: string): Promise<ObsPreviewRestartResult>;
  getObsPictures(): Promise<{ program: string | null; preview: string | null }>;
  getObsHealth(): Promise<ObsHealth>;
  onObsControlChanged(callback: (state: ObsControlState) => void): () => void;
  getWebsiteSyncStatus(): Promise<{ endpoint: string | null; branchKeyConfigured: boolean }>;
  configureWebsiteSync(endpoint: string, key: string): Promise<{ endpoint: string; branchKeyConfigured: boolean }>;
  stageWebsiteSongSync(): Promise<SongStage>;
  stageWebsiteMediaSync(): Promise<MediaSyncStage>;
  applyWebsiteMediaSync(token: string, mediaIds: string[], websiteSlots: ServiceSlot[]): Promise<MediaSyncResult>;
  reportMediaFailure(id: string): void;
  reportProjectionLayout(version: number, tooSmall: boolean, overflow: boolean): void;
  reportProjectionFailure(): void;
  getBibleLibrary(): Promise<BibleLibrary>;
  importBible(language: BibleLanguage): Promise<BibleLibrary | null>;
  removeBible(id: string): Promise<BibleLibrary>;
  setBibleRoles(primaryId: string, secondaryId: string, confirmed: boolean): Promise<BibleLibrary>;
  getBibleChapters(book: number): Promise<number[]>;
  getBibleVerses(book: number, chapter: number): Promise<BibleVerse[]>;
  getRecentBibleReferences(): Promise<RecentBibleReference[]>;
  onRecentBibleReferencesChanged(callback: (references: RecentBibleReference[]) => void): () => void;
  getSongs(): Promise<SongLibrary>;
  updateSongs(library: SongLibrary, generation: number): Promise<SongLibrary>;
  saveScheduleFile(): Promise<string | null>;
  openScheduleFile(): Promise<SchedulePreview | null>;
  applyScheduleFile(token: string): Promise<SongLibrary>;
  stageSongs(intent: 'merge' | 'replace' | 'restore'): Promise<SongStage | null>;
  listSongBackups(): Promise<SongHistoryItem[]>;
  stageSongBackup(id: string): Promise<SongStage>;
  applyStagedSongs(token: string): Promise<SongOperationResult>;
  resetSongs(confirmation: string): Promise<SongOperationResult>;
  exportSongBackup(): Promise<string | null>;
  exportSongSubmission(ids: string[]): Promise<string | null>;
  onDisplaysChanged(callback: () => void): () => void;
  onProjectionChanged(callback: (state: ProjectionState) => void): () => void;
}
import type { SongHistoryItem, SongLibrary, SongOperationResult, SongStage } from './songs';
import type { SchedulePreview } from './scheduleFile';
import type { ServiceItem, ServiceOrder } from './serviceOrder';
import type { ObsConfig, ObsRenderStatus, ObsSettings, ObsSlot } from './obs';
import type { ObsAction, ObsConnectRequest, ObsControlState, ObsDiscovery, ObsHealth, ObsPreviewRestartResult } from './obsControl';
import type { ChatStatus } from './chat';
import type { StageCorner, StageLayout, StageNext, StagePlacement, StageSnapshot, StageStart, StageState, StageTimerAction } from './stage';

