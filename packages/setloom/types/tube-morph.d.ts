/* SPDX-License-Identifier: AGPL-3.0-only */

export type TubePalette = Readonly<Record<string, readonly [string, string, string]>>;

export interface TubeStroke {
  d: string;
  c: string;
  w: number;
  l: number;
}

export interface MorphedTubeStroke {
  d: string;
  ink: readonly [string, string, string];
  w: number;
  l: number;
}

export type TubeMorphFn = (
  from: string,
  to: string,
  before: readonly TubeStroke[],
  after: readonly TubeStroke[],
  u: number,
  make: (key: string) => readonly TubeStroke[]
) => MorphedTubeStroke[];

export function tubeMorph(
  palette: TubePalette,
  bindings?: Readonly<Record<string, ReadonlyArray<readonly [string, string]>>>,
  guides?: Readonly<Record<string, readonly string[]>>
): TubeMorphFn;
