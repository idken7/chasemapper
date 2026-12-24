"""
Access control: API-key auth for Socket.IO connections, operator actions and
guarded HTTP endpoints, their rate limits, and the stripping of server-only
secrets from config sent to clients. Shared fixtures are in conftest.py.
"""
import json
from datetime import datetime, timezone

import pytest

import horusmapper
from chasemapper import security
from chasemapper.geometry import GenericTrack

pytestmark = pytest.mark.usefixtures("reset_state")


# ---------------------------------------------------------------------------
# Socket.IO connect-time auth (security.request_authorised /
#    handle_socketio_connect), across CHASEMAPPER_REQUIRE_API_AUTH modes.
# ---------------------------------------------------------------------------


def test_socketio_connect_rejected_without_key_when_required(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    client = sio_client()
    assert client.is_connected(namespace="/chasemapper") is False


def test_socketio_connect_accepted_with_correct_key_when_required(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    client = sio_client(query_string="api_key=s3cret-key")
    try:
        assert client.is_connected(namespace="/chasemapper") is True
    finally:
        if client.is_connected(namespace="/chasemapper"):
            client.disconnect(namespace="/chasemapper")


def test_socketio_connect_rejected_with_wrong_key_when_required(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    client = sio_client(query_string="api_key=wrong-key")
    assert client.is_connected(namespace="/chasemapper") is False


def test_socketio_connect_require_auth_false_always_allows(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "false")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    client = sio_client()
    try:
        assert client.is_connected(namespace="/chasemapper") is True
    finally:
        client.disconnect(namespace="/chasemapper")


def test_socketio_connect_auto_mode_exempts_private_ip(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "auto")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")
    # The test client doesn't populate a real REMOTE_ADDR (werkzeug's
    # EnvironBuilder leaves it unset), so simulate a private/loopback client
    # explicitly - "auto" mode should not require a key for it.
    monkeypatch.setattr(security, "client_ip", lambda: "127.0.0.1")

    client = sio_client()
    try:
        assert client.is_connected(namespace="/chasemapper") is True
    finally:
        client.disconnect(namespace="/chasemapper")


def test_socketio_connect_auto_mode_requires_key_for_public_ip(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "auto")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")
    monkeypatch.setattr(security, "client_ip", lambda: "8.8.8.8")

    without_key = sio_client()
    assert without_key.is_connected(namespace="/chasemapper") is False

    with_key = sio_client(query_string="api_key=s3cret-key")
    try:
        assert with_key.is_connected(namespace="/chasemapper") is True
    finally:
        with_key.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# Operator auth for payload_data_clear / car_data_clear.
# ---------------------------------------------------------------------------


def test_payload_data_clear_denied_without_key_when_required(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    horusmapper.current_payloads["TESTPAYLOAD"] = {"telem": {"callsign": "TESTPAYLOAD"}}
    try:
        client = sio_client(query_string="api_key=s3cret-key")
        try:
            # Connect succeeds (valid key at connect time)...
            assert client.is_connected(namespace="/chasemapper") is True
            client.get_received(namespace="/chasemapper")

            # ...but re-check the wrong key explicitly on the clear action by
            # supplying a bad key via header (headers aren't part of the
            # preserved connect context lookup path used for query args, but
            # request_api_key() checks header first - use a fresh client
            # that connected with no key at all, which is only possible if
            # connect-time auth allowed it (i.e. not required); to isolate
            # the operator-check itself, connect with the *correct* key so
            # the connection succeeds, but simulate a later missing/invalid
            # key by monkeypatching request_api_key() for this call.
            monkeypatch.setattr(security, "request_api_key", lambda: "wrong-key")
            client.emit("payload_data_clear", {}, namespace="/chasemapper")

            assert "TESTPAYLOAD" in horusmapper.current_payloads
            denied = [
                pkt["args"][0]
                for pkt in client.get_received(namespace="/chasemapper")
                if pkt["name"] == "operator_action_denied"
            ]
            assert len(denied) == 1
            assert denied[0]["action"] == "payload_data_clear"
            assert denied[0]["reason"] == "unauthorized"
        finally:
            if client.is_connected(namespace="/chasemapper"):
                client.disconnect(namespace="/chasemapper")
    finally:
        horusmapper.current_payloads.clear()
        horusmapper.current_payload_tracks.clear()


def test_payload_data_clear_succeeds_with_valid_key(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    horusmapper.current_payloads["TESTPAYLOAD"] = {"telem": {"callsign": "TESTPAYLOAD"}}
    try:
        client = sio_client(query_string="api_key=s3cret-key")
        try:
            client.get_received(namespace="/chasemapper")
            client.emit("payload_data_clear", {}, namespace="/chasemapper")

            assert horusmapper.current_payloads == {}
            denied = [
                pkt["args"][0]
                for pkt in client.get_received(namespace="/chasemapper")
                if pkt["name"] == "operator_action_denied"
            ]
            assert denied == []
        finally:
            client.disconnect(namespace="/chasemapper")
    finally:
        horusmapper.current_payloads.clear()
        horusmapper.current_payload_tracks.clear()


def test_payload_data_clear_exempt_when_auth_not_required(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "false")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    horusmapper.current_payloads["TESTPAYLOAD"] = {"telem": {"callsign": "TESTPAYLOAD"}}
    try:
        client = sio_client()
        try:
            client.emit("payload_data_clear", {}, namespace="/chasemapper")
            assert horusmapper.current_payloads == {}
        finally:
            client.disconnect(namespace="/chasemapper")
    finally:
        horusmapper.current_payloads.clear()
        horusmapper.current_payload_tracks.clear()


def test_car_data_clear_denied_without_valid_key_when_required(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    horusmapper.car_track.add_telemetry(
        {"time": datetime.now(timezone.utc), "lat": 1.0, "lon": 2.0, "alt": 3.0}
    )
    try:
        client = sio_client(query_string="api_key=s3cret-key")
        try:
            client.get_received(namespace="/chasemapper")
            monkeypatch.setattr(security, "request_api_key", lambda: "wrong-key")
            client.emit("car_data_clear", {}, namespace="/chasemapper")

            assert horusmapper.car_track.get_latest_state() is not None
            denied = [
                pkt["args"][0]
                for pkt in client.get_received(namespace="/chasemapper")
                if pkt["name"] == "operator_action_denied"
            ]
            assert len(denied) == 1
            assert denied[0]["action"] == "car_data_clear"
        finally:
            if client.is_connected(namespace="/chasemapper"):
                client.disconnect(namespace="/chasemapper")
    finally:
        horusmapper.car_track = GenericTrack()


def test_car_data_clear_succeeds_with_valid_key(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    horusmapper.car_track.add_telemetry(
        {"time": datetime.now(timezone.utc), "lat": 1.0, "lon": 2.0, "alt": 3.0}
    )
    try:
        client = sio_client(query_string="api_key=s3cret-key")
        try:
            client.emit("car_data_clear", {}, namespace="/chasemapper")
            assert horusmapper.car_track.get_latest_state() is None
        finally:
            client.disconnect(namespace="/chasemapper")
    finally:
        horusmapper.car_track = GenericTrack()


# ---------------------------------------------------------------------------
# State/config read endpoints and /download_model follow the same API-key
#     policy and per-IP rate limiting as the /api/* endpoints.
# ---------------------------------------------------------------------------

_NEWLY_GUARDED_PATHS = ["/get_config", "/get_telemetry_archive", "/get_bearings", "/download_model"]


@pytest.fixture
def _no_model_download(monkeypatch):
    # create_app() skips start_services(), so give /download_model a config
    # that takes its harmless "no download command" branch.
    monkeypatch.setattr(horusmapper, "pred_settings", {"pred_model_download": "none"})


def _require_auth(monkeypatch, mode="true"):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", mode)
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")


@pytest.mark.parametrize("path", _NEWLY_GUARDED_PATHS)
def test_guarded_read_path_rejects_missing_key(app_client, monkeypatch, _no_model_download, path):
    _require_auth(monkeypatch)
    resp = app_client.get(path)
    assert resp.status_code == 401
    assert resp.get_json() == {"error": "unauthorized"}


def test_clearing_a_route_needs_the_key(app_client, monkeypatch):
    _require_auth(monkeypatch)
    path = "/api/route?client_id=car-a"
    assert app_client.delete(path).status_code == 401
    assert app_client.delete(path, headers={"X-API-Key": "s3cret-key"}).status_code == 200


@pytest.mark.parametrize("path", _NEWLY_GUARDED_PATHS)
def test_guarded_read_path_rejects_wrong_key(app_client, monkeypatch, _no_model_download, path):
    _require_auth(monkeypatch)
    assert app_client.get(path, headers={"X-API-Key": "nope"}).status_code == 401
    assert app_client.get(path + "?api_key=nope").status_code == 401


@pytest.mark.parametrize("path", _NEWLY_GUARDED_PATHS)
def test_guarded_read_path_accepts_correct_key(app_client, monkeypatch, _no_model_download, path):
    _require_auth(monkeypatch)
    assert app_client.get(path, headers={"X-API-Key": "s3cret-key"}).status_code == 200
    assert app_client.get(path + "?api_key=s3cret-key").status_code == 200


@pytest.mark.parametrize("path", _NEWLY_GUARDED_PATHS)
def test_guarded_read_path_auto_mode_exempts_private_ip(app_client, monkeypatch, _no_model_download, path):
    _require_auth(monkeypatch, mode="auto")
    monkeypatch.setattr(security, "client_ip", lambda: "192.168.1.20")
    assert app_client.get(path).status_code == 200


@pytest.mark.parametrize("path", _NEWLY_GUARDED_PATHS)
def test_guarded_read_path_auto_mode_requires_key_for_public_ip(app_client, monkeypatch, _no_model_download, path):
    _require_auth(monkeypatch, mode="auto")
    monkeypatch.setattr(security, "client_ip", lambda: "8.8.8.8")
    assert app_client.get(path).status_code == 401
    assert app_client.get(path, headers={"X-API-Key": "s3cret-key"}).status_code == 200


def test_server_time_and_index_stay_open_when_auth_required(app_client, monkeypatch):
    _require_auth(monkeypatch)
    assert app_client.get("/server_time").status_code == 200


def test_get_config_rate_limited_per_ip(app_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "false")
    monkeypatch.setattr(security, "client_ip", lambda: "203.0.113.5")

    for _ in range(60):
        assert app_client.get("/get_config").status_code == 200
    resp = app_client.get("/get_config")
    assert resp.status_code == 429
    assert int(resp.headers["Retry-After"]) >= 1
    # Separate bucket per path - other read endpoints are unaffected.
    assert app_client.get("/get_bearings").status_code == 200


def test_download_model_rate_limit_is_tight(app_client, monkeypatch, _no_model_download):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "false")
    monkeypatch.setattr(security, "client_ip", lambda: "203.0.113.6")

    for _ in range(5):
        assert app_client.get("/download_model").status_code == 200
    assert app_client.get("/download_model").status_code == 429


# ---------------------------------------------------------------------------
# Server-only secrets never leave the server via config payloads.
# ---------------------------------------------------------------------------


@pytest.fixture
def _config_with_secrets(monkeypatch):
    cfg = dict(horusmapper.chasemapper_config)
    cfg.update(
        {
            "aprs_api_key": "aprs-fi-secret",
            "api_access_key": "access-secret",
            "thunderforest_api_key": "tf-tile-key",
            "aprs_callsigns": ["TST1"],
        }
    )
    monkeypatch.setattr(horusmapper, "chasemapper_config", cfg)
    return cfg


def test_get_config_omits_server_only_secrets(app_client, _config_with_secrets):
    # json.dumps() string response (served as text/html), so parse the body.
    body = json.loads(app_client.get("/get_config").data)
    assert "aprs_api_key" not in body
    assert "api_access_key" not in body
    # Browsers need tile keys to fetch tiles directly - those stay.
    assert body["thunderforest_api_key"] == "tf-tile-key"
    # The server's own copy is untouched.
    assert horusmapper.chasemapper_config["aprs_api_key"] == "aprs-fi-secret"


def test_test_state_omits_server_only_secrets(app_client, _config_with_secrets):
    body = json.loads(app_client.get("/test/state").data)
    assert "aprs_api_key" not in body["config"]
    assert "api_access_key" not in body["config"]


def test_server_settings_update_omits_server_only_secrets(sio_client, monkeypatch, _config_with_secrets):
    monkeypatch.setattr(horusmapper, "_start_aprs_tracker_for_callsigns", lambda _calls: None)
    monkeypatch.setattr(horusmapper, "_save_aprs_prediction_overrides", lambda: None)
    client = sio_client()
    try:
        client.get_received(namespace="/chasemapper")
        client.emit("aprs_callsign_remove", {"callsign": "TST1"}, namespace="/chasemapper")
        updates = [
            pkt["args"][0]
            for pkt in client.get_received(namespace="/chasemapper")
            if pkt["name"] == "server_settings_update"
        ]
        assert len(updates) == 1
        assert "aprs_api_key" not in updates[0]
        assert "api_access_key" not in updates[0]
        assert updates[0]["aprs_callsigns"] == []
    finally:
        client.disconnect(namespace="/chasemapper")


def test_clients_are_sent_the_resolved_osrm_url(app_client, sio_client, monkeypatch, _config_with_secrets):
    # The browser's direct-OSRM fallback must see the env override, or it would
    # send coordinates to whatever the config file (or the demo default) says.
    monkeypatch.setenv("CHASEMAPPER_OSRM_BASE_URL", "http://user:secret@osrm.internal:5000/")
    monkeypatch.setattr(horusmapper, "_start_aprs_tracker_for_callsigns", lambda _calls: None)
    monkeypatch.setattr(horusmapper, "_save_aprs_prediction_overrides", lambda: None)

    assert json.loads(app_client.get("/get_config").data)["osrm_base_url"] == "http://osrm.internal:5000"

    client = sio_client()
    try:
        client.get_received(namespace="/chasemapper")
        client.emit("aprs_callsign_remove", {"callsign": "TST1"}, namespace="/chasemapper")
        updates = [
            pkt["args"][0]
            for pkt in client.get_received(namespace="/chasemapper")
            if pkt["name"] == "server_settings_update"
        ]
        assert [u["osrm_base_url"] for u in updates] == ["http://osrm.internal:5000"]
    finally:
        client.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# The `download_model` Socket.IO event is an operator action.
# ---------------------------------------------------------------------------


def _model_updates_and_denials(client):
    pkts = client.get_received(namespace="/chasemapper")
    updates = [p["args"][0] for p in pkts if p["name"] == "predictor_model_update"]
    denied = [p["args"][0] for p in pkts if p["name"] == "operator_action_denied"]
    return updates, denied


def test_download_model_event_denied_without_valid_key(sio_client, monkeypatch, _no_model_download):
    _require_auth(monkeypatch)
    client = sio_client(query_string="api_key=s3cret-key")
    try:
        assert client.is_connected(namespace="/chasemapper") is True
        client.get_received(namespace="/chasemapper")
        monkeypatch.setattr(security, "request_api_key", lambda: "wrong-key")
        client.emit("download_model", {}, namespace="/chasemapper")
        updates, denied = _model_updates_and_denials(client)
        assert updates == []
        assert len(denied) == 1 and denied[0]["action"] == "download_model"
    finally:
        if client.is_connected(namespace="/chasemapper"):
            client.disconnect(namespace="/chasemapper")


def test_download_model_event_allowed_with_valid_key(sio_client, monkeypatch, _no_model_download):
    _require_auth(monkeypatch)
    client = sio_client(query_string="api_key=s3cret-key")
    try:
        client.get_received(namespace="/chasemapper")
        client.emit("download_model", {}, namespace="/chasemapper")
        updates, denied = _model_updates_and_denials(client)
        assert denied == []
        assert updates and updates[-1]["model"] == "No model download cmd."
    finally:
        client.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# keys_match: constant-time comparison with safe empty/None handling.
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "provided,configured,expected",
    [
        ("abc", "abc", True),
        ("abc", "abd", False),
        ("abc", "abcd", False),
        ("", "", False),
        (None, "", False),
        ("", "abc", False),
        (None, "abc", False),
        ("abc", "", False),
        ("abc", None, False),
        ("ключ", "ключ", True),
    ],
)
def testkeys_match(provided, configured, expected):
    assert security.keys_match(provided, configured) is expected


def test_route_provider_base_omits_osrm_credentials(app_client, monkeypatch):
    # The server still authenticates to OSRM; clients only learn the address.
    monkeypatch.setenv("CHASEMAPPER_OSRM_BASE_URL", "http://user:secret@osrm.internal:5000")
    requested = []

    class _Response:
        status_code = 200

        def raise_for_status(self):
            pass

        def json(self):
            return {"routes": [{"distance": 1.0, "duration": 1.0}]}

    def _get(url, **_kwargs):
        requested.append(url)
        return _Response()

    monkeypatch.setattr(horusmapper.requests, "get", _get)

    resp = app_client.post(
        "/api/route", json={"start_lat": 1, "start_lon": 2, "end_lat": 3, "end_lon": 4}
    )

    assert resp.get_json()["provider_base"] == "http://osrm.internal:5000"
    assert requested[0].startswith("http://user:secret@osrm.internal:5000/")
