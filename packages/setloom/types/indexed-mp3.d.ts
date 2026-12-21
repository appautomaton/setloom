/* SPDX-License-Identifier: AGPL-3.0-only */
import type { Session, Transport } from './transport.js';

export type Mp3IndexEntry = readonly [firstAudioPacketByte: number, encoderDelaySeconds: number];
export type Mp3Indices = Readonly<Record<string, Mp3IndexEntry>>;

export function makePlayer(
  media: HTMLMediaElement,
  session: Session,
  indices?: Mp3Indices
): Transport;
