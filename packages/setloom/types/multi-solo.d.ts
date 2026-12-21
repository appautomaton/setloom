/* SPDX-License-Identifier: AGPL-3.0-only */
import type {
  AudioOption,
  LoopRange,
  SeekOptions,
  Transport,
  TransportState,
} from './transport.js';

export interface MultiSoloStem {
  readonly id: string;
  /** Optional author-defined semantic group (mirrors PartSpec.group). */
  readonly group?: string;
  readonly label?: string;
  readonly role?: string;
}

export type MultiSoloStemSpec = string | MultiSoloStem;

export interface MultiSoloStemInfo {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  readonly role: string;
  readonly duration: number;
  readonly gain: number;
  readonly path: string;
}

export interface MultiSoloPcmBuffer {
  readonly samples: Float32Array | readonly Float32Array[];
  readonly sampleRate: number;
}

export type MultiSoloBufferInput =
  | AudioBuffer
  | ArrayBuffer
  | ArrayBufferView
  | MultiSoloPcmBuffer
  | null
  | undefined;

export type MultiSoloBufferLoader = (
  id: string,
  option: AudioOption,
  context: AudioContext,
  signal?: AbortSignal
) => MultiSoloBufferInput | Promise<MultiSoloBufferInput>;

export interface MultiSoloConfig {
  /** Explicit allowlist of independent full-timeline stems eligible for layering. */
  readonly stems: readonly MultiSoloStemSpec[];
  /** Prepared mix option ID to return to (defaults to transport's initial option). */
  readonly mixId?: string;
  /** Bounded cap on simultaneous active stems (integer >= 2, default 4). */
  readonly maxActive?: number;
  /** Scheduling lookahead in seconds on the shared AudioContext clock (default 0.012). */
  readonly scheduleLeadSec?: number;
  /** Per-stem decode/load timeout in ms (defaults to transport.timeoutMs). */
  readonly timeoutMs?: number;
  readonly ownTransport?: boolean;
  /** Optional custom buffer/PCM loader (enables synchronized file:// playback without fetch). */
  readonly loadBuffer?: MultiSoloBufferLoader;
  readonly createContext?: () => AudioContext;
  readonly fetch?: typeof fetch;
}

export interface MultiSoloState extends TransportState {
  mode: 'single' | 'multi';
  activeStems: string[];
  eligibleStems: string[];
  maxActive: number;
}

export type MultiSoloListener = (state: MultiSoloState) => void;

export class MultiSolo {
  readonly transport: Transport;
  readonly options: Map<string, AudioOption>;
  readonly mixId: string;
  readonly maxActive: number;
  readonly mode: 'single' | 'multi';
  readonly option: AudioOption;
  readonly media: HTMLMediaElement;
  readonly position: number;
  readonly wanted: boolean;
  readonly loading: boolean;
  readonly error: string;
  readonly volume: number;
  muted: boolean;
  readonly playbackRate: number;
  readonly loop: LoopRange | null;

  constructor(transport: Transport, config: MultiSoloConfig);
  eligibleStems(): MultiSoloStemInfo[];
  activeStems(): string[];
  isMultiSolo(): boolean;
  bounds(): [number, number];
  clamp(time: number): number;
  now(): number;
  state(): MultiSoloState;
  subscribe(listener: MultiSoloListener): () => void;
  emit(): void;
  ready(media: HTMLMediaElement): Promise<boolean>;
  setStems(ids: readonly string[]): Promise<boolean>;
  toggleStem(id: string): Promise<boolean>;
  returnToMix(): Promise<boolean>;
  select(id: string): Promise<boolean>;
  play(): Promise<void>;
  pause(): void;
  toggle(): Promise<void> | void;
  seek(time: number, options?: SeekOptions): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  setPlaybackRate(rate: number): void;
  setLoop(range: LoopRange | null): void;
  destroy(): void;
}
