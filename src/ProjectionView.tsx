import { useEffect } from 'react';
import { useProjection } from './useProjection';
import { Slide } from './Slide';

export function ProjectionView() {
  const { projection, error } = useProjection();
  useEffect(() => {
    if (error) window.presenter.reportProjectionFailure();
  }, [error]);
  return (
    <Slide className="projection-screen" label="Presentation output"
      text={!error && projection?.status === 'live' ? projection.text : null}
      bible={!error && projection?.status === 'live' ? projection.bible : null}
      appearance={!error && projection?.status === 'live' ? projection.song?.appearance : undefined}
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
