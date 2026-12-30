import { useLayoutEffect, useRef } from 'react';
import type { BackgroundColor, BibleSlide, LogoSettings, MediaItem, SlideAppearance } from '../shared/display';

export function Slide({ text, bible, songLabel, media, background, backgroundColor = 'black', logo, appearance, audio = false, playbackId, className, label, onFit, onMediaError, layoutKey }: {
  text?: string | null;
  bible?: BibleSlide | null;
  songLabel?: string;
  media?: MediaItem | null;
  background?: MediaItem | null;
  backgroundColor?: BackgroundColor;
  logo?: LogoSettings;
  appearance?: SlideAppearance;
  audio?: boolean;
  playbackId?: number;
  className: string;
  label: string;
  onFit?: (tooSmall: boolean, overflow: boolean) => void;
  onMediaError?: (id: string) => void;
  layoutKey?: number;
}) {
  const container = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const onFitRef = useRef(onFit);
  onFitRef.current = onFit;
  const body = bible?.text ?? text;
  const reference = bible?.reference;
  const bilingual = bible?.verseRole === 'both' && bible.translations?.primary.text && bible.translations.secondary.text &&
    [bible.translations.primary.text, bible.translations.secondary.text].join('\n\n').trim() === bible.text
    ? [bible.translations.primary.text, bible.translations.secondary.text] : null;
  const visual = media ?? background;
  const showLogo = logo && logo.style !== 'none' && (body || (media && logo.onMedia));
  const animatedLogo = logo?.style === 'animated-red' || logo?.style === 'animated-white';
  const logoSrc = logo?.style === 'animated-red' ? './assets/logo-animated-red-loop.svg'
    : logo?.style === 'animated-white' ? './assets/logo-animated-white-loop.svg' : './assets/logo.png';

  useLayoutEffect(() => {
    const box = container.current;
    const block = content.current;
    if (!box || !block || !body) return;
    let active = true;

    function fit() {
      if (!box || !block || !active) return;
      if (bible || songLabel !== undefined) {
        const referenceText = block.querySelector<HTMLElement>('.projection-reference');
        const regions = block.querySelectorAll<HTMLElement>(bible ? '.bible-region' : '.song-region');
        if (!regions.length || (bible && (!referenceText || !referenceText.parentElement))) return;
        const fitElement = (element: HTMLElement, region: HTMLElement, maximum: number) => {
          let low = 1;
          let high = Math.max(1, Math.floor(maximum));
          let best = 1;
          while (low <= high) {
            const size = Math.floor((low + high) / 2);
            element.style.fontSize = `${size}px`;
            if (element.scrollWidth <= region.clientWidth && element.scrollHeight <= region.clientHeight) {
              best = size;
              low = size + 1;
            } else high = size - 1;
          }
          element.style.fontSize = `${best}px`;
          return { size: best, overflow: element.scrollWidth > region.clientWidth || element.scrollHeight > region.clientHeight };
        };
        const referenceFit = referenceText?.parentElement
          ? fitElement(referenceText, referenceText.parentElement, bible ? box.clientHeight * 0.07 : box.clientWidth * 0.021) : { overflow: false };
        const results = [...regions].map((region) => {
          const verse = region.querySelector<HTMLElement>(bible ? '.bible-verse' : '.projection-text');
          if (!verse) return { size: 1, overflow: true };
          return fitElement(verse, region, bible ? box.clientHeight * 0.13 : box.clientWidth * 0.07);
        });
        onFitRef.current?.(results.some((result) => result.size < box.clientHeight * 0.028),
          referenceFit.overflow || results.some((result) => result.overflow));
        return;
      }
      const style = getComputedStyle(box);
      const width = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const height = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      if (width <= 0 || height <= 0) return;
      let low = 1;
      let high = 180;
      let best = 1;
      while (low <= high) {
        const size = Math.floor((low + high) / 2);
        block.style.fontSize = `${size}px`;
        if (block.scrollWidth <= Math.ceil(width) && block.scrollHeight <= Math.ceil(height)) {
          best = size;
          low = size + 1;
        } else {
          high = size - 1;
        }
      }
      block.style.fontSize = `${best}px`;
      onFitRef.current?.(best < box.clientHeight * 0.028, block.scrollWidth > Math.ceil(width) || block.scrollHeight > Math.ceil(height));
    }

    const observer = new ResizeObserver(fit);
    observer.observe(box);
    fit();
    void document.fonts.ready.then(fit);
    return () => { active = false; observer.disconnect(); };
  }, [body, reference, bible, songLabel, appearance?.font, appearance?.shadow, appearance?.showSongLabel, layoutKey]);

  return (
    <div ref={container} className={className} aria-label={label} data-background={backgroundColor}>
      {visual && (visual.type === 'video'
        ? <video key={media ? `media-${playbackId}` : `background-${visual.id}`}
            className={`slide-media ${media ? 'fit' : 'fill'}`} src={`presenter-media://asset/${visual.id}`}
            autoPlay playsInline muted={!media || !audio} loop={!media || visual.loop}
            onError={() => onMediaError?.(visual.id)} />
        : <img className={`slide-media ${media ? 'fit' : 'fill'}`} src={`presenter-media://asset/${visual.id}`} alt=""
            onError={() => onMediaError?.(visual.id)} />)}
      {body && <div ref={content} className={`projection-content${bible ? ' projection-bible' : songLabel !== undefined ? ' projection-song' : ''}`}
        data-font={bible?.appearance.font ?? appearance?.font ?? 'baloo'} data-shadow={(bible?.appearance.shadow ?? appearance?.shadow) ? 'on' : 'off'}>
        {bible ? <>
          <div className="bible-reference-region"><p className="projection-reference">{reference}</p></div>
          <div className={`projection-text bible-regions${bilingual ? ' bilingual' : ''}`}>
            {(bilingual ?? [body]).map((verse, index) => <div className="bible-region" key={index}
              data-font={((bilingual && index === 1) || (!bilingual && bible.verseRole === 'secondary')) &&
                bible.appearance.secondaryFont !== 'same' ? bible.appearance.secondaryFont : undefined}><p className="bible-verse">{verse}</p></div>)}
          </div>
        </> : songLabel !== undefined ? <>
          {appearance?.showSongLabel && songLabel && <div className="song-label-region"><p className="projection-reference">{songLabel}</p></div>}
          <div className="song-region"><p className="projection-text">{body}</p></div>
        </> : <p className="projection-text">{body}</p>}
      </div>}
      {showLogo && <img className={`slide-logo ${logo.position}${animatedLogo ? ' animated' : ''}${logo.style === 'static-white' ? ' white' : ''}`}
        key={`${logo.style}-${animatedLogo ? playbackId : ''}`} src={logoSrc} alt="" />}
    </div>
  );
}
