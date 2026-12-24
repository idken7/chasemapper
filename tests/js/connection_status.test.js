const { loadScript } = require('./helpers/loadScript');

loadScript('connection_status.js');

// Minimal Socket.IO client stand-in: records handlers so tests can fire them.
function fakeSocket(connected) {
  const handlers = {};
  const ioHandlers = {};
  return {
    connected: !!connected,
    on: (evt, fn) => { handlers[evt] = fn; },
    io: { on: (evt, fn) => { ioHandlers[evt] = fn; } },
    fire: (evt, arg) => handlers[evt](arg),
    fireIo: (evt, arg) => ioHandlers[evt](arg),
  };
}

beforeEach(() => {
  document.body.innerHTML =
    '<span id="serverStatusLabel" class="server-status-connecting">Connecting</span>' +
    '<span id="chaserCountLabel">3 connected</span>' +
    '<div id="connectionNotice" hidden></div>';
});

const label = () => document.getElementById('serverStatusLabel');
const count = () => document.getElementById('chaserCountLabel');
const notice = () => document.getElementById('connectionNotice');

describe('updateServerConnectionDisplay', () => {
  test('Live only while connected, and keeps the connected count', () => {
    updateServerConnectionDisplay('live');
    expect(label().textContent).toBe('Live');
    expect(label().classList.contains('server-status-live')).toBe(true);
    expect(label().classList.contains('server-status-connecting')).toBe(false);
    expect(count().textContent).toBe('3 connected');
  });

  test('offline replaces Live and blanks the stale count', () => {
    updateServerConnectionDisplay('offline');
    expect(label().textContent).toBe('Offline');
    expect(label().classList.contains('server-status-offline')).toBe(true);
    expect(count().textContent).toBe('');
  });

  test('the map notice stays up through retries and clears once live', () => {
    updateServerConnectionDisplay('offline');
    updateServerConnectionDisplay('connecting');
    expect(notice().hidden).toBe(false);
    expect(notice().textContent).toContain('Not connected');
    updateServerConnectionDisplay('live');
    expect(notice().hidden).toBe(true);
  });

  test('ignores unknown states', () => {
    updateServerConnectionDisplay('bogus');
    expect(label().textContent).toBe('Connecting');
  });
});

describe('registerSocketStatusHandlers', () => {
  test('follows connect, disconnect and reconnect attempts', () => {
    const sock = fakeSocket(false);
    registerSocketStatusHandlers(sock);
    sock.fire('connect');
    expect(label().textContent).toBe('Live');
    sock.fire('disconnect');
    expect(label().textContent).toBe('Offline');
    sock.fireIo('reconnect_attempt', 1);
    expect(label().textContent).toBe('Connecting');
  });

  test('a refused connection shows Key needed; other errors show Offline', () => {
    const sock = fakeSocket(false);
    registerSocketStatusHandlers(sock);
    sock.fire('connect_error', new Error('unauthorized'));
    expect(label().textContent).toBe('Key needed');
    sock.fire('connect_error', new Error('xhr poll error'));
    expect(label().textContent).toBe('Offline');
  });

  test('an already-connected socket shows Live straight away', () => {
    registerSocketStatusHandlers(fakeSocket(true));
    expect(label().textContent).toBe('Live');
  });
});
