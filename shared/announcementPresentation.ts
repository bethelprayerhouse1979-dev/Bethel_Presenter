import { parseAnnouncementDesign } from './announcements';
import type { AnnouncementLive, AnnouncementSlide, AnnouncementUnit } from './announcements';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid announcement presentation.');
  return value as Record<string, unknown>;
}
function text(value: unknown, maximum: number): string {
  if (typeof value !== 'string' || value.length > maximum) throw new Error('Invalid announcement presentation text.');
  return value;
}
function unit(value: unknown, depth = 0): AnnouncementUnit {
  const item = record(value);
  if (depth > 1 || Object.keys(item).some((key) => !['text', 'date', 'time', 'title', 'cancelled', 'changed', 'continued',   'continues', 'meetings', 'totalMeetings', 'day', 'weekday'].includes(key))) throw new Error('Invalid announcement row.');
  const result: AnnouncementUnit = {};
    for (const key of ['text', 'date', 'day', 'weekday', 'time', 'title'] as const) if (item[key] !== undefined) result[key] = text(item[key], 100_000);
  for (const key of ['cancelled', 'changed', 'continued', 'continues'] as const) if (item[key] !== undefined) {
    if (typeof item[key] !== 'boolean') throw new Error('Invalid announcement status.');
    result[key] = item[key];
  }
  if (item.meetings !== undefined) {
    if (!Array.isArray(item.meetings) || !item.meetings.length || item.meetings.length > 500) throw new Error('Invalid date group.');
    result.meetings = item.meetings.map((entry) => unit(entry, depth + 1));
  }
  if (item.totalMeetings !== undefined) {
    if (typeof item.totalMeetings !== 'number' || !Number.isSafeInteger(item.totalMeetings) || item.totalMeetings < 1 || item.totalMeetings > 10000) throw new Error('Invalid meeting count.');
    result.totalMeetings = item.totalMeetings;
  }
  return result;
}
export function parseAnnouncementLive(value: unknown): AnnouncementLive {
  const item = record(value);
  let encoded: string;
  try { encoded = JSON.stringify(value); } catch { throw new Error('Invalid announcement presentation.'); }
  if (new TextEncoder().encode(encoded).byteLength > 8 * 1024 * 1024 || Object.keys(item).some((key) => !['sourceId', 'branchId', 'branchName', 'postId', 'revision', 'title', 'slides', 'index', 'design'].includes(key))) throw new Error('Invalid announcement presentation.');
  if (!Array.isArray(item.slides) || !item.slides.length || item.slides.length > 1000 ||
      typeof item.index !== 'number' || !Number.isSafeInteger(item.index) || item.index < 0 || item.index >= item.slides.length) throw new Error('Invalid announcement slide selection.');
  const slides: AnnouncementSlide[] = item.slides.map((entry) => {
    const slide = record(entry);
    if (Object.keys(slide).some((key) => !['kind', 'title', 'subtitle', 'eyebrow', 'role', 'units', 'imageDigest', 'caption'].includes(key))) throw new Error('Invalid announcement slide.');
    if (!['opening', 'text', 'rows', 'board', 'day', 'image'].includes(String(slide.kind)) ||
        !['opening', 'overview', 'daily', 'details', 'changes', 'poster', 'images'].includes(String(slide.role)) ||
        !Array.isArray(slide.units) || slide.units.length > 1000 || (slide.kind !== 'image' && !slide.units.length)) throw new Error('Invalid announcement slide.');
    if (slide.kind === 'image' && (typeof slide.imageDigest !== 'string' || !/^[a-f0-9]{64}$/.test(slide.imageDigest))) throw new Error('Invalid announcement image.');
    return {
      kind: slide.kind as AnnouncementSlide['kind'], role: slide.role as AnnouncementSlide['role'],
      title: text(slide.title, 50_000), subtitle: text(slide.subtitle, 4096), eyebrow: text(slide.eyebrow, 1000),
      units: slide.units.map((entry) => unit(entry)),
      ...(slide.imageDigest !== undefined ? { imageDigest: text(slide.imageDigest, 64) } : {}),
      ...(slide.caption !== undefined ? { caption: text(slide.caption, 50_000) } : {}),
    };
  });
  return { sourceId: text(item.sourceId, 200), branchId: text(item.branchId, 200), branchName: text(item.branchName, 200), postId: text(item.postId, 200),
    revision: text(item.revision, 200), title: text(item.title, 50_000), slides, index: item.index, design: parseAnnouncementDesign(item.design) };
}
export function announcementText(slide: AnnouncementSlide): string {
  const words = (entry: AnnouncementUnit): string => [entry.date, entry.time, entry.cancelled ? 'CANCELLED' : '', entry.title, entry.text, ...(entry.meetings ?? []).map(words)].filter(Boolean).join('\n');
  return [slide.title, slide.subtitle, ...slide.units.map(words), slide.caption].filter(Boolean).join('\n\n');
}
