import { announcementKey, defaultAnnouncementDesign } from '../shared/announcements';
import type { AnnouncementDesign, AnnouncementLibrary, AnnouncementLive, AnnouncementPost, AnnouncementSlide } from '../shared/announcements';
import { announcementTitle, buildAnnouncementSlides, createAnnouncementSheet, fitAnnouncementSheet, prepareAnnouncementFonts } from './announcementSlides';

export const savedAnnouncementDesign = (library: AnnouncementLibrary, id: string): AnnouncementDesign =>
  ({ ...((library.snapshot && library.designs[announcementKey(library.snapshot, id)]) ?? defaultAnnouncementDesign), flow: 'guided', style: 'comfortable' });

// Pages are measured in a hidden element, so nothing is offered that would not fit on the output.
export function measureAnnouncement(host: HTMLElement, post: AnnouncementPost, library: AnnouncementLibrary, design: AnnouncementDesign): AnnouncementSlide[] {
  if (!library.snapshot) throw new Error('Announcements are not available on this computer.');
  try {
    const place = (entry: AnnouncementSlide, page: number, pages: number) => {
      const sheet = createAnnouncementSheet(entry, design, page, pages);
      host.replaceChildren(sheet);
      return fitAnnouncementSheet(sheet, design);
    };
    const slides = buildAnnouncementSlides(post, library.snapshot, design, library.availableDigests, (entry) => place(entry, 1, 999));
    if (slides.some((entry, index) => !place(entry, index + 1, slides.length))) throw new Error('A generated page cannot fit the readable minimum. Nothing was sent.');
    return slides;
  } finally { host.replaceChildren(); }
}

// Used by the service order, where the announcement page is not open.
export async function buildAnnouncementLive(postId: string): Promise<AnnouncementLive> {
  const library = await window.presenter.getAnnouncements();
  const { snapshot } = library;
  const post = snapshot?.announcements.find((entry) => entry.id === postId);
  if (!snapshot || !post) throw new Error('This announcement is no longer in the downloaded website list.');
  if (!library.connectionMatches) throw new Error('The announcements belong to another connection. Refresh them first.');
  if (post.visibility.expiresAt && Date.parse(post.visibility.expiresAt) <= Date.now()) throw new Error('This announcement has expired. Open Bethel Announcements to send it deliberately.');
  await prepareAnnouncementFonts();
  const design = savedAnnouncementDesign(library, postId);
  const host = document.createElement('div');
  host.className = 'ann-measure';
  host.setAttribute('aria-hidden', 'true');
  (document.querySelector('.app') ?? document.body).append(host);
  try {
    return { sourceId: snapshot.sourceId, branchId: snapshot.branchId, branchName: snapshot.branchName, postId, revision: post.revision,
      title: announcementTitle(post, design.language), slides: measureAnnouncement(host, post, library, design), index: 0, design };
  } finally { host.remove(); }
}
