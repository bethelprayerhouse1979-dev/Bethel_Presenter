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
  { kind: 'bible'; bible: BibleSlide; background: MediaItem | null; backgroundColor: BackgroundColor } |
  { kind: 'song'; song: SongLive; background: MediaItem | null; backgroundColor: BackgroundColor; logo: LogoSettings } |
  { kind: 'media'; media: MediaItem };
export type BackgroundColor = 'black' | 'cream' | 'wine';

export const serviceSlots = ['intro', 'prayer', 'announcement', 'communion', 'monthlyPromise', 'yearlyPromise', 'specialNotice', 'outro'] as const;
export type ServiceSlot = typeof serviceSlots[number];
export const serviceLabels: Record<ServiceSlot, string> = {
  intro: 'Intro', prayer: 'Prayer', announcement: 'Announcement', communion: 'Communion',
  specialNotice: 'Special notice', monthlyPromise: 'Monthly promise', yearlyPromise: 'Yearly promise', outro: 'Outro',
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

export type ProjectionFont = 'baloo' | 'noto' | 'inter';
export interface SlideAppearance {
  font: ProjectionFont;
  shadow: boolean;
}

export interface BibleSlide {
  text: string;
  reference: string;
  primaryId: string;
  secondaryId: string;
  appearance: SlideAppearance;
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
  error: string | null;
}
export type RemoteCommand =
  | { kind: 'bible'; book: number; chapter: number; verse: number; primaryId: string; secondaryId: string }
  | { kind: 'song'; id: string; generation: number; index: number };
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

export interface PresenterAPI {
  getDisplays(): Promise<DisplayInfo[]>;
  getProjection(): Promise<ProjectionState>;
  startProjection(displayId: number | null): Promise<ProjectionState>;
  attachProjection(displayId: number, expectedVersion: number): Promise<ProjectionState>;
  showProjection(text: string): Promise<ProjectionState>;
  showBibleProjection(slide: BibleSlide): Promise<ProjectionState>;
  showSongProjection(song: SongLive): Promise<ProjectionState>;
  showLiveSongSlide(index: number): Promise<ProjectionState>;
  blankProjection(): Promise<ProjectionState>;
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
  approveRemoteRequest(id: string, role: RemoteRole): Promise<RemoteStatus>;
  denyRemoteRequest(id: string): Promise<RemoteStatus>;
  revokeRemoteDevice(id: string): Promise<RemoteStatus>;
  onRemoteChanged(callback: () => void): () => void;
  onRemoteSettingsRequest(callback: (id: string) => void): () => void;
  replyRemoteSettings(id: string, settings: RemoteOutputSettings): void;
  onRemoteNavigation(callback: (navigation: RemoteNavigation) => void): () => void;
  getObsSettings(): Promise<ObsSettings>;
  saveObsSettings(slot: ObsSlot, config: ObsConfig, revision: number): Promise<ObsSettings>;
  importObsArtwork(): Promise<{ id: string; name: string; dataUrl: string } | null>;
  getObsArtwork(id: string): Promise<string>;
  getRemoteChat(): Promise<RemoteChatState>;
  sendRemoteChat(text: string): Promise<void>;
  clearRemoteChat(): Promise<void>;
  onRemoteChatChanged(callback: (state: RemoteChatState) => void): () => void;
  getStage(): Promise<StageState>;
  startStage(options: StageStart): Promise<StageState>;
  stopStage(): Promise<StageState>;
  setStageNext(next: StageNext): Promise<StageState>;
  setStageMessage(text: string): Promise<StageState>;
  changeStageTimer(action: StageTimerAction): Promise<StageState>;
  onStageChanged(callback: (state: StageState) => void): () => void;
  getStageView(): Promise<StageSnapshot>;
  onStageViewChanged(callback: (snapshot: StageSnapshot) => void): () => void;
  getAnnouncements(): Promise<AnnouncementLibrary>;
  syncAnnouncements(): Promise<AnnouncementSyncResult>;
  getObsControl(): Promise<ObsControlState>;
  findObs(port: number): Promise<ObsFound[]>;
  connectObs(request: ObsConnectRequest): Promise<ObsControlState>;
  disconnectObs(): Promise<ObsControlState>;
  forgetObs(): Promise<ObsControlState>;
  obsAction(action: ObsAction): Promise<void>;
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
import type { ObsConfig, ObsSettings, ObsSlot } from './obs';
import type { ObsAction, ObsConnectRequest, ObsControlState, ObsFound, ObsHealth } from './obsControl';
import type { AnnouncementLibrary, AnnouncementSyncResult } from './announcements';
import type { RemoteChatState } from './remoteChat';
import type { StageNext, StageSnapshot, StageStart, StageState, StageTimerAction } from './stage';

