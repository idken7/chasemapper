const { loadScript } = require('./helpers/loadScript');

global.$ = global.jQuery = require('jquery');
document.body.innerHTML =
  '<span id="aprsStatusDot"></span><input id="aprsCallInput"><button id="aprsAddBtn"></button>' +
  '<ul id="aprsList"></ul><div id="aprsCallsignModal"><b id="aprsCallsignSummaryLanding"></b></div>';

global.chase_config = { default_lat: 42, default_lon: -83, unitselection: 'metric', aprs_prediction_overrides: {} };
global.markPayloadRecovered = jest.fn();
loadScript('utils.js');
loadScript('aprs.js');

const packet = (callsign, extra) => ({
  callsign, position: [42.1, -83.1, 1000], vel_v: 5, speed: 10, packet_time: new Date().toISOString(), ...extra,
});
const row = (callsign) => $(`#aprsList li[data-callsign="${callsign}"]`);

beforeEach(() => {
  $('#aprsList').empty();
  chase_config.aprs_callsigns = ['one', 'TWO'];
  window.aprs_telemetry_cache = {};
  window.aprs_last_rx_ms = {};
  window.aprs_refresh_pending = {};
  window.balloon_positions = {};
  window.balloon_currently_following = 'none';
  window.balloon_currently_chased = 'none';
  window.initial_load_complete = false;
  window.pending_telemetry_updates = [];
  window.chase_car_position = { latest_data: [] };
  window.socket = { emit: jest.fn(), connected: true };
  window.setChaseTarget = jest.fn((cs) => { window.balloon_currently_chased = cs; });
  window.updateTelemReadoutCard = jest.fn();
  window.focusCesiumOnCallsign = jest.fn(() => true);
  window.hideBalloon = jest.fn();
  window.add_new_balloon = jest.fn();
  window.openModal = jest.fn();
  window.closeModal = jest.fn();
  syncAprsCallsigns([]);
});

test('a packet fills in its row and turns the status dot good', () => {
  updateAprsTelemetryRow(packet('one'));
  expect(row('ONE').find('.aprs-val-alt').text()).toBe('1,000 m');
  expect(row('ONE').find('.aprs-staleness-light').attr('data-staleness')).toBe('live');
  expect(row('TWO').find('.aprs-staleness-light').attr('data-staleness')).toBe('silent');
  expect($('#aprsStatusDot').hasClass('aprs-status-good')).toBe(true);
});

test('clicking a row follows it; following again from the button stops', () => {
  row('ONE').find('.aprs-collapsed-row').trigger('click');
  expect(balloon_currently_following).toBe('ONE');
  expect(row('ONE').hasClass('aprs-is-following')).toBe(true);
  expect(openModal).not.toHaveBeenCalled();

  row('ONE').find('.aprs-follow-btn').trigger('click');
  expect(balloon_currently_following).toBe('none');
  expect(balloon_currently_chased).toBe('none');
  expect(openModal).not.toHaveBeenCalled();
});

test('each action button runs its own action without opening the summary', () => {
  row('ONE').find('.aprs-refresh-btn').trigger('click');
  expect(socket.emit).toHaveBeenCalledWith('aprs_refresh_request', { callsign: 'ONE' });
  expect(row('ONE').find('.aprs-refresh-btn').attr('aria-busy')).toBe('true');
  updateAprsTelemetryRow(packet('ONE', { packet_time: new Date(Date.now() + 1000).toISOString() }));
  expect(row('ONE').find('.aprs-refresh-btn').attr('aria-busy')).toBeUndefined();
  expect(openModal).not.toHaveBeenCalled();

  row('ONE').find('.aprs-view-btn').trigger('click');
  expect(openModal).toHaveBeenCalledWith('aprsCallsignModal');
});

test('a callsign dropped from the config is forgotten, along with a chase to it', () => {
  balloon_currently_chased = 'TWO';
  balloon_positions.TWO = { latest_data: packet('TWO') };
  chase_config.aprs_callsigns = ['ONE'];
  syncAprsCallsigns(['ONE', 'TWO']);
  expect($('#aprsList li')).toHaveLength(1);
  expect(balloon_positions).not.toHaveProperty('TWO');
  expect(hideBalloon).toHaveBeenCalledWith('TWO');
  expect(setChaseTarget).toHaveBeenCalledWith('none');
});

test('adding a callsign with odd characters is safe', () => {
  $('#aprsCallInput').val(' n0"call ');
  $('#aprsAddBtn').trigger('click');
  expect(socket.emit).toHaveBeenCalledWith('aprs_callsign_add', { callsign: 'N0"CALL' });
  expect($('#aprsList li')).toHaveLength(3);
});

test('the summary uses the archived prediction, and copes with none', () => {
  expect(buildAprsSummary('ONE')).toMatchObject({ Packet: '—', Landing: '—', MaxAlt: '—' });
  balloon_positions.ONE = {
    latest_data: packet('ONE', { time_to_landing: '01:30' }), pred_path: [[1, 2, 3]], pred_marker: [42.2, -83.2, 0], burst_marker: null,
  };
  expect(buildAprsSummary('ONE')).toMatchObject({
    Landing: '42.20000, -83.20000', PredPoints: '1', PredAge: '—', ETA: '1m 30s', Burst: '—',
  });
});
