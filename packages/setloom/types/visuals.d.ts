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
  /** The moves of its MIDI controllers, by number. 74 is usually the filter, 1 the wheel and 11 the expression. */
  controls?: Record<number, readonly (readonly [second: number, value: number])[]>;
  /** What it sings, syllable by syllable. */
  words?: readonly (readonly [second: number, text: string])[];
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
  /** By the id of the part and the number of the controller, as second, value, second, value. Read it with `sound.control`. */
  controls?: Record<string, Record<string, number[]>>;
  words?: [second: number, text: string, part: PartId][];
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

/**
 * A MIDI file, ready for `makeScore`. One part for each track that plays, or for each channel when there is only one track.
 * A track with controllers or words and no notes comes last, with an empty list of notes.
 */
export function readMidi(data: ArrayBuffer | Uint8Array): {
  title: string;
  bpm: number;
  parts: { name: string; group: string; notes: Note[]; controls?: Record<string, [second: number, value: number][]>; words?: [second: number, text: string][] }[];
};
/** For a `song.js` in several files: runs these right after it. The addresses count from that script. Not for modules. */
export function include(...files: string[]): void;
/** Where the music changes, by comparing the four bars on either side of every fourth bar line. */
export function changes(score: Score): { bar: number; at: number; enter: string[]; leave: string[]; size: number }[];
/**
 * A first recipe for `addSong`, guessed from the parts and from where the music changes. With `shuffle` every scene gets
 * another figure, look and palette by chance, never two of one kin in a row, and the same number always gives the same ones.
 */
export function draftRecipe(score: Score, options?: { shuffle?: number }): RecipeInput;

export type LookName =
  | 'cloth' | 'silk' | 'neon' | 'ink'
  | 'block' | 'block-rays' | 'block-stripes'
  | 'sketch' | 'sketch-lines' | 'sketch-dots'
  | 'glass' | 'glass-scales' | 'glass-lattice'
  | (string & {});
export type FormName =
  | 'city' | 'jellyfish' | 'palms' | 'piano' | 'rooms' | 'salon' | 'tree'
  | 'whale' | 'sperm-whale' | 'orca' | 'narwhal' | 'whale-leap' | 'whale-tail'
  | 'coupe' | 'convertible' | 'bubble'
  | 'flamingo' | 'crane' | 'peacock'
  | 'hotel' | 'tower' | 'cinema'
  | (string & {});
export type BackdropName = 'mountains' | 'sea' | 'stars' | 'street' | 'city' | 'palms' | (string & {});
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
/** How a scene is framed. A form brings three of its own in `forms.<name>.shots`: as it was drawn, close, and small under a large sun. */
export interface Shot {
  /** 1 is as large as the form was drawn. Two sizes travel from one to the other while the scene lasts. */
  size?: number | readonly [from: number, to: number];
  /** Its place across the frame, 0 at the left edge and 1 at the right. Two places travel as well. */
  x?: number | readonly [from: number, to: number];
  /** The sun, or the moon in a night scene: its place across the frame, its size with 1 as usual, and how high it hangs above its usual place, as a share of the frame. */
  sun?: { at?: number; size?: number; high?: number };
}
export interface SceneCue {
  /** Seconds. */
  at: number;
  form: FormName;
  behind?: BackdropName;
  /** How it is framed, as the form was drawn when left out. */
  shot?: Shot;
  /** The look from here on, until another scene brings one. It changes at once. */
  look?: LookName;
  /** The colours from here on, until another scene brings some. `song` is the recipe's own. */
  palette?: PaletteName;
  /** Seconds the change takes, 1.6 by default. 0 is a cut. */
  over?: number;
}
export interface RecipeInput {
  /** The name of the song this recipe is for, when that is not its own. */
  score?: string;
  /** A song without a low end or a lead gives that group an empty list. */
  groups: {
    /** What the picture feels as the beat, best the kick drum alone. */
    low: Group;
    /** Who carries the tune. */
    voice: Group;
    /** What hangs in the background, such as pads. Mist and glow follow it, or the voice when it is left out. */
    air?: Group;
  };
  /** What a stage starts with. `cloth` when left out. */
  look?: LookName;
  /** Which scene comes when. Every look except `cloth` needs it. */
  forms?: readonly SceneCue[];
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
  /** `null` hands the look back to the recipe. */
  look?: LookName | null;
  /** `null` hands the figures back to the recipe. */
  form?: FormName | null;
  /** `null` clears the backdrop. */
  behind?: BackdropName | null;
  /** Stays as long as the form does. */
  shot?: Shot;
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
  set(next: Scene, instant?: boolean): Scene & { song: boolean; songLook: boolean };
  /** What is on the stage. `song` and `songLook` say whether the recipe chooses the figure and the look. */
  scene(): Scene & { song: boolean; songLook: boolean };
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

// Everything below is for adding pieces of your own. See guides/visuals.md.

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
  /** Where a MIDI controller of a part stands, 0 to 1, or null when it never moves. */
  control(id: PartId, number: number, seconds: number): number | null;
  /** All the words of the song in order, each with the id of the part that sings it. */
  words: [second: number, text: string, part: PartId][];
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
  /** Where the sun stands above the middle of the horizon and its radius, in half frame heights. */
  sun: [x: number, y: number, radius: number];
  /** How the shot frames the form at this moment. Only `draw` and `far` get it. */
  frame?: { size: number; x?: number };
  /** Bars since the song began. */
  bars: number;
  /** Twice `bars`. */
  turn: number;
  /** A quarter of `bars`. */
  flow: number;
  /** How hard the low group sounds, 0 to 1. */
  kick: number;
  /** How strongly the lead group sounds, -1 to 1. */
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
  /** An SVG path in the form's own units. The ground is `ground`, up is negative and x = 0 stands at `at`. */
  d: string;
  /** What it is, from `roles`. */
  role: string;
  /** 1 essential, 2 structural, 3 fine. Looks that carry little detail leave out the higher ones. */
  tier: 1 | 2 | 3;
  /** A transform, [a, b, c, d, e, f] as in SVG. */
  m?: readonly number[];
  /** Opacity. */
  o?: number;
  /** Its place on the palette's ring of hues, 0 to 1. */
  tint?: number;
  /** The same shape as one bent glass tube, for neon. An empty string leaves it out there. */
  tube?: string;
  /** An outline in front of it, inside which a pencil line is left out. */
  hide?: string;
  /** It lies on another shape and never hides it. */
  flat?: boolean;
  /** Too small to be outlined. */
  small?: boolean;
  /** A contour drawn with the thin pen. */
  fine?: boolean;
  /** An accent that gives no light. */
  matte?: boolean;
}
export interface Form {
  about: string;
  /** The form it is another kind of, such as `whale` for `orca`. A shuffle deals relatives as one card. */
  kin?: string;
  /** Width and height of the drawing above the ground, in its own units. */
  box: [width: number, height: number];
  /** The share of the frame it may take, across and above the horizon. */
  fill: [width: number, height: number];
  /** Where x = 0 stands, from 0 at the left edge to 1 at the right. */
  at: number;
  /** The y of the ground, normally 0. */
  ground: number;
  /** Its parts hang on the body instead of standing on the ground. */
  floats?: boolean;
  /** For a form that hovers: the height of its middle, which stays where it is when a shot comes closer. */
  middle?: number;
  /** The ways it can be framed: as it was drawn, close, and small under a large sun. */
  shots?: readonly Shot[];
  draw(motion: Motion): FormPath[];
  far?(motion: Motion): FormPath[];
}
export const forms: Record<string, Form>;
/** Every role a path can have, with one line about each. */
export const roles: Record<string, string>;
/** What a look makes of a role: 'filled', 'line', 'bare' for a shape left as paper, some of them together, or '' for nothing. */
export function painted(look: string, role: string): string;
/** A place that fills the picture behind the figure. `src/visuals/scenes/_scene.js` explains what its GLSL has to write. */
export interface SceneSource {
  about: string;
  /** `main` writes `o = vec4(light, cover, glow, deep)` for each pixel. */
  glsl: string;
  /** A pass that never changes, drawn once for each window size and read as `<name>Still`. */
  still?: string;
  /** 1 turns the sun into the moon, which the scene then draws itself. */
  night?: number;
  /** It fills the whole frame and paints what lies below the horizon too. */
  floor?: boolean;
  /** How high above the horizon its water begins, for a look that lays the water itself, as glass does. */
  shore?: number;
  /** A GLSL function of its own for a look: `cut` for silk, `lit` for neon, `poster` for block, `ink`, `print` for sketch, and `leaded` for glass. */
  paint?: Partial<Record<'cut' | 'lit' | 'poster' | 'ink' | 'print' | 'leaded', string>>;
  /** Uniforms of its own, by name. */
  numbers?(motion: Motion): Record<string, number | ArrayLike<number>>;
  far?(motion: Motion): FormPath[];
}
export const scenes: Record<string, SceneSource>;
/** `kin` names the look that this one is another manner of. */
export const looks: Record<string, { about: string; kin?: string; label: string; detail: number; gl?: string; [key: string]: unknown }>;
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
  /** Has the shaders for a recipe compiled while the picture goes on. */
  prepare(recipe: object, numbers: Record<string, unknown>): void;
  /** Has one of them draw a point out of sight, so that its first picture is on time. Returns true while others wait. */
  warm(): boolean;
  draw(seconds: number, width?: number, height?: number, extra?: Record<string, unknown>): void;
};
export function createFigureLayer(svg: SVGSVGElement): {
  raster(look: object, poses: unknown[], width: number, height: number, tone?: Tone, flow?: number): HTMLCanvasElement | undefined;
  /** What the WebGL picture has to know besides the outline. */
  numbers(look: object, frame: { poses: unknown[]; tone: Tone; flow?: number }): Record<string, number | number[]>;
  draw(look: object, frame: Record<string, unknown>): void;
};
export function recipeFor(recipe: Recipe, look: string): object | null;
export function resolve(states: object, timeline: readonly StateCue[], seconds: number): Record<string, number | number[]>;
export const color: Record<string, (...args: any[]) => any>;
export const figures: Record<string, any>;
export const lines: Record<string, (...args: any[]) => any>;
type Point = [x: number, y: number];
/** Helpers for drawing. The first group returns SVG path data. */
export const pen: {
  circle(x: number, y: number, r: number, ry?: number): string;
  box(x: number, y: number, width: number, height: number): string;
  /** A limb from one point to another, round at both ends, `r` thick at the first and `q` at the second. */
  bar(x: number, y: number, u: number, v: number, r: number, q?: number): string;
  /** A smooth stroke through points. */
  through(points: Point[], closed?: boolean, start?: string): string;
  /** A shape that is smooth all the way round. */
  blob(points: Point[]): string;
  /** A smooth shape with one straight side, from the last point to the first. */
  bust(points: Point[]): string;
  /** A shape with straight sides. */
  cut(points: Point[]): string;
  /** A brush stroke through points, as wide at each one as `widths` says. */
  ribbon(points: Point[], widths: number[]): string;
  /** A leaf from its stem, `long` and `wide`, at `angle`. `bend` curls the tip over. */
  leaf(x: number, y: number, angle: number, long: number, wide: number, bend?: number): string;
  /** An `m` that turns a path by `angle` about a point and scales it. */
  about(x: number, y: number, angle: number, scale?: number): [number, number, number, number, number, number];
  /** A number between 0 and 1 that is always the same for the same `i`. */
  rand(i: number): number;
  /** 0 before `a`, 1 after `b`, and smooth between them. */
  ease(a: number, b: number, x: number): number;
  /** How present a part is around `t`, smooth over a few seconds. */
  present(sound: Sound, part: number, t: number, before?: number, after?: number): number;
  /** A number as short text, with one decimal. */
  n(value: number): string;
};
