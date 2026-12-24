import os
import sys
import time
import threading
import requests
import socket
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]

# Generous on purpose: CI runners have no GPU, so Cesium renders the globe in
# software and can keep the page's main thread busy for seconds at a time.
# Locally these waits return almost immediately.
UI_TIMEOUT_MS = 15000
sys.path.insert(0, str(ROOT))

import horusmapper


def run_server_in_thread(cfg_path=None):
    # Ensure testing mode enabled
    os.environ['CHASEMAPPER_TESTING'] = '1'
    if cfg_path is None:
        cfg_path = str(ROOT / 'horusmapper.cfg.example')

    # Initialise services but do not block - start socketio in a background thread.
    # During tests we disable background listeners (serial/APRS/etc.) to avoid
    # hardware access and port conflicts.
    horusmapper.start_services(cfg_path, start_listeners_flag=False, start_predictor_flag=False)

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]

    horusmapper.chasemapper_config['flask_port'] = port
    # Bind to loopback, not the example config's 0.0.0.0: binding to 0.0.0.0
    # makes Werkzeug do a reverse DNS lookup (socket.getfqdn) before it starts
    # listening, which can take 30s+ on some machines and made this test time
    # out before the server was up.
    horusmapper.chasemapper_config['flask_host'] = '127.0.0.1'

    app, socketio = horusmapper.create_app()

    def _serve():
        socketio.run(app, host='127.0.0.1', port=port, allow_unsafe_werkzeug=True)

    t = threading.Thread(target=_serve, daemon=True)
    t.start()
    return t


def wait_for_server(url, timeout_s=20.0):
    """Poll `url` until it answers 200, or fail the test after `timeout_s`."""
    deadline = time.monotonic() + timeout_s
    last_error = None
    while time.monotonic() < deadline:
        try:
            r = requests.get(url, timeout=1.0)
            if r.status_code == 200:
                return
            last_error = 'HTTP %d' % r.status_code
        except requests.RequestException as e:
            last_error = e
        time.sleep(0.2)
    raise AssertionError('Test server at %s did not come up within %.0fs (last error: %s)' % (url, timeout_s, last_error))


def test_aprs_add_remove_flow():
    # Start server in testing mode (in-process)
    run_server_in_thread()
    try:
        config = horusmapper.chasemapper_config
        assert config is not None

        config['pred_model'] = 'GFS'
        config['pred_model_time'] = '01/02/2024, 03:04:05 UTC'
        url = 'http://127.0.0.1:%d/' % config['flask_port']
        wait_for_server(url)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page()
            page.goto(url)

            # Regression: on load the camera must fly to the home position, not
            # get stuck at Cesium's whole-globe default (a competing 2D/3D
            # restore flight once left it ~12,000 km up, looking into space).
            # Check where it settles, not just that it passed below the
            # threshold - the bug dipped in and then flew back out.
            page.wait_for_function("() => !!(window.getCesiumViewer && window.getCesiumViewer())", timeout=UI_TIMEOUT_MS)
            camera_height = lambda: page.evaluate("() => window.getCesiumViewer().camera.positionCartographic.height")
            deadline = time.time() + UI_TIMEOUT_MS / 1000.0
            last = None
            while time.time() < deadline:
                time.sleep(1.0)
                current = camera_height()
                if last is not None and abs(current - last) < 1.0:
                    break  # camera has stopped moving
                last = current
            assert camera_height() < 200000, 'camera settled %.0f km up, not near home' % (camera_height() / 1000.0)

            # Open APRS panel
            page.click('#topbarAprsBtn')

            # Add a test callsign
            page.fill('[data-test="aprs-input"]', 'TEST1')
            page.click('[data-test="aprs-add-btn"]')

            # Wait for the list item to appear
            page.wait_for_selector('[data-test="aprs-item-TEST1"]', timeout=UI_TIMEOUT_MS)

            # Recheck layout at a narrow width to catch button overflow regressions.
            page.set_viewport_size({"width": 360, "height": 900})
            assert page.evaluate("""
                () => {
                    const item = document.querySelector('[data-test="aprs-item-TEST1"]');
                    const actions = item && item.querySelector('.aprs-actions');
                    if (!item || !actions) {
                        return false;
                    }
                    return actions.scrollWidth <= actions.clientWidth && item.scrollWidth <= item.clientWidth;
                }
            """) is True

            # Restore a desktop-width viewport: below 720px the topbar (and the
            # #topbarAprsBtn/#topbarSettingsBtn buttons used throughout the rest
            # of this test) is hidden entirely in favour of a bottom tab bar
            # (see the mobile-tab-bar breakpoint in chasemapper.css).
            page.set_viewport_size({"width": 1280, "height": 900})

            # The prediction cadence setting should be visible in the menuDock settings panel.
            assert page.locator('#predUpdateRate').count() == 1
            assert page.locator('#predUpdateRate').input_value() == '15'
            assert page.locator('#predictorModelValue').count() == 1
            assert (page.locator('#predictorModelValue').text_content() or '').strip() == 'GFS'
            assert (page.locator('#predictorModelTimeValue').text_content() or '').strip() == '01/02/2024, 03:04:05 UTC'

            # Cesium (3D) is now the map engine unconditionally from page load
            # (the topbar redesign removed the old floating 2D/Leaflet<->3D/Cesium
            # toggle button in favour of always-on Cesium; only the camera *angle*
            # within Cesium - Settings > Mapping > Camera Angle - is still a
            # user toggle, checked further down via #cameraAngleGroup).
            assert page.locator('#map').evaluate("el => el.classList.contains('map-3d-view')") is True

            # The settings panel should remain readable in light mode and the
            # current-location UI should update the Cesium home marker. The
            # app defaults to dark mode, so force light mode here - that's
            # what this check is actually about.
            page.evaluate("document.body.classList.remove('dark-theme')")
            page.click('#topbarSettingsBtn')
            page.wait_for_selector('#otherSection:visible', timeout=UI_TIMEOUT_MS)
            assert page.locator('#settingsPanel .settings-group h4').first.evaluate("el => getComputedStyle(el).color") != 'rgb(255, 255, 255)'
            assert page.locator('#settingsPanel .settings-group').first.evaluate("el => getComputedStyle(el).borderTopColor") != 'rgba(255, 255, 255, 0.12)'
            page.fill('#currentLat', '40.12345')
            page.fill('#currentLon', '-74.54321')
            page.click('#applyLocation')
            home_position = page.evaluate("""
                () => {
                    const viewer = window.getCesiumViewer && window.getCesiumViewer();
                    const entity = viewer && viewer.entities.getById('HOME:station');
                    if (!entity || !entity.position) {
                        return null;
                    }
                    const cartesian = entity.position.getValue(Cesium.JulianDate.now());
                    const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
                    return {
                        lat: Cesium.Math.toDegrees(cartographic.latitude),
                        lon: Cesium.Math.toDegrees(cartographic.longitude),
                        labelShown: !!(entity.label && entity.label.show && entity.label.show.getValue(Cesium.JulianDate.now())),
                        hasPoint: !!entity.point,
                        hasBillboard: !!entity.billboard
                    };
                }
            """)
            assert home_position is not None
            assert abs(home_position['lat'] - 40.12345) < 0.01
            assert abs(home_position['lon'] - -74.54321) < 0.01
            # The home marker is a native Cesium point graphic (a plain blue dot,
            # no text label) - see syncHomeEntity() in cesium-map.js. It used to be
            # a billboard with a hand-drawn canvas image, sized in a way that
            # squashed the circle into an oval; the point graphic can't have that
            # class of bug since it has no width/height to mismatch.
            assert home_position['labelShown'] is False
            assert home_position['hasPoint'] is True
            assert home_position['hasBillboard'] is False

            # Settings panel is open here (from the light-mode check above), so
            # the Camera Angle control (Settings > Mapping) is visible - toggle
            # it and back to confirm it flips the active button and moves the
            # camera, without affecting the (always-on) Cesium map container.
            camera_pitch = "Cesium.Math.toDegrees(window.getCesiumViewer().camera.pitch)"
            angle_btn = lambda mode: page.locator('#cameraAngleGroup .button-select-btn[data-value="%s"]' % mode)
            angle_active = lambda mode: angle_btn(mode).evaluate("el => el.classList.contains('is-active')")
            angle_btn('2d').click()
            assert angle_active('2d') is True
            page.wait_for_function("() => %s < -89" % camera_pitch, timeout=UI_TIMEOUT_MS)
            angle_btn('3d').click()
            assert angle_active('3d') is True
            page.wait_for_function("() => Math.abs(%s + 35) < 1" % camera_pitch, timeout=UI_TIMEOUT_MS)
            assert page.locator('#map').evaluate("el => el.classList.contains('map-3d-view')") is True

            # Regression: refreshing an existing APRS balloon entry without prediction
            # data must not drop the prior prediction layer.
            page.evaluate("""
                () => {
                    const callsign = 'TEST1';
                    const baseData = {
                        telem: {
                            callsign,
                            position: [42.0, -83.0, 1000],
                            vel_v: 5.0,
                            speed: 10.0,
                            max_alt: 1000,
                            short_time: '12:00:00',
                            packet_time: new Date().toISOString(),
                            server_time: Date.now() / 1000
                        },
                        path: [[42.0, -83.0, 1000]],
                        pred_path: [[42.0, -83.0, 1000], [43.0, -84.0, 0]],
                        pred_landing: [43.0, -84.0, 0],
                        burst: [],
                        abort_path: [],
                        abort_landing: []
                    };

                    add_new_balloon(baseData);
                    window.__aprsPredictionLayer = balloon_positions[callsign].pred_path;
                    window.__aprsPredictionLatLngCount = balloon_positions[callsign].pred_path.length;

                    add_new_balloon({
                        telem: Object.assign({}, baseData.telem, {position: [42.1, -83.1, 1100]}),
                        path: [[42.1, -83.1, 1100]],
                        pred_path: [],
                        pred_landing: [],
                        burst: [],
                        abort_path: [],
                        abort_landing: []
                    });

                    window.__aprsPredictionLayerPreserved = balloon_positions[callsign].pred_path === window.__aprsPredictionLayer;
                    const viewer = window.getCesiumViewer && window.getCesiumViewer();
                    const predictionEntity = viewer && viewer.entities.getById(callsign + ':prediction');
                    window.__aprsPredictionLayerStillVisible = !!(predictionEntity && predictionEntity.show);
                    window.__aprsPredictionLatLngCountAfter = balloon_positions[callsign].pred_path.length;
                }
            """)
            # Open the per-callsign summary view and verify enriched fields are shown.
            # Use a JS click to avoid Playwright visibility timing flakiness
            page.locator('[data-test="aprs-view-TEST1"]').evaluate("el => el.click()")
            page.wait_for_selector('#aprsCallsignModal.is-open', timeout=UI_TIMEOUT_MS)
            assert page.locator('#aprsCallsignModalTitle').text_content() == 'Callsign summary: TEST1'
            assert page.locator('#aprsCallsignModal .aprs-summary-section').first.evaluate("el => getComputedStyle(el).borderTopColor") != 'rgba(255, 255, 255, 0.06)'
            assert page.locator('#aprsCallsignModal .aprs-summary-section h4').first.evaluate("el => getComputedStyle(el).color") != 'rgb(255, 255, 255)'
            assert '43.00000, -84.00000' in (page.locator('#aprsCallsignSummaryLanding').text_content() or '')
            assert (page.locator('#aprsCallsignSummaryPredPoints').text_content() or '').strip() == '2'
            pred_age_text = (page.locator('#aprsCallsignSummaryPredAge').text_content() or '').strip()
            assert pred_age_text == '—' or pred_age_text.endswith('s')
            # Use JS click to avoid pointer interception by floating UI elements
            page.locator('#aprsCallsignModal .recovery-modal-footer .btn.btn-secondary').evaluate("el => el.click()")
            page.wait_for_selector('#aprsCallsignModal', state='hidden', timeout=UI_TIMEOUT_MS)

            assert page.evaluate("window.__aprsPredictionLayerPreserved") is True
            assert page.evaluate("window.__aprsPredictionLayerStillVisible") is True
            assert page.evaluate("window.__aprsPredictionLatLngCount") == page.evaluate("window.__aprsPredictionLatLngCountAfter")

            # Open per-callsign prediction settings.
            # Use JS click to avoid visibility/timing flakiness
            page.locator('[data-test="aprs-settings-TEST1"]').evaluate("el => el.click()")
            page.wait_for_selector('#aprsPredictionModal.is-open', timeout=UI_TIMEOUT_MS)
            assert page.locator('#aprsPredictionModalTitle').text_content() == 'Prediction settings for TEST1'

            # Change the settings and save them.
            page.fill('#aprsPredictionBurstAlt', '29000')
            page.fill('#aprsPredictionDescentRate', '5.5')
            page.click('#aprsPredictionModalSubmitBtn')

            page.wait_for_selector('#aprsPredictionModal', state='hidden', timeout=UI_TIMEOUT_MS)
            assert config['aprs_prediction_overrides']['TEST1']['pred_burst'] == 29000.0
            assert config['aprs_prediction_overrides']['TEST1']['pred_desc_rate'] == 5.5

            # Now remove it via UI while the APRS view is still active.
            # Use JS click to avoid visibility/timing flakiness
            page.locator('[data-test="aprs-remove-TEST1"]').evaluate("el => el.click()")

            # Assert it is removed.
            page.wait_for_function("() => document.querySelector('[data-test=\"aprs-item-TEST1\"]') === null", timeout=UI_TIMEOUT_MS)

            # Switch into the Settings view and confirm the interval rows reuse the same
            # recovery-style row structure as the prediction modal fields.
            page.evaluate("toggleSettingsPanel('settings')")
            page.wait_for_selector('#otherSection:visible', timeout=UI_TIMEOUT_MS)
            assert page.evaluate("""
                () => {
                    const predRow = document.querySelector('#predUpdateRate')?.closest('.recovery-input-row');
                    const aprsRow = document.querySelector('#aprsPollInterval')?.closest('.recovery-input-row');
                    const predUnits = document.querySelector('#predUpdateRate')?.closest('.recovery-input-row')?.querySelector('.recovery-input-units');
                    const aprsUnits = document.querySelector('#aprsPollInterval')?.closest('.recovery-input-row')?.querySelector('.recovery-input-units');
                    return !!predRow && !!aprsRow && !!predUnits && !!aprsUnits;
                }
            """) is True

            # Use JS click to avoid visibility/timing flakiness with floating UI
            page.locator('[data-test="clear-payload"]').evaluate("el => el.click()")
            page.wait_for_selector('#destructiveConfirmModal.is-open', timeout=UI_TIMEOUT_MS)
            assert page.locator('#destructiveConfirmModalTitle').text_content() == 'Clear Payload Data'
            page.locator('#destructiveConfirmModalCancelBtn').evaluate("el => el.click()")
            page.wait_for_selector('#destructiveConfirmModal', state='hidden', timeout=UI_TIMEOUT_MS)

            # Regression: confirming used to throw on the first balloon and leave the rest.
            page.evaluate("""
                () => ['CLEAR1', 'CLEAR2'].forEach(callsign => add_new_balloon({
                    telem: {callsign, position: [42.0, -83.0, 1000], vel_v: 5.0, speed: 10.0, max_alt: 1000,
                            short_time: '12:00:00', packet_time: new Date().toISOString(), server_time: Date.now() / 1000},
                    path: [[42.0, -83.0, 1000]], pred_path: [], pred_landing: [], burst: [], abort_path: [], abort_landing: []
                }))
            """)
            assert page.evaluate("'CLEAR1' in balloon_positions && 'CLEAR2' in balloon_positions") is True
            page.locator('[data-test="clear-payload"]').evaluate("el => el.click()")
            page.wait_for_selector('#destructiveConfirmModal.is-open', timeout=UI_TIMEOUT_MS)
            page.locator('#destructiveConfirmModalSubmitBtn').evaluate("el => el.click()")
            page.wait_for_selector('#destructiveConfirmModal', state='hidden', timeout=UI_TIMEOUT_MS)
            assert page.evaluate("Object.keys(balloon_positions)") == []
            assert page.locator('#telemReadoutCard').is_visible() is False

            # Regression: terrain heights arrive late, and must not redraw a route
            # that has been replaced or stopped meanwhile.
            route_drawn = page.evaluate("""
                async () => {
                    const realCesium = window.Cesium;
                    const samples = [];
                    window.Cesium = Object.create(realCesium, {sampleTerrainMostDetailed: {
                        value: (_provider, points) => new Promise(resolve => samples.push(() => resolve(points)))
                    }});
                    const route = () => getCesiumViewer().entities.getById('CHASE_ROUTE:route');
                    const finish = async i => { samples[i](); await new Promise(r => setTimeout(r, 0)); };
                    try {
                        showChaseRouteOnCesium([[42, -83], [42.1, -83.1]]);
                        showChaseRouteOnCesium([[42, -83], [42.1, -83.1], [42.2, -83.2]]);
                        await finish(1);
                        await finish(0);
                        const points = route().polyline.positions.getValue(realCesium.JulianDate.now()).length;

                        showChaseRouteOnCesium([[42, -83], [42.1, -83.1]]);
                        clearChaseRouteOnCesium();
                        await finish(2);
                        return {points, afterStop: !!route()};
                    } finally {
                        window.Cesium = realCesium;
                    }
                }
            """)
            assert route_drawn == {'points': 3, 'afterStop': False}

            page.locator('[data-test="clear-car"]').evaluate("el => el.click()")
            page.wait_for_selector('#destructiveConfirmModal.is-open', timeout=UI_TIMEOUT_MS)
            assert page.locator('#destructiveConfirmModalTitle').text_content() == 'Clear Chase-Car Track'
            page.locator('#destructiveConfirmModalSubmitBtn').evaluate("el => el.click()")
            page.wait_for_selector('#destructiveConfirmModal', state='hidden', timeout=UI_TIMEOUT_MS)

            # The 2D choice survives a reload: top-down camera, 2D button active.
            angle_btn('2d').evaluate("el => el.click()")
            page.reload()
            page.wait_for_function("() => !!(window.getCesiumViewer && window.getCesiumViewer())", timeout=UI_TIMEOUT_MS)
            page.wait_for_function("() => %s < -89" % camera_pitch, timeout=UI_TIMEOUT_MS)
            page.click('#topbarSettingsBtn')
            page.wait_for_selector('#otherSection:visible', timeout=UI_TIMEOUT_MS)
            assert angle_active('2d') is True

            browser.close()
    finally:
        # Attempt to stop background services by clearing running flags
        horusmapper.data_monitor_thread_running = False
