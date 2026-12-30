import type { AnnouncementDesign, AnnouncementSlide } from '../shared/announcements';
import { createAnnouncementSheet, fitAnnouncementSheet, prepareAnnouncementFonts } from './announcementSlides';
import './announcements.css';

export type ObsAnnouncement = { slide: AnnouncementSlide; design: AnnouncementDesign; branchName: string; index: number; total: number };
type Status = 'ok' | 'overflow' | 'error';

declare global {
  interface Window { bethelAnnouncement: (port: HTMLElement, payload: ObsAnnouncement) => Promise<Status> }
}

let shown = '';
let result: Promise<Status> = Promise.resolve('ok');
let scale = () => {};
addEventListener('resize', () => scale());

async function render(port: HTMLElement, { slide, design, index, total }: ObsAnnouncement): Promise<Status> {
  const key = shown;
  await prepareAnnouncementFonts();
  const sheet = createAnnouncementSheet(slide, design, index + 1, total, (digest) => `/obs/announcement-image/${digest}`);
  const measure = document.createElement('div'); measure.className = 'ann-measure';
  measure.append(sheet); document.body.append(measure);
  const fits = fitAnnouncementSheet(sheet, design);
  const image = sheet.querySelector('img');
  if (image) await image.decode();
  measure.remove();
  if (key !== shown) return 'ok';
  scale = () => {
    const height = design.ratio === 'standard' ? 960 : 720;
    sheet.style.transform = `translate(-50%, -50%) scale(${Math.min(port.clientWidth / 1280, port.clientHeight / height)})`;
  };
  port.replaceChildren(...(fits ? [sheet] : []));
  scale();
  return fits ? 'ok' : 'overflow';
}

window.bethelAnnouncement = (port, payload) => {
  const key = JSON.stringify(payload);
  if (key !== shown) {
    shown = key;
    port.replaceChildren();
    result = render(port, payload).catch((error: unknown) => {
      console.error('The announcement could not be displayed.', error);
      shown = '';
      document.querySelectorAll('.ann-measure').forEach((node) => node.remove());
      return 'error';
    });
  } else scale();
  return result;
};
