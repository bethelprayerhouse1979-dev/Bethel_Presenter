import { useLayoutEffect, useRef } from 'react';
import type { AnnouncementDesign, AnnouncementSlide } from '../shared/announcements';
import { createAnnouncementSheet, fitAnnouncementSheet, prepareAnnouncementFonts } from './announcementSlides';
import './announcements.css';

export function AnnouncementFrame({ slide, design, index, total, output = false, onFailure, onFit, onPreparationFailure }: {
  slide: AnnouncementSlide; design: AnnouncementDesign; index: number; total: number; output?: boolean;
  onFailure?: (digest: string) => void; onFit?: (overflow: boolean) => void;
  onPreparationFailure?: (message: string) => void;
}) {
  const port = useRef<HTMLDivElement>(null), callbacks = useRef({ onFailure, onFit, onPreparationFailure });
  callbacks.current = { onFailure, onFit, onPreparationFailure };
  useLayoutEffect(() => {
    const box = port.current;
    if (!box) return;
    const sheet = createAnnouncementSheet(slide, design, index + 1, total);
    sheet.style.visibility = 'hidden';
    box.replaceChildren(sheet); let active = true, fontsReady = false, fits = false;
    const resize = () => {
      if (!active) return;
      const height = design.ratio === 'standard' ? 960 : 720;
      const scale = Math.min(box.clientWidth / 1280, box.clientHeight / height);
      sheet.style.transform = `translate(-50%, -50%) scale(${scale})`;
      if (fontsReady) {
        sheet.style.visibility = fits ? 'visible' : 'hidden';
        callbacks.current.onFit?.(!fits);
      }
    };
    const failure = () => { if (slide.imageDigest) callbacks.current.onFailure?.(slide.imageDigest); };
    sheet.querySelector('img')?.addEventListener('error', failure);
    const observer = new ResizeObserver(resize); observer.observe(box); resize();
    void prepareAnnouncementFonts().then(() => {
      if (!active) return;
      const measure = document.createElement('div'); measure.className = 'ann-measure';
      document.body.append(measure);
      try {
        measure.append(sheet); fits = fitAnnouncementSheet(sheet, design);
      } finally { box.append(sheet); measure.remove(); }
      fontsReady = true; resize();
    }).catch((error: unknown) => {
      if (!active) return;
      console.error('Announcement fonts could not be prepared:', error);
      callbacks.current.onPreparationFailure?.('Local announcement fonts could not be prepared.');
      callbacks.current.onFit?.(true);
    });
    return () => { active = false; observer.disconnect(); sheet.querySelector('img')?.removeEventListener('error', failure); };
  }, [slide, design, index, total]);
  return <div ref={port} className={output ? 'ann-output-frame' : 'ann-preview-frame'} aria-label={output ? 'Announcement output' : 'Announcement preview'}
    style={output ? undefined : { aspectRatio: design.ratio === 'standard' ? '4 / 3' : '16 / 9' }} />;
}
