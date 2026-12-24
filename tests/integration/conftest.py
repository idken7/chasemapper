"""Fixtures shared by the multi-user and access-control tests."""
import pytest

import horusmapper
from chasemapper import security
from chasemapper.bearings import Bearings


@pytest.fixture(autouse=True)
def _no_background_predictions(monkeypatch):
    """New payloads start a prediction in a daemon thread, which can outlive its
    test and call whatever run_prediction the next test has patched in."""
    monkeypatch.setattr(horusmapper, "trigger_prediction_async", lambda reason="": None)


@pytest.fixture
def reset_state(monkeypatch):
    """Reset module-level mutable state shared across requests/connections so
    tests don't leak into each other - mirrors test_api_routes.py's
    `_reset_api_state`, plus the multi-user-car and ownership state."""
    monkeypatch.setenv("CHASEMAPPER_TESTING", "1")
    monkeypatch.delenv("CHASEMAPPER_REQUIRE_API_AUTH", raising=False)
    monkeypatch.delenv("CHASEMAPPER_API_KEY", raising=False)
    monkeypatch.delenv("CHASEMAPPER_API_RATE_LIMIT_ENABLED", raising=False)
    monkeypatch.delenv("CHASEMAPPER_API_RATE_LIMIT_PER_MIN", raising=False)
    monkeypatch.delenv("CHASEMAPPER_API_RATE_LIMIT_WINDOW_S", raising=False)
    monkeypatch.delenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_ENABLED", raising=False)
    monkeypatch.delenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_MIN", raising=False)
    monkeypatch.delenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_WINDOW_S", raising=False)

    with horusmapper.client_car_tracks_lock:
        horusmapper.client_car_tracks.clear()
    with security.car_owners_lock:
        security.car_owners.clear()
        security.car_owners_by_sid.clear()
    with security.rate_limit_lock:
        security.rate_limit_buckets.clear()
    with horusmapper.connected_sids_lock:
        horusmapper.connected_sids.clear()
    horusmapper.chasemapper_config.setdefault("payload_max_age", 180)

    # create_app() (used by app_client below) deliberately skips
    # start_services(), so bearing_store is None unless we set it up - the
    # add_manual_bearing / bearingValid code paths silently no-op on a None
    # store. Give each test a fresh one; restore whatever was there after
    # (mirrors the data_monitor_thread_running save/restore below).
    _prev_bearing_store = horusmapper.bearing_store
    horusmapper.bearing_store = Bearings(socketio_instance=horusmapper.socketio)

    # Other test modules (e.g. tests/gui/test_aprs_ui.py) start the real
    # check_data_age() background thread and flip this module-level flag to
    # False in their teardown to stop it, without restoring it - since
    # `horusmapper` is a single module shared for the whole test session,
    # that leaks into any later test (like ours) that calls check_data_age()
    # directly expecting its `while data_monitor_thread_running:` loop body
    # to actually run. Force it True here and restore afterwards so this
    # file's behaviour doesn't depend on what ran before it.
    _prev_data_monitor_thread_running = horusmapper.data_monitor_thread_running
    horusmapper.data_monitor_thread_running = True

    yield

    horusmapper.data_monitor_thread_running = _prev_data_monitor_thread_running
    horusmapper.bearing_store = _prev_bearing_store

    with horusmapper.client_car_tracks_lock:
        horusmapper.client_car_tracks.clear()
    with security.car_owners_lock:
        security.car_owners.clear()
        security.car_owners_by_sid.clear()
    with security.rate_limit_lock:
        security.rate_limit_buckets.clear()
    with horusmapper.connected_sids_lock:
        horusmapper.connected_sids.clear()


@pytest.fixture
def app_client():
    app, _socketio = horusmapper.create_app()
    app.config["TESTING"] = True
    with app.test_client() as c:
        yield c


@pytest.fixture
def sio_client(app_client):
    """Factory for connected (or connection-attempted) Socket.IO test clients
    on the /chasemapper namespace."""

    def _connect(query_string=None, headers=None):
        return horusmapper.socketio.test_client(
            horusmapper.app,
            namespace="/chasemapper",
            query_string=query_string,
            headers=headers,
            flask_test_client=app_client,
        )

    return _connect
