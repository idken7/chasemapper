import type { ConnectionStatus } from '../store/connectionStore';

export interface ConnectionSummary {
  label: string;
  tone: 'ok' | 'pending' | 'problem';
  /** What to do about it, or null when there is nothing to do. */
  help: string | null;
}

/** Socket.IO doesn't retry after the server refuses a key, so this needs the user. */
export const isKeyRefused = (status: ConnectionStatus, lastError: string | null) =>
  status === 'error' && !!lastError?.includes('unauthorized');

/** Says in words where the server connection stands. */
export function summarizeConnection(
  serverUrl: string,
  status: ConnectionStatus,
  lastError: string | null
): ConnectionSummary {
  if (!serverUrl) {
    return { label: 'No server set', tone: 'pending', help: 'Enter the address of your ChaseMapper server.' };
  }
  if (status === 'connected') return { label: 'Connected', tone: 'ok', help: null };
  if (status === 'connecting') return { label: 'Connecting…', tone: 'pending', help: null };
  if (isKeyRefused(status, lastError)) {
    return { label: 'API key refused', tone: 'problem', help: 'Check the API key with whoever runs the server.' };
  }
  // The remaining states alternate while Socket.IO retries; one wording keeps them from flickering.
  return {
    label: 'Not connected',
    tone: 'problem',
    help: 'Still retrying. Check the address, and that this phone can reach the server’s network.',
  };
}
