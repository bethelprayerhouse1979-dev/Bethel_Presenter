import type { ReactNode } from 'react';
import type { ObsAction, ObsControlState } from '../shared/obsControl';

export function ObsScenes({ state, busy, act, children }: {
  state: ObsControlState; busy: boolean; act: (action: ObsAction) => Promise<boolean>; children?: ReactNode;
}) {
  const target = state.studioMode ? 'preview' : 'program';
  // A disabled control loses keyboard focus, so controls stay enabled while a command runs; useObsControl ignores overlapping commands.
  const pending = busy || undefined;
  return <>
    <label className="obs-toggle"><input type="checkbox" role="switch" checked={state.studioMode} aria-disabled={pending}
      onChange={(event) => void act({ kind: 'studio-mode', enabled: event.target.checked })} /><span>Studio Mode</span></label>
    <p className="muted obs-hint">{state.studioMode ? 'Choosing a scene loads it in Preview. Transition sends it to the broadcast.' : 'Choosing a scene changes the broadcast immediately.'}</p>
    <div className="obs-scenes" role="group" aria-label="OBS scenes">
      {state.scenes.map((scene) => {
        const live = scene === state.programScene;
        const preview = state.studioMode && scene === state.previewScene;
        return <button type="button" key={scene} aria-disabled={pending} aria-pressed={state.studioMode ? preview : live}
          className={`obs-scene${live ? ' is-live' : ''}${preview ? ' is-preview' : ''}`}
          onClick={() => {
            void act({ kind: 'scene', target, scene });
          }}>
          <span>{scene}</span>{live && <small>LIVE</small>}{preview && <small className="obs-preview-tag">PREVIEW</small>}</button>;
      })}
      {!state.scenes.length && <p className="muted">OBS has no scenes.</p>}
    </div>
    {state.studioMode && children}
    {state.studioMode && <button type="button" className="button button-primary obs-transition"
      aria-disabled={pending} disabled={!state.previewScene || state.previewScene === state.programScene}
      onClick={() => void act({ kind: 'transition' })}>Transition Preview to LIVE</button>}
  </>;
}
