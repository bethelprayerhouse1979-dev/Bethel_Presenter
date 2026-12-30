import { useEffect } from 'react';
import { useProjection } from './useProjection';
import { Slide } from './Slide';
import { AnnouncementFrame } from './AnnouncementFrame';

export function ProjectionView() {
  const { projection, error } = useProjection();
  useEffect(() => {
    if (error) window.presenter.reportProjectionFailure();
  }, [error]);
  if (!error && projection?.status === 'live' && projection.announcement) {
    const live = projection.announcement;
    return <AnnouncementFrame slide={live.slides[live.index]} design={live.design} index={live.index} total={live.slides.length} output
      onFailure={(digest) => window.presenter.reportAnnouncementFailure(digest)}
      onFit={(overflow) => window.presenter.reportProjectionLayout(projection.version, false, overflow)} />;
  }
  return (
    <Slide className="projection-screen" label="Presentation output"
      text={!error && projection?.status === 'live' ? projection.text : null}
      bible={!error && projection?.status === 'live' ? projection.bible : null}
      appearance={!error && projection?.status === 'live' ? projection.song?.appearance : undefined}
      songLabel={!error && projection?.status === 'live' ? projection.song?.slides[projection.song.index]?.label : undefined}
      media={!error && projection?.status === 'live' ? projection.media : null}
      background={!error && projection?.status === 'live' ? projection.background : null}
      backgroundColor={!error && projection?.status === 'live' ? projection.backgroundColor : 'black'}
      logo={projection?.logo} audio={projection?.mediaAudio} playbackId={projection?.playbackId}
      onMediaError={(id) => window.presenter.reportMediaFailure(id)}
      layoutKey={projection?.version}
      onFit={(tooSmall, overflow) => {
        if (projection?.status === 'live') window.presenter.reportProjectionLayout(projection.version, tooSmall, overflow);
      }} />
  );
}
