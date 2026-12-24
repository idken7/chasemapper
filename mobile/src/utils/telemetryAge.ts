import type { PayloadTelem } from '../api/types';

const LIVE_WITHIN_S = 60;

// Measured from when the payload sent the packet, as on the web. `server_time` is when
// the server ingested it, which makes a months-old beacon look new after a restart.
export function packetAgeS(telem: PayloadTelem, nowMs: number): number {
  const sentMs = Date.parse(telem.packet_time);
  return Math.max(0, nowMs / 1000 - (Number.isNaN(sentMs) ? telem.server_time : sentMs / 1000));
}

export function isLive(ageS: number): boolean {
  return ageS <= LIVE_WITHIN_S;
}

/** One rounded-down unit: "45s", "12m", "47h", then days from 48 hours. */
export function formatAge(ageS: number): string {
  if (ageS < 60) return `${Math.floor(ageS)}s`;
  if (ageS < 3600) return `${Math.floor(ageS / 60)}m`;
  if (ageS < 48 * 3600) return `${Math.floor(ageS / 3600)}h`;
  return `${Math.floor(ageS / 86400)}d`;
}
