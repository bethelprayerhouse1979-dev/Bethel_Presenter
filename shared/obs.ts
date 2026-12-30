import type { BibleRole, ProjectionFont } from './display';

export const obsSlots = ['A1', 'A2', 'B1', 'B2', 'C1', 'D1', 'E1', 'G1'] as const;
export type ObsSlot = typeof obsSlots[number];
export type ObsRenderStatus = 'none' | 'inactive' | 'ok' | 'small' | 'overflow' | 'error';
export const obsArtwork = ['a1', 'a3', 'a4', 'a5', 'a7', 'a8', 'a9', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7',
  'e1', 'e2', 'e3', 'e4', 'e5', 'g1', 'g2', 'g3', 'g4'] as const;

export interface ObsConfig {
  graphic: string;
  graphicName: string;
  align: 'left' | 'center' | 'right';
  color: string;
  bibleLanguage: BibleRole;
  reference: boolean;
  layout: 'stacked' | 'side-by-side';
  font: ProjectionFont;
  secondaryFont: ProjectionFont | 'same';
  songLabel: boolean;
  logo: boolean;
  surface: 'none' | 'lower-bar' | 'right-panel';
  x: number;
  y: number;
  width: number;
  height: number;
  size: number;
  opacity: number;
  /** Lower third C only: also show service shortcut media. Stored only when on, so older settings stay valid. */
  serviceMedia?: boolean;
  /** Largest size of the Bible reference or song label. Stored only when changed, so older settings stay valid. */
  referenceSize?: number;
}
export const obsReferenceSize = 1.1;
export interface ObsSettings {
  version: 2;
  revision: number;
  outputs: Record<ObsSlot, ObsConfig>;
}

const base: ObsConfig = { graphic: 'a1', graphicName: 'a1.png', align: 'center', color: '#ffffff', bibleLanguage: 'both',
  reference: true, layout: 'stacked', font: 'baloo', secondaryFont: 'same', songLabel: false, logo: false, surface: 'none',
  x: 11, y: 76, width: 78, height: 24, size: 2.4, opacity: 100 };
export const obsDefaults: Record<ObsSlot, ObsConfig> = {
  A1: { ...base },
  A2: { ...base, graphic: 'a3', graphicName: 'a3.png' },
  B1: { ...base, graphic: 'b1', graphicName: 'b1.png', align: 'left', x: 60, y: 20, width: 32, height: 80 },
  B2: { ...base, graphic: 'b2', graphicName: 'b2.png', align: 'left', x: 60, y: 20, width: 32, height: 80 },
  C1: { ...base, graphic: 'none', graphicName: 'No artwork', x: 5, y: 15, width: 90, height: 85, size: 3 },
  D1: { ...base, graphic: 'none', graphicName: 'No artwork', x: 5, y: 35, width: 90, height: 65 },
  E1: { ...base, graphic: 'e1', graphicName: 'e1.png', y: 74, height: 26 },
  G1: { ...base, graphic: 'g1', graphicName: 'g1.png', x: 20, width: 72 },
};

export function isObsSlot(value: unknown): value is ObsSlot {
  return typeof value === 'string' && (obsSlots as readonly string[]).includes(value);
}
