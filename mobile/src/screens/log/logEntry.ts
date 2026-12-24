export type Level = 'debug' | 'info' | 'warn' | 'error';

// Same buckets as the web app's normalizeLogLevel (templates/index.html).
export function normalizeLevel(level: string | undefined): Level {
  const upper = (level ?? '').toUpperCase();
  if (upper.includes('ERR')) return 'error';
  if (upper.includes('WARN')) return 'warn';
  if (upper.includes('DEBUG')) return 'debug';
  return 'info';
}

export function formatLogTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toTimeString().slice(0, 8);
}

/** Splits "Tawhiri params: lat=1 lon=2" so the key=value tail can be shown quietly. */
export function splitParams(msg: string): { text: string; params: string | null } {
  const match = /^(.*?):?\s+(\w+=\S+\s+\w+=.*)$/s.exec(msg);
  return match ? { text: match[1], params: match[2] } : { text: msg, params: null };
}
