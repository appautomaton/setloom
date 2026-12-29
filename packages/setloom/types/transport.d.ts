/* SPDX-License-Identifier: AGPL-3.0-only */

export interface AudioOption {
  readonly id: string;
  readonly label: string;
  readonly path: string;
  readonly seekPath?: string;
  readonly offset?: number;
  readonly gain?: number;
  readonly duration: number;
}

export interface Session {
  readonly title?: string;
  readonly options: readonly AudioOption[];
  readonly default: string;
}

export interface LoopRange {
  start: number;
  end: number;
}

export interface TransportState {
  option: string;
  label: string;
  position: number;
  playing: boolean;
  wanted: boolean;
  loading: boolean;
  error: string;
  volume: number;
  muted: boolean;
  playbackRate: number;
  loop: LoopRange | null;
  bounds: [number, number];
  source: string;
}

export interface TransportOptions {
  timeoutMs?: number;
}

export interface SeekOptions {
  keepLoop?: boolean;
}

export type StateListener = (state: TransportState) => void;

export class Transport {
  options: Map<string, AudioOption>;
  option: AudioOption;
  media: HTMLMediaElement;
  position: number;
  wanted: boolean;
  loading: boolean;
  error: string;
  loop: LoopRange | null;
  volume: number;
  muted: boolean;
  playbackRate: number;

  constructor(session: Session, media: HTMLMediaElement, options?: TransportOptions);
  bounds(): [number, number];
  clamp(time: number): number;
  now(): number;
  state(): TransportState;
  subscribe(listener: StateListener): () => void;
  emit(): void;
  ready(media: HTMLMediaElement): Promise<boolean>;
  select(id: string): Promise<boolean>;
  play(): Promise<void>;
  pause(): void;
  toggle(): Promise<void> | void;
  seek(time: number, options?: SeekOptions): void;
  setVolume(volume: number): void;
  setPlaybackRate(rate: number): void;
  setLoop(range: LoopRange | null): void;
  destroy(): void;
}

export interface EditionDescriptor {
  id: string;
  label: string;
  mixOption: string;
}

export interface PartDescriptor {
  id: string;
  name: string;
  options?: Record<string, string | null>;
}

export interface EditionMatrixConfig {
  editions?: EditionDescriptor[];
  parts?: PartDescriptor[];
  initialEdition?: string | null;
}

export class EditionMatrix {
  edition: string | null;
  solo: string | null;
  constructor(transport: Transport, config?: EditionMatrixConfig);
  optionFor(editionId?: string | null, partId?: string | null): string | null;
  available(editionId?: string | null, partId?: string | null): boolean;
  syncFromOption(optionId: string): { edition: string; solo: string | null } | null;
  selectEdition(editionId: string): Promise<boolean>;
  toggleSolo(partId?: string | null): Promise<boolean>;
}

export interface MountHandle {
  redraw(): void;
  destroy(): void;
}

export interface SectionRange {
  name?: string;
  label?: string;
  start: number;
  end: number;
}

export type SpectralBin = [number, number, number];
export type WaveformBins = number[] | SpectralBin[] | { bins: number[] | SpectralBin[] };

export interface WaveformOptions {
  getDuration?: () => number;
  getViewRange?: () => [number, number];
  getSections?: () => SectionRange[];
  getHighlight?: () => LoopRange | null;
  isMonochrome?: () => boolean;
  onHoverTime?: (seconds: number | null) => void;
}

export interface StemLaneSpec {
  canvas: HTMLCanvasElement;
  getBins: () => number[] | SpectralBin[];
  isAvailable?: () => boolean;
  isAudible?: () => boolean;
  isSolo?: () => boolean;
}

export interface PianoRollNote {
  start: number;
  end: number;
  pitch: number;
  velocity: number;
}

export interface PianoRollTrack {
  id: string;
  name: string;
  kind?: string;
  color?: string;
  bpm?: number;
  gridOrigin?: number;
  duration?: number;
  notes?: Array<PianoRollNote | [number, number, number, number?]>;
}

export interface PianoRollOptions {
  isOpen?: () => boolean;
  getWindowSeconds?: () => number;
  getLyrics?: () => Array<{ a: number; z: number; words?: Array<[number, string]> }>;
  onSelectNote?: (hit: PianoRollNote & { name: string; duration: number }) => void;
}

export interface WebGLStageOptions {
  getDuration?: () => number;
  getBpm?: () => number;
  getGridOrigin?: () => number;
  isHidden?: () => boolean;
  fps?: number;
  fragmentShader?: string | null;
}

export interface KeyboardHooks {
  onEdition?: ((index: number) => boolean) | null;
  onFlipAB?: (() => void) | null;
  onToggleLoop?: (() => void) | null;
  onFullMix?: (() => void) | null;
  onToggleStem?: (() => boolean) | null;
  onPin?: (() => void) | null;
  onZoom?: (() => void) | null;
  onBlind?: (() => void) | null;
  onRate?: (() => void) | null;
  onTheme?: (() => void) | null;
  onEscape?: (() => void) | null;
  onDigit?: ((index: number) => void) | null;
}

export interface EmbeddedExport {
  mime: string;
  base64: string;
}

export function read(): {
  controller_version: number;
  session: Session;
  presentation: Record<string, unknown>;
  exports: Record<string, EmbeddedExport>;
};

export function bindDownloads(exports: Record<string, EmbeddedExport>, root?: Document | Element): void;
export function bindKeyboard(transport: Transport, root?: EventTarget, hooks?: KeyboardHooks): () => void;
export function formatTime(seconds: number, options?: { tenths?: boolean }): string;
export function formatBarBeat(seconds: number, bpm: number, gridOrigin?: number): string;
export function pitchName(midi: number): string;

export function mountWaveform(
  canvas: HTMLCanvasElement,
  transport: Transport,
  getValues: (state: TransportState) => WaveformBins,
  options?: WaveformOptions
): MountHandle;

export function mountStemConsole(
  lanes: StemLaneSpec[],
  transport: Transport,
  options?: WaveformOptions
): MountHandle;

export function mountPianoRoll(
  canvas: HTMLCanvasElement,
  transport: Transport,
  getTrack: () => PianoRollTrack | null,
  options?: PianoRollOptions
): MountHandle;

export function mountWebGLStage(
  canvas: HTMLCanvasElement,
  transport: Transport,
  getBins: (state: TransportState) => WaveformBins,
  options?: WebGLStageOptions
): MountHandle & { fps: number };
