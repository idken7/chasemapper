export function normalizeServerUrl(input: string): string {
  return input.trim().replace(/\/+$/, '');
}

/** Why an address can't be used, or null. Blank is allowed: it means no server. */
export function serverUrlError(input: string): string | null {
  const url = normalizeServerUrl(input);
  if (!url) return null;
  if (!/^https?:/i.test(url)) return 'Start the address with http:// or https://';
  // A path would be read as part of the Socket.IO namespace, so only an origin works.
  if (!/^https?:\/\/(\[[\da-f:]+\]|[^\s/:?#@]+)(:\d{1,5})?$/i.test(url)) {
    return 'Use only a host and port, for example http://192.168.1.20:5001';
  }
  return null;
}
