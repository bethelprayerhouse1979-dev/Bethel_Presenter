import { isProjectionFont } from './display';
import type { BibleLocation, BibleSlide, SongLive } from './display';

// Checks for slides that reach the output, whether sent by the controls or read back after a restart.
export function parseBibleSlide(value: unknown): BibleSlide {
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
  return {
    text: value.text.trim(), reference: value.reference.trim(), primaryId: value.primaryId, secondaryId: value.secondaryId,
    appearance: { font: value.appearance.font, shadow: value.appearance.shadow,
      secondaryFont: 'secondaryFont' in value.appearance && (value.appearance.secondaryFont === 'same' ||
        isProjectionFont(value.appearance.secondaryFont)) ? value.appearance.secondaryFont : 'same' },
    ...(location ? { location } : {}),
    ...(translations ? { translations } : {}),
    ...(verseRole ? { verseRole } : {}),
  };
}

export function parseSongLive(value: unknown): SongLive {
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
  return { ...('id' in value && typeof value.id === 'string' ? { id: value.id } : {}),
    title: value.title, slides, index: value.index, appearance: { font: value.appearance.font, shadow: value.appearance.shadow,
      showSongLabel: 'showSongLabel' in value.appearance && value.appearance.showSongLabel === true } };
}
