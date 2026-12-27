export interface Announcement {
  id: string;
  titleEn: string | null;
  titleTa: string | null;
  bodyEn: string | null;
  bodyTa: string | null;
  showFrom: string | null;
  showUntil: string | null;
  eventStartsOn: string | null;
  eventEndsOn: string | null;
  eventStartTime: string | null;
  eventEndTime: string | null;
  venueEn: string | null;
  venueTa: string | null;
  allBranches: boolean;
}
export interface AnnouncementSnapshot { branchId: string; branchName: string; announcements: Announcement[] }
export interface AnnouncementLibrary { syncedAt: string | null; branchName: string | null; announcements: Announcement[] }
export interface AnnouncementSyncResult { library: AnnouncementLibrary; added: number; changed: number; removed: number }
export type AnnouncementLanguage = 'both' | 'en' | 'ta';
export type AnnouncementTiming = 'current' | 'upcoming' | 'past';

export const maximumAnnouncements = 500;
const maximumBody = 20_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const itemKeys = ['id', 'titleEn', 'titleTa', 'bodyEn', 'bodyTa', 'showFrom', 'showUntil', 'eventStartsOn', 'eventEndsOn',
  'eventStartTime', 'eventEndTime', 'venueEn', 'venueTa', 'allBranches'];

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasKeys = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const invalid = (): never => { throw new Error('The announcements are invalid or use an unsupported format.'); };

function text(value: unknown, maximum: number, lines: boolean): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !value.trim() || value.length > maximum ||
      (lines ? /[\u0000-\u0009\u000b-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value)) return invalid();
  return value;
}
function date(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return invalid();
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : invalid();
}
function time(value: unknown): string | null {
  if (value === null) return null;
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : invalid();
}

export function parseAnnouncements(value: unknown): Announcement[] {
  if (!Array.isArray(value) || value.length > maximumAnnouncements) return invalid();
  const seen = new Set<string>();
  return value.map((item: unknown): Announcement => {
    if (!isRecord(item) || !hasKeys(item, itemKeys) || typeof item.id !== 'string' || !uuid.test(item.id) || seen.has(item.id) ||
        typeof item.allBranches !== 'boolean') return invalid();
    seen.add(item.id);
    const result: Announcement = { id: item.id, titleEn: text(item.titleEn, 300, false), titleTa: text(item.titleTa, 300, false),
      bodyEn: text(item.bodyEn, maximumBody, true), bodyTa: text(item.bodyTa, maximumBody, true),
      showFrom: date(item.showFrom), showUntil: date(item.showUntil), eventStartsOn: date(item.eventStartsOn), eventEndsOn: date(item.eventEndsOn),
      eventStartTime: time(item.eventStartTime), eventEndTime: time(item.eventEndTime),
      venueEn: text(item.venueEn, 300, false), venueTa: text(item.venueTa, 300, false), allBranches: item.allBranches };
    if (!result.titleEn && !result.titleTa) return invalid();
    return result;
  });
}

export function parseAnnouncementSnapshot(value: unknown): AnnouncementSnapshot {
  if (!isRecord(value) || !hasKeys(value, ['format', 'version', 'branchId', 'branchName', 'announcements']) ||
      value.format !== 'bethel-presenter-announcements' || value.version !== 1 ||
      typeof value.branchId !== 'string' || !uuid.test(value.branchId)) return invalid();
  return { branchId: value.branchId, branchName: text(value.branchName, 200, false) ?? invalid(), announcements: parseAnnouncements(value.announcements) };
}

export function announcementTiming(item: Announcement, today: string): AnnouncementTiming {
  const eventEnd = item.eventEndsOn ?? item.eventStartsOn;
  if ((item.showUntil && item.showUntil < today) || (eventEnd && eventEnd < today)) return 'past';
  return item.showFrom && item.showFrom > today ? 'upcoming' : 'current';
}

function clock(value: string): string {
  const hour = Number(value.slice(0, 2));
  return `${hour % 12 || 12}:${value.slice(3)} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function announcementWhen(item: Announcement, language: AnnouncementLanguage): string | null {
  const day = (value: string) => new Intl.DateTimeFormat(language === 'ta' ? 'ta-IN' : 'en-GB',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
  const dates = item.eventStartsOn ? [item.eventStartsOn, item.eventEndsOn].filter((value, index, all) => value && all.indexOf(value) === index) : [];
  const times = item.eventStartTime ? [item.eventStartTime, item.eventEndTime].filter((value) => value !== null) : [];
  return [dates.map((value) => day(value!)).join(' – '), times.map(clock).join(' – ')].filter(Boolean).join('\n') || null;
}

// Keeps each slide readable from the back of the hall: up to six short lines, split at natural breaks.
function pages(body: string): string[] {
  const limit = 220;
  const pieces: string[] = [];
  for (const line of body.split('\n').map((item) => item.trim()).filter(Boolean)) {
    let rest = line;
    while (rest.length > limit) {
      const part = rest.slice(0, limit);
      const sentence = Math.max(part.lastIndexOf('. '), part.lastIndexOf('! '), part.lastIndexOf('? '));
      const space = part.lastIndexOf(' ');
      const cut = sentence > limit / 3 ? sentence + 1 : space > 0 ? space : limit;
      pieces.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) pieces.push(rest);
  }
  const result: string[] = [];
  let lines = 0;
  for (const piece of pieces) {
    const last = result.length - 1;
    if (last >= 0 && lines < 6 && result[last].length + piece.length < limit) { result[last] += `\n${piece}`; lines += 1; }
    else { result.push(piece); lines = 1; }
  }
  return result;
}

export function announcementTitle(item: Announcement): string { return item.titleEn ?? item.titleTa ?? ''; }

// English above, Tamil beneath, as on the website. A missing language falls back to the one that exists.
export function announcementSlides(item: Announcement, language: AnnouncementLanguage): { label: string; text: string }[] {
  const choose = (english: string | null, tamil: string | null): (string | null)[] =>
    language === 'both' ? [english, tamil] : language === 'en' ? [english ?? tamil] : [tamil ?? english];
  const heading = [...choose(item.titleEn, item.titleTa), announcementWhen(item, language), ...choose(item.venueEn, item.venueTa)];
  const slides = [{ label: 'Title', text: heading.filter(Boolean).join('\n') }];
  const details = choose(item.bodyEn, item.bodyTa).flatMap((body) => body ? pages(body) : []);
  details.forEach((page, index) => slides.push({ label: details.length > 1 ? `Details ${index + 1}` : 'Details', text: page }));
  return slides;
}
