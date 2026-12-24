const { loadScript } = require('./helpers/loadScript');

global.$ = global.jQuery = require('jquery');
loadScript('utils.js');
loadScript('modals.js');
loadScript('tables.js');

beforeEach(() => {
  document.body.innerHTML = `
    <div id="recoveryModal" class="recovery-modal"><div class="recovery-modal-card" tabindex="-1">
      <h3 id="recoveryModalTitle"></h3>
      <div class="recovery-modal-body">
        <input id="customRecoveryTitle">
        <div id="recoveryPositionField"><input id="recoveryPosition" class="form-control"></div>
        <textarea id="customRecoveryMessage"></textarea>
        <input id="recoverySuccessful" type="checkbox" checked>
      </div>
      <div class="recovery-modal-footer" id="footer"></div>
    </div></div>`;
  window.chase_config = { habitat_call: 'ME', selected_profile: 'p', profiles: { p: { online_tracker: 'habitat' } } };
  window.balloon_positions = {};
  window.aprs_telemetry_cache = {};
  window.socket = { connected: true, emit: jest.fn() };
  window.showAppToast = jest.fn();
});

const isOpen = () => $('#recoveryModal').hasClass('is-open');

test('a balloon known only from its prediction has no position to report', () => {
  window.balloon_positions.A = { pred_marker: [42, -83] };
  markPayloadRecovered('A');
  expect(isOpen()).toBe(false);
  expect(showAppToast).toHaveBeenCalledWith('No position received from A yet.');
});

test('a report made while offline stays in the dialog instead of being lost', () => {
  window.balloon_positions.A = { latest_data: { position: [42, -83, 200] } };
  markPayloadRecovered('A');
  socket.connected = false;
  submitRecoveryModal();
  expect(socket.emit).not.toHaveBeenCalled();
  expect(isOpen()).toBe(true);
  expect($('.field-error').text()).toContain('Not connected');

  socket.connected = true;
  submitRecoveryModal();
  expect(socket.emit).toHaveBeenCalledWith('mark_recovered', expect.objectContaining({ payload_call: 'A', last_pos: [42, -83, 200] }));
  expect(isOpen()).toBe(false);
});
