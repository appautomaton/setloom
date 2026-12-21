/* SPDX-License-Identifier: AGPL-3.0-only */
import type { Transport, TransportState } from './transport.js';
import type { MultiSolo, MultiSoloState } from './multi-solo.js';

/** Normalized, song-specific values at the current session time. Missing cues are silent. */
export interface SceneCues {
  sustain?: number;
  pulse?: number;
  voice?: number;
  pitch?: number;
  lift?: number;
}
export interface SceneFrame {
  width: number;
  height: number;
  state: TransportState | MultiSoloState;
  reducedMotion: boolean;
  cues: Required<SceneCues>;
}
export type ScenePainter = (context: CanvasRenderingContext2D, frame: SceneFrame) => void;
export const aperture: ScenePainter;
export const folio: ScenePainter;
export function mountScene<T extends Transport | MultiSolo>(
  container: HTMLElement, transport: T,
  options?: {
    scene?: 'aperture' | 'folio' | ScenePainter;
    cues?: (state: ReturnType<T['state']>) => SceneCues;
  }
): () => void;
