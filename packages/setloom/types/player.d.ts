/* SPDX-License-Identifier: AGPL-3.0-only */
import type { Mp3Indices } from './indexed-mp3.js';
import type { MultiSolo, MultiSoloConfig, MultiSoloState } from './multi-solo.js';
import type {
  LoopRange,
  SectionRange,
  SeekOptions,
  Session,
  Transport,
  TransportState,
  WaveformBins,
} from './transport.js';

export interface PassageCue extends SectionRange {
  id?: string;
  name: string;
  start: number;
  end: number;
}

export interface MountPlayerOptions<TState extends TransportState = TransportState> {
  indices?: Mp3Indices;
  transport?: Transport;
  ownTransport?: boolean;
  /** Optional Multi-Solo configuration with explicit eligible stem allowlist. */
  multiSolo?: MultiSoloConfig;
  /** Session-aligned waveform bins spanning [0, max(offset + duration)]. */
  waveforms?: Record<string, WaveformBins> | ((state: TState) => WaveformBins);
  passages?: readonly PassageCue[];
  theme?: 'light' | 'dark';
  /** Show the player's internal title header (default true; set false when host renders its own H1). */
  showTitle?: boolean;
  keyboard?: boolean;
  keyboardTarget?: EventTarget;
  showNativeAudio?: boolean;
  className?: string;
  ariaLabel?: string;
}

export interface MountPlayerWithMultiSoloOptions extends MountPlayerOptions<MultiSoloState> {
  multiSolo: MultiSoloConfig;
}

export interface MountedPlayer<TTransport extends Transport | MultiSolo = Transport> {
  readonly transport: TTransport;
  readonly multiSolo: TTransport extends MultiSolo ? MultiSolo : null;
  readonly element: HTMLElement;
  select(id: string): Promise<boolean>;
  play(): Promise<void>;
  pause(): void;
  seek(time: number, options?: SeekOptions): void;
  setLoop(range: LoopRange | null): void;
  /** Repaint a paused waveform after a CSS-only palette change. */
  redraw(): void;
  destroy(): void;
}

export function mountPlayer(
  container: HTMLElement,
  session: Session,
  options: MountPlayerWithMultiSoloOptions
): MountedPlayer<MultiSolo>;
export function mountPlayer(
  container: HTMLElement,
  session: Session,
  options?: MountPlayerOptions<TransportState> & { multiSolo?: undefined }
): MountedPlayer<Transport>;
export function mountPlayer(
  container: HTMLElement,
  session: Session,
  options?: MountPlayerOptions<TransportState | MultiSoloState>
): MountedPlayer<Transport> | MountedPlayer<MultiSolo>;
