import { deleteRoute, postRoute } from './client';
import { CIRCUIT_BREAKER_FAILURE_THRESHOLD } from './constants';

const request = { start_lat: 42, start_lon: -83, end_lat: 43, end_lon: -20, client_id: 'phone' };
const reply = (status: number, body: object) =>
  ({ ok: status < 400, status, headers: new Headers(), json: async () => body }) as Response;

const fetchMock = jest.spyOn(globalThis, 'fetch');

beforeEach(() => fetchMock.mockReset());

it('reports "no road" without retrying, and never pauses routing because of it', async () => {
  fetchMock.mockResolvedValue(reply(422, { error: 'no road route to that point' }));
  const attempts = CIRCUIT_BREAKER_FAILURE_THRESHOLD + 1;
  for (let i = 0; i < attempts; i++) {
    await expect(postRoute('http://server', null, request)).rejects.toMatchObject({ status: 422 });
  }
  expect(fetchMock).toHaveBeenCalledTimes(attempts);

  fetchMock.mockResolvedValue(reply(200, { alternatives: [] }));
  await expect(postRoute('http://server', null, request)).resolves.toEqual({ alternatives: [] });
});

it('names the client whose route is deleted', async () => {
  fetchMock.mockResolvedValue(reply(200, { status: 'ok' }));
  await deleteRoute('http://server', 'key', 'a b&c');
  expect(fetchMock).toHaveBeenCalledWith(
    'http://server/api/route?client_id=a%20b%26c',
    expect.objectContaining({ method: 'DELETE', headers: expect.objectContaining({ 'X-API-Key': 'key' }) })
  );
});
