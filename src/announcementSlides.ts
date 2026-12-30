import type { AnnouncementDesign, AnnouncementDoc, AnnouncementOccurrence, AnnouncementPost, AnnouncementRef, AnnouncementSlide, AnnouncementSnapshot, AnnouncementUnit, LocalizedText } from '../shared/announcements';

export const announcementRoles = { opening: 'Opening', overview: 'Overview', daily: 'By date', details: 'Details', changes: 'Changes', poster: 'Poster', images: 'Images' };
function roleLabel(role: AnnouncementSlide['role'], language: AnnouncementDesign['language']): string {
  return language === 'ta' ? { opening: 'தொடக்கம்', overview: 'கண்ணோட்டம்', daily: 'தேதி வாரியாக', details: 'முழு விவரங்கள்', changes: 'மாற்றங்கள்', poster: 'சுவரொட்டி', images: 'படங்கள்' }[role] : announcementRoles[role];
}
export function localized(value: LocalizedText, language: 'en' | 'ta'): string { return value[language] ?? ''; }
export function announcementTitle(post: AnnouncementPost, language: 'en' | 'ta'): string {
  const title = localized(post.title, language);
  if (title.trim()) return title;
  if (post.kind === 'weekly') return language === 'ta' ? 'இந்த வார ஆராதனை ஒழுங்குகள்' : 'This week';
  return language === 'ta' ? 'அறிவிப்பு' : 'Announcement';
}
export function announcementDate(date: string, language: 'en' | 'ta'): string {
  return new Intl.DateTimeFormat(language === 'ta' ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(`${date}T06:00:00+05:30`));
}
function clock(value: string | null, language: 'en' | 'ta'): string {
  if (!value) return '';
  if (language === 'ta') {
    const [hour, minute] = value.split(':').map(Number);
    const period = hour < 4 ? 'இரவு' : hour < 12 ? 'காலை' : hour < 16 ? 'மதியம்' : hour < 20 ? 'மாலை' : 'இரவு';
    return `${period} ${hour % 12 || 12}:${String(minute).padStart(2, '0')}`;
  }
  return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(new Date(`2027-01-01T${value}:00+05:30`));
}
function node(tag: string, className: string, text?: string): HTMLElement {
  const element = document.createElement(tag); element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
export function announcementImage(digest: string): string { return `presenter-announcement://asset/${digest}`; }
export async function prepareAnnouncementFonts(): Promise<void> {
  const faces = await Promise.all(['"Announcement Inter"', '"Announcement Tamil"']
    .flatMap((family) => [400, 700].map((weight) => document.fonts.load(`${weight} 68px ${family}`))));
  if (faces.some((loaded) => !loaded.length)) throw new Error('The local announcement font is unavailable.');
  await document.fonts.ready;
}
export function createAnnouncementSheet(slide: AnnouncementSlide, design: AnnouncementDesign, page: number, total: number, imageUrl = announcementImage): HTMLElement {
  const sheet = node('article', `announcement-sheet${slide.kind === 'image' ? ' ann-image' : ''}`);
  sheet.dataset.kind = slide.kind; sheet.dataset.theme = design.theme; sheet.dataset.language = design.language;
  sheet.lang = design.language; sheet.style.height = `${design.ratio === 'standard' ? 960 : 720}px`;
  if (slide.kind === 'image') {
    const image = document.createElement('img');     image.src = imageUrl(slide.imageDigest!); image.alt = slide.title;
    sheet.append(image);
    if (design.captions) { sheet.classList.add('with-caption'); sheet.append(node('p', 'ann-caption', slide.caption ?? slide.title)); }
    return sheet;
  }
  const heading = node('header', 'ann-heading');
  heading.append(node('h2', 'ann-title', slide.title));
  if (slide.subtitle) heading.append(node('p', 'ann-subtitle', slide.subtitle));
  const body = node('div', `ann-body ann-body-${slide.kind}`);
  const badge = (item: AnnouncementUnit) => {
    const tile = node('header', 'ann-badge');
    if (item.day) tile.append(node('b', '', item.day), node('span', '', item.weekday));
    else tile.append(node('span', '', item.date));
    return tile;
  };
  const sameMeeting = () => node('p', 'ann-continuation', design.language === 'ta' ? 'அதே கூட்டம் · தொடர்ச்சி' : 'Same meeting · continued');
  const notHeld = () => node('p', 'ann-status', design.language === 'ta' ? 'நடைபெறாது (இல்லை)' : 'CANCELLED');
  for (const item of slide.units) {
    if (slide.kind === 'board') {
      const card = node('section', 'ann-date-card');
      const meetings = node('div', 'ann-date-meetings');
      for (const meeting of item.meetings ?? []) {
        const line = node('div', `ann-date-meeting${meeting.time ? '' : ' no-time'}${meeting.cancelled ? ' cancelled' : ''}`);
        if (meeting.time) line.append(node('p', 'ann-time', meeting.time));
        const content = node('div', 'ann-what');
        if (meeting.continued) content.append(sameMeeting());
        content.append(node('p', 'ann-meeting-title', meeting.title));
        line.append(content);
        if (meeting.cancelled) content.append(notHeld());
        meetings.append(line);
      }
      card.append(badge(item), meetings);
      body.append(card);
    } else if (slide.kind === 'rows' || slide.kind === 'day') {
      const line = node('div', `ann-event${item.cancelled ? ' cancelled' : ''}`);
      const content = node('div', 'ann-what');
      if (item.continued) content.append(sameMeeting());
      if (item.time) content.append(node('p', 'ann-time', item.time));
      content.append(node('p', 'ann-meeting-title', item.title));
      if (item.text) content.append(node('p', 'ann-detail', item.text));
      if (item.cancelled) content.append(notHeld());
      line.append(badge(item), content); body.append(line);
    } else body.append(node('p', `ann-paragraph${item.continued ? ' continued' : ''}`, item.text));
  }
  const footer = node('footer', 'ann-footer');
  const pages = node('span', 'ann-pages');
  if (total > 1 && total <= 12) {
    pages.className = 'ann-pages ann-dots';
    for (let index = 1; index <= total; index++) pages.append(node('i', index === page ? 'on' : ''));
  } else if (total > 1) pages.textContent = `${page} / ${total}`;
  footer.append(node('span', 'ann-brand', 'BETHEL PRAYER HOUSE'), pages);
  sheet.append(heading, body, footer); return sheet;
}
export function fitAnnouncementSheet(sheet: HTMLElement, design: AnnouncementDesign): boolean {
  if (sheet.classList.contains('ann-image')) {
    const caption = sheet.querySelector<HTMLElement>('.ann-caption');
    return !caption || (caption.scrollHeight <= caption.clientHeight + 1 && caption.scrollWidth <= caption.clientWidth + 1);
  }
  const body = sheet.querySelector<HTMLElement>('.ann-body')!, heading = sheet.querySelector<HTMLElement>('.ann-heading')!;
  const minimum = design.style === 'large' || ['opening', 'day'].includes(sheet.dataset.kind ?? '') ? 44 :
    sheet.dataset.kind === 'board' ? 40 : 36;
  for (let size = 68; size >= minimum; size -= 4) {
    sheet.style.setProperty('--ann-font', `${size}px`);
    if (body.clientHeight > 0 && body.scrollHeight <= body.clientHeight + 1 && body.scrollWidth <= body.clientWidth + 1 &&
        heading.scrollWidth <= heading.clientWidth + 1) { sheet.dataset.fontSize = String(size); return true; }
  }
  return false;
}
function divide(item: AnnouncementUnit): AnnouncementUnit[] | null {
  if (item.meetings) {
    if (item.meetings.length > 1) {
      const at = Math.ceil(item.meetings.length / 2);
      return [{ ...item, meetings: item.meetings.slice(0, at), continues: true }, { ...item, meetings: item.meetings.slice(at), continued: true }];
    }
    return divide(item.meetings[0])?.map((part, index) => ({ ...item, meetings: [part], continued: item.continued || index > 0, continues: item.continues || index === 0 })) ?? null;
  }
  const key = item.text && /\s/.test(item.text.trim()) ? 'text' : item.title && /\s/.test(item.title.trim()) ? 'title' : null;
  if (!key) return null;
  const value = item[key]!, words = [...value.matchAll(/\S+/g)], at = words[Math.ceil(words.length / 2)].index!;
  return [{ ...item, [key]: value.slice(0, at), ...(key === 'title' ? { text: '' } : {}) }, { ...item, [key]: value.slice(at), continued: true }];
}
export function paginateAnnouncement(base: Omit<AnnouncementSlide, 'units'>, units: AnnouncementUnit[], fits: (slide: AnnouncementSlide) => boolean): AnnouncementSlide[] {
  const pages: AnnouncementSlide[] = []; let pending: AnnouncementUnit[] = [];
  const queue = units.map((item) => ({ ...item }));
  let attempts = 0;
  while (queue.length) {
    if (++attempts > 100_000 || pages.length >= 1000) throw new Error('This announcement exceeds the supported slide limit. Nothing was sent.');
    const item = queue.shift()!, candidate = { ...base, units: [...pending, item] };
    if (fits(candidate)) { pending.push(item); continue; }
    if (pending.length) { pages.push({ ...base, units: pending }); pending = []; queue.unshift(item); continue; }
    const parts = divide(item);
    if (!parts) throw new Error(`Content cannot fit at the minimum readable size (${base.title}). Shorten the website heading or choose another layout. Live is unchanged.`);
    queue.unshift(...parts);
  }
  if (pending.length) pages.push({ ...base, units: pending });
  return pages;
}
export function buildAnnouncementSlides(post: AnnouncementPost, snapshot: AnnouncementSnapshot, design: AnnouncementDesign, available: string[], fits: (slide: AnnouncementSlide) => boolean): AnnouncementSlide[] {
  const language = design.language, title = announcementTitle(post, language);
  const tr = (en: string, ta: string) => language === 'ta' ? ta : en;
  const slides: AnnouncementSlide[] = [];
  const add = (kind: AnnouncementSlide['kind'], heading: string, units: AnnouncementUnit[], role: AnnouncementSlide['role'] = 'details', subtitle = '') =>
    slides.push(...paginateAnnouncement({ kind, title: heading, subtitle, eyebrow: roleLabel(role, language), role }, units, fits));
  const asset = (reference: AnnouncementRef) => {
    const found = snapshot.assets.find((entry) => entry.id === reference.assetId && entry.binaryVersion === reference.binaryVersion);
    if (!found || !available.includes(found.sha256)) throw new Error('A required image is unavailable on this computer. Download this post\'s images, or explicitly choose Details only for a meeting.');
    return found;
  };
  const image = (reference: AnnouncementRef, heading: string, caption: string, role: AnnouncementSlide['role']) => {
    const picture: AnnouncementSlide = { kind: 'image', title: heading, subtitle: '', eyebrow: '', units: [], role, caption, imageDigest: asset(reference).sha256 };
    if (design.captions && !fits(picture)) {
      slides.push({ ...picture, caption: tr('Image · details follow', 'படம் · விவரங்கள் அடுத்து') });
      add('text', title, [{ text: caption }]);
    } else slides.push(picture);
  };
  const row = (entry: AnnouncementOccurrence, details: boolean): AnnouncementUnit => {
    const name = localized(entry.title, language);
    if (!name && (entry.title.en || entry.title.ta)) throw new Error('A meeting title is missing in the selected language. Choose the available language; translation is not automatic.');
    const duration = entry.durationMinutes === null || !hasExtra(entry) ? '' : `${entry.durationMinutes} ${tr('minutes', 'நிமிடங்கள்')}`;
    const detail = [localized(entry.venue, language), duration, localized(entry.details, language), entry.onlineUrl, entry.venueMapUrl].filter(Boolean).join('\n');
    if (language === 'ta' && ((entry.details.en && !entry.details.ta) || (entry.venue.en && !entry.venue.ta)) ||
        language === 'en' && ((entry.details.ta && !entry.details.en) || (entry.venue.ta && !entry.venue.en))) throw new Error('Some meeting information is unavailable in this language. Choose the complete language rather than silently omitting details.');
    return { ...dateParts(entry.date), time: clock(entry.time, language), title: name || title, text: details ? detail : '', cancelled: entry.cancelled, changed: entry.changed };
  };
  const hasExtra = (entry: AnnouncementOccurrence) => Boolean(localized(entry.venue, language) || localized(entry.details, language) ||
    entry.venue.en || entry.venue.ta || entry.details.en || entry.details.ta || entry.onlineUrl || entry.venueMapUrl);
  const dateParts = (date: string) => ({
    date: announcementDate(date, language), day: String(Number(date.slice(8))),
    weekday: new Intl.DateTimeFormat(language === 'ta' ? 'ta-IN' : 'en-IN', {
      ...(post.kind === 'weekly' ? { weekday: language === 'ta' ? 'long' as const : 'short' as const } : { month: language === 'ta' ? 'long' as const : 'short' as const }),
      timeZone: 'Asia/Kolkata',
    }).format(new Date(`${date}T06:00:00+05:30`)),
  });
  if ((post.kind === 'meetings' || post.kind === 'weekly') && !post.occurrences.length) throw new Error('No visible meetings were supplied. Empty date overviews cannot be sent.');
  const meetingDates = post.kind === 'meetings' ? post.occurrences.map((entry) => entry.date).sort() : [];
  const start = post.kind === 'weekly' ? post.week.from : post.kind === 'meetings' ? meetingDates[0] : post.visibility.showFrom;
  const end = post.kind === 'weekly' ? post.week.to : post.kind === 'meetings' ? meetingDates.at(-1) : post.visibility.showThrough;
  const range = start && end ? `${announcementDate(start, language)}${start === end ? '' : ` – ${announcementDate(end, language)}`}` : '';
  const poster = post.kind === 'meetings' && design.poster ? post.poster : null;
  if (poster) image(poster, title, tr('Full poster · meeting information follows', 'முழு சுவரொட்டி · கூட்ட விவரங்கள் அடுத்து'), 'poster');
  if (design.flow === 'guided' && !poster && (post.kind === 'meetings' || post.kind === 'weekly')) {
    add('opening', title, [{ text: range }], 'opening');
  }
  if (post.kind === 'weekly' || post.kind === 'meetings') {
    const dates = [...new Set(post.occurrences.map((entry) => entry.date))];
    if (post.kind === 'meetings' && post.series.length) {
      for (const series of post.series) {
        const pattern = series.pattern ? localized(series.pattern, language) : '';
        const seriesTitle = localized(series.title, language);
        if ((!seriesTitle && (series.title.en || series.title.ta)) ||
            (series.pattern && !pattern && (series.pattern.en || series.pattern.ta))) throw new Error('Some series information is missing in this language. Choose the complete language.');
        const next = series.nextOccurrenceId ? post.occurrences.find((entry) => entry.id === series.nextOccurrenceId && !entry.cancelled) : null;
        const info: AnnouncementUnit[] = [];
        if (pattern) info.push({ text: pattern });
        info.push({ text: `${announcementDate(series.from, language)} – ${announcementDate(series.to, language)}` });
        info.push({ text: next ? `${tr('Website Next', 'இணையதள அடுத்த கூட்டம்')} (${snapshot.asOfDate}): ${announcementDate(next.date, language)} ${clock(next.time, language)}` : tr('No next occurrence supplied by the website.', 'அடுத்த கூட்ட விவரம் இணையதளத்தில் வழங்கப்படவில்லை.') });
        add('text', seriesTitle || title, info, 'overview');
      }
    }
    const ordinary = post.occurrences.filter((entry) => post.kind !== 'meetings' || !post.series.length || (!entry.changed && !entry.cancelled));
    if (design.flow === 'guided') {
      const groups = dates.map((date) => {
        const meetings = post.occurrences.filter((entry) => entry.date === date).map((entry) => row(entry, false));
        return { ...dateParts(date), meetings, totalMeetings: meetings.length };
      });
      add('board', title, groups, 'overview', range);
      // The board already lists every meeting; only meetings with a venue, description or link get their own card.
      const extras = ordinary.filter(hasExtra);
      if (extras.length) add('rows', title, extras.map((entry) => row(entry, true)));
    } else {
      for (const date of dates) {
        const entries = ordinary.filter((entry) => entry.date === date);
        if (entries.length) add('rows', announcementDate(date, language), entries.map((entry) => row(entry, true)));
      }
    }
    if (post.kind === 'meetings' && post.series.length) {
      const exceptions = post.occurrences.filter((entry) => entry.changed || entry.cancelled);
      if (exceptions.length) add('rows', tr('Changes and cancellations', 'மாற்றங்கள் மற்றும் ரத்து'), exceptions.map((entry) => row(entry, true)), 'changes');
    }
  }
  if (post.kind === 'gallery') {
    for (const [index, entry] of post.images.entries()) {
      image(entry, localized(entry.alt, language) || `${title} · ${index + 1}`, `${title} · ${index + 1} / ${post.images.length}`, 'images');
      const caption = localized(entry.caption, language);
      if (design.captions && caption) add('text', `${title} · ${index + 1}`, [{ text: caption }]);
      if (design.captions && !caption && (entry.caption.en || entry.caption.ta)) throw new Error('A gallery caption is missing in this language. Choose its language or explicitly switch captions off.');
    }
  }
  const document = post.body[language];
  if (!document && post.body[language === 'ta' ? 'en' : 'ta']) throw new Error('The announcement body is missing in this language. Choose the available language.');
  function body(doc: AnnouncementDoc) {
    let text: AnnouncementUnit[] = [];
    const flush = () => { if (text.length) { add('text', title, text); text = []; } };
    for (const block of doc.blocks) {
      if (block.t === 'img') {
        if (poster?.assetId === block.imageId) continue;
        const reference = snapshot.assets.find((entry) => entry.id === block.imageId);
        if (!reference) throw new Error('The website body refers to an unavailable image.');
        flush(); image({ assetId: reference.id, binaryVersion: reference.binaryVersion }, block.alt || title, block.alt || title, 'images'); continue;
      }
      if (block.t === 'p' || block.t === 'quote') text.push({ text: block.spans.map((span) => span.text).join('') });
      else if (block.t === 'h') text.push({ text: block.text });
      else if (block.t === 'a') text.push({ text: `${block.text}\n${block.href}` });
      else if (block.t === 'ul' || block.t === 'ol') block.items.forEach((entry, index) => text.push({ text: `${block.t === 'ol' ? `${index + 1}.` : '•'} ${entry.spans.map((span) => span.text).join('')}` }));
      else if (block.t === 'table') block.rows.forEach((entry, index) => text.push({ text: `${tr('Row', 'வரிசை')} ${index + 1}\n${entry.cells.map((cell, column) => `${tr('Column', 'நெடுவரிசை')} ${column + 1}: ${cell}`).join('\n')}` }));
    }
    flush();
  }
  if (document) body(document);
  if (!slides.length) throw new Error('This announcement has no displayable content in the selected language.');
  if (slides.length > 1000) throw new Error('This announcement needs more than 1000 slides. Review its website content.');
  return slides;
}
