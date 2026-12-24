import { summarizeConnection } from './connectionSummary';

const URL = 'http://127.0.0.1:5001';

it('asks for a server before reporting on one', () => {
  expect(summarizeConnection('', 'disconnected', null).label).toBe('No server set');
});

it('explains a refused API key', () => {
  expect(summarizeConnection(URL, 'error', 'unauthorized').label).toBe('API key refused');
});

it('reads the same through every step of a retry', () => {
  const summaries = (['disconnected', 'reconnecting', 'error'] as const).map((status) =>
    summarizeConnection(URL, status, 'websocket error')
  );
  expect(new Set(summaries.map((s) => s.label))).toEqual(new Set(['Not connected']));
});
