const $ = require('jquery');
const { loadScript } = require('./helpers/loadScript');

let handlers;
let emitted;

beforeAll(() => {
  window.$ = window.jQuery = $;
  loadScript('car.js');
  loadScript('bearing_pages.js');
});

beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML =
    '<div id="bpNotice"><b id="bpNoticeTitle"></b><i id="bpNoticeDetail"></i><button id="bpShareBtn"></button></div>' +
    '<fieldset id="bpSendControls" disabled></fieldset>' +
    '<div id="bpStatus"><span id="bpStatusText"></span><span id="bpStatusAge"></span></div>';
  handlers = {};
  emitted = [];
  window.io = {
    connect: () => ({
      connected: true,
      on: (evt, fn) => { (handlers[evt] = handlers[evt] || []).push(fn); },
      off: (evt, fn) => { handlers[evt] = handlers[evt].filter((h) => h !== fn); },
      emit: (evt, data, ack) => emitted.push({ evt, data, ack }),
    }),
  };
  window.chasemapperSocketOptions = () => ({});
  window.registerSocketAuthHandler = () => {};
  window.isSecureContext = true;
  my_device_watch_id = 1;
  my_device_position_active = true;
  own_position_known = false;
  last_send = null;
  startBearingPage(() => {});
});

afterEach(() => jest.useRealTimers());

const fire = (evt, data) => handlers[evt].forEach((fn) => fn(data));
const carEvent = (extra) => ({ callsign: 'CAR', position: [42, -83, 0], heading: 10, ...extra });
const status = () => [$('#bpStatus').attr('data-state'), $('#bpStatusText').text()];

describe('getBearingBlocker', () => {
  test('waits until the server has echoed our own position', () => {
    expect(getBearingBlocker()).toBe('waiting');
    fire('telemetry_event', carEvent({ car_id: 'someone-else' }));
    expect(getBearingBlocker()).toBe('waiting');
    fire('telemetry_event', carEvent({ car_id: my_car_client_id }));
    expect(getBearingBlocker()).toBeNull();
    expect($('#bpSendControls').prop('disabled')).toBe(false);
  });

  test('reports sharing being off, and a lost connection ahead of it', () => {
    my_device_watch_id = null;
    expect(getBearingBlocker()).toBe('off');
    socket.connected = false;
    fire('disconnect');
    expect($('#bpNoticeTitle').text()).toBe('No connection to the server');
    expect($('#bpShareBtn').prop('hidden')).toBe(true);
  });
});

describe('sendBearing', () => {
  const lastAck = () => emitted[emitted.length - 1].ack;

  test('says sent only once the server acknowledges', () => {
    sendBearing({ bearing_type: 'absolute', bearing: 42 }, '042°');
    expect(emitted[emitted.length - 1].data).toMatchObject({
      type: 'BEARING', bearing: 42, client_id: my_car_client_id,
    });
    expect(status()).toEqual(['sending', 'Sending 042°…']);
    lastAck()();
    expect(status()).toEqual(['sent', 'Sent 042°']);
  });

  test('a rejection is not overwritten by its acknowledgement', () => {
    sendBearing({ bearing: 90 }, "3 o'clock");
    fire('bearing_rejected', { reason: 'no_known_position' });
    lastAck()();
    expect(status()[0]).toBe('rejected');
  });

  test('no reply is reported as a failure', () => {
    sendBearing({ bearing: 90 }, "3 o'clock");
    jest.advanceTimersByTime(BEARING_ACK_TIMEOUT_MS);
    expect(status()[0]).toBe('failed');
  });

  test('a late reply to an earlier send leaves the newer one alone', () => {
    sendBearing({ bearing: 90 }, "3 o'clock");
    const firstAck = lastAck();
    sendBearing({ bearing: 120 }, "4 o'clock");
    firstAck();
    expect(status()).toEqual(['sending', "Sending 4 o'clock…"]);
  });
});
