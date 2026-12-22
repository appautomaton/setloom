/* SPDX-License-Identifier: AGPL-3.0-only */

/** `[start in seconds, length in seconds, MIDI pitch, velocity 1-127]` */
export type Note = readonly [start: number, length: number, pitch: number, velocity: number];
export type PartId = string | number;

export interface PartInput {
  /** Defaults to the part's place in the list, counted from 1. */
  id?: PartId;
  name?: string;
  group?: string;
  role?: string;
  /** Guessed from the levels when left out. */
  notes?: readonly Note[];
  /** How loud the part is, 0-1, `rate` values a second. Guessed from the notes when left out. */
  levels?: ArrayLike<number>;
}

/** What the pictures know about a song. It is plain JSON, so it can be made once and stored. */
export interface Score {
  title: string;
  bpm: number;
  rate: number;
  duration: number;
  frames: number;
  energy: string;
  parts: { id: PartId; name: string; group: string; role: string }[];
  notes: [start: number, length: number, pitch: number, velocity: number, part: number][];
}

export function makeScore(song: {
  title?: string;
  /** Quarter notes a minute. */
  bpm: number;
  /** Seconds. Defaults to the end of the last note. */
  duration?: number;
  /** Level values a second, 31.25 by default. */
  rate?: number;
  parts: readonly PartInput[];
}): Score;

export type LookName = 'cloth' | 'silk' | 'neon' | 'block' | 'ink' | 'sketch' | (string & {});
export type FormName = 'city' | 'coupe' | 'flamingo' | 'hotel' | 'jellyfish' | 'palms' | 'piano' | 'rooms' | 'tree' | 'whale' | (string & {});
export type BackdropName = 'mountains' | 'sea' | 'stars' | 'city' | 'palms' | (string & {});
/** `song` is what the recipe gives. `mix-<number>` is an invented palette, always the same one for the same number. */
export type PaletteName =
  | 'song' | 'dark' | 'neon' | 'pastel' | 'cyber'
  | 'aurora' | 'tropic' | 'prism' | 'nebula' | 'peacock' | 'peony' | 'dunhuang' | 'opal'
  | `mix-${number}` | (string & {});

export interface Group {
  parts: readonly PartId[];
  /** Seconds the level is averaged over. */
  window?: number;
}
export interface StateCue {
  /** Seconds. */
  at?: number;
  state: string;
  /** Seconds the change takes. */
  over?: number;
  with?: Record<string, number | readonly number[]>;
}
export interface RecipeInput {
  /** The name of the song this recipe is for, when that is not its own. */
  score?: string;
  /** A song without a low end or a lead gives that group an empty list. */
  groups: { low: Group; voice: Group; air?: Group };
  /** Which scene comes when. Every look except `cloth` needs it. */
  forms?: readonly { at: number; form: FormName; behind?: BackdropName }[];
  palette?: PaletteName;
  /** Six hex colours for each chapter: shadow, body and sky, sheen, key light, fill light, lamps and sun. */
  colors?: readonly (readonly string[])[];
  /** When the colours move on. */
  chapters?: readonly { at: number; over?: number }[];
  timeline?: readonly StateCue[];
  strings?: readonly StateCue[];
}
export interface Recipe extends RecipeInput {
  score: string;
}
/** Fills in what is left out, keeps the recipe in `recipes` under `name` and returns it. */
export function addSong(name: string, recipe: RecipeInput): Recipe;
/** A short piece of our own, to try the pictures with. It has notes and no sound. */
export function study(): { score: Score; recipe: Recipe };

export interface Scene {
  look?: LookName;
  /** `null` hands the figures back to the recipe. */
  form?: FormName | null;
  /** `null` clears the backdrop. */
  behind?: BackdropName | null;
  palette?: PaletteName;
}
export interface DrawOptions {
  width?: number;
  height?: number;
  /** Pixels for each CSS pixel. By default what the screen has, up to 2560 across. */
  ratio?: number;
  playing?: boolean;
  held?: ReadonlyMap<PartId, number>;
  focus?: number;
  focusAt?: number;
}
export interface Stage {
  readonly sound: Sound;
  readonly view: HTMLCanvasElement;
  readonly looks: string[];
  readonly forms: string[];
  /** The forms that can stand behind another. */
  readonly distances: string[];
  /** Changes are animated unless `instant` is true. Returns what is now on the stage. */
  set(next: Scene, instant?: boolean): Scene & { song: boolean };
  scene(): Scene & { song: boolean };
  /** Draw the song at a moment, in seconds. */
  draw(seconds: number, options?: DrawOptions): Tone;
  /** Keep up with a player. Returns a function that stops it. */
  follow(
    transport: { state(): { position: number; playing: boolean } },
    options?: { fps?: number } & DrawOptions,
  ): () => void;
  /** Light only these parts. `null` or an empty list brings them all back. */
  solo(ids: readonly PartId[] | null): void;
  /** True while a paused page still has to draw a change. */
  changing(): boolean;
  stringAt(x: number, y: number, seconds: number): PartId;
  destroy(): void;
}
/** Needs WebGL 2 and float textures, and throws when the browser has neither. */
export function createStage(box: HTMLElement, score: Score, recipe: Recipe): Stage;

// Everything below is for adding pieces of your own. See examples/visuals/README.md.

export interface Tone {
  colors: string[];
  ring: string[];
  sky: string[];
  sun: string[];
  rings: string[];
  ink: string[];
  rich: number;
  lens: Record<string, number>;
}
export interface Sound {
  score: Score;
  notes: Score['notes'][];
  /** One number for each part: 1 when it is lit, 0 when it is not. */
  weight: Float32Array;
  row(id: PartId): number;
  level(part: number, seconds: number): number;
  measured(part: number, seconds: number): number;
  group(ids: readonly PartId[], seconds: number, window: number): number;
  after(notes: readonly (readonly number[])[], seconds: number): number;
  place(part: number, note: readonly number[]): number | null;
  touch(part: number, seconds: number): { strike: number; pitch: number };
  nextSound(part: number, seconds: number): number | null;
  /** Where the song is as a whole. `Motion` carries the same three numbers. */
  story(seconds: number): { grown: number; full: number; ebb: number };
}
export function createSound(score: Score): Sound;
export interface Motion {
  sound: Sound;
  t: number;
  /** Width over height. */
  aspect: number;
  turn: number;
  flow: number;
  kick: number;
  lean: number;
  /** The rows of the lead parts, for `sound.notes` and `sound.level`. */
  voice: number[];
  /** How much of everything the song plays has sounded, 0 to 1. */
  grown: number;
  /** How much sounds around now, over four bars. The fullest moment of the song is 1. */
  full: number;
  /** 0 until the last full moment is over, then up to 1 at the end. */
  ebb: number;
}
/** What a form is given to move by at a moment of the song. */
export function motion(sound: Sound, recipe: Recipe, seconds: number, aspect?: number): Motion;
export interface FormPath {
  d: string;
  role: string;
  tier: 1 | 2 | 3;
  m?: readonly number[];
  o?: number;
  tint?: number;
  tube?: string;
  hide?: string;
  flat?: boolean;
  small?: boolean;
  fine?: boolean;
  matte?: boolean;
}
export interface Form {
  about: string;
  box: [width: number, height: number];
  fill: [width: number, height: number];
  at: number;
  ground: number;
  floats?: boolean;
  draw(motion: Motion): FormPath[];
  far?(motion: Motion): FormPath[];
}
export const forms: Record<string, Form>;
/** A place that fills the picture behind the figure. `src/visuals/scenes/_scene.js` explains what its GLSL has to write. */
export interface SceneSource {
  about: string;
  glsl: string;
  still?: string;
  night?: number;
  paint?: Partial<Record<LookName, string>>;
  /** Uniforms of its own, by name. */
  numbers?(motion: Motion): Record<string, number | ArrayLike<number>>;
  far?(motion: Motion): FormPath[];
}
export const scenes: Record<string, SceneSource>;
export const looks: Record<string, { about: string; label: string; detail: number; gl?: string; [key: string]: unknown }>;
export const palettes: Record<string, { about: string; [key: string]: unknown }>;
export const recipes: Record<string, Recipe>;
export const ingredients: Record<string, Record<string, unknown>>;
export const people: Record<string, (sway: number, strike: number) => string>;
export function palette(name: string): Record<string, unknown> | undefined;
export function tone(recipe: Recipe, palette: PaletteName, seconds: number): Tone;
export function mixTone(from: Tone, to: Tone, amount: number): Tone;
export function createLoom(canvas: HTMLCanvasElement, score: Score): {
  gl: WebGL2RenderingContext;
  sound: Sound;
  use(recipe: object): void;
  draw(seconds: number, width?: number, height?: number, extra?: Record<string, unknown>): void;
};
export function createFigureLayer(svg: SVGSVGElement): {
  raster(look: object, poses: unknown[], width: number, height: number): HTMLCanvasElement | undefined;
  /** What the WebGL picture has to know besides the outline. */
  numbers(look: object, frame: { poses: unknown[]; tone: Tone; flow?: number }): Record<string, number | number[]>;
  draw(look: object, frame: Record<string, unknown>): void;
};
export function recipeFor(recipe: Recipe, look: string): object | null;
export function resolve(states: object, timeline: readonly StateCue[], seconds: number): Record<string, number | number[]>;
export const color: Record<string, (...args: any[]) => any>;
export const figures: Record<string, any>;
export const lines: Record<string, (...args: any[]) => any>;
export const pen: Record<string, (...args: any[]) => any>;
