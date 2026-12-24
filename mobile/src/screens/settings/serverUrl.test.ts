import { normalizeServerUrl, serverUrlError } from './serverUrl';

it('trims whitespace and trailing slashes', () => {
  expect(normalizeServerUrl(' http://127.0.0.1:5001// ')).toBe('http://127.0.0.1:5001');
});

describe('serverUrlError', () => {
  it.each(['', 'http://127.0.0.1:5001/', 'https://chase.example.com', 'http://[::1]:5001'])('accepts "%s"', (url) => {
    expect(serverUrlError(url)).toBeNull();
  });

  it('asks for a scheme', () => {
    expect(serverUrlError('192.168.1.20:5001')).toMatch(/Start the address/);
  });

  it.each(['http://', 'http://host/path', 'http://host:port', 'http://my host'])('rejects "%s"', (url) => {
    expect(serverUrlError(url)).toMatch(/host and port/);
  });
});
