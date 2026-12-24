"""
Multi-user chase-car tracking over Socket.IO and REST: independent per-client
positions, replay to new clients, staleness aging, the client_id ownership
lease, device_position rate limiting, presence, and per-user bearings.

These drive horusmapper's Flask app and Socket.IO server with test clients (no
live server). Access control is covered by test_access_control.py; shared
fixtures are in conftest.py.
"""
import time

import pytest

import horusmapper
from chasemapper import security
from chasemapper.geometry import GenericTrack

pytestmark = pytest.mark.usefixtures("reset_state")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _position(lat=39.0, lon=-83.0, alt=250.0, client_id=None, name=None, **extra):
    data = {"latitude": lat, "longitude": lon, "altitude": alt}
    if client_id is not None:
        data["client_id"] = client_id
    if name is not None:
        data["name"] = name
    data.update(extra)
    return data


def _telemetry_events(client, namespace="/chasemapper"):
    return [
        pkt["args"][0]
        for pkt in client.get_received(namespace=namespace)
        if pkt["name"] == "telemetry_event"
    ]


# ---------------------------------------------------------------------------
# handle_client_car_position: independent tracks, correct broadcast
#         shape, and multiple client_ids not clobbering each other.
# ---------------------------------------------------------------------------


def test_handle_client_car_position_creates_independent_track(sio_client):
    listener = sio_client()
    try:
        # car_track (the legacy/primary track) must be untouched.
        assert horusmapper.car_track.get_latest_state() is None

        horusmapper.handle_client_car_position(
            "client-a", "Alice", _position(lat=39.1, lon=-83.1, alt=300.0, heading=90, heading_status="gps")
        )

        assert horusmapper.car_track.get_latest_state() is None
        assert "client-a" in horusmapper.client_car_tracks
        entry = horusmapper.client_car_tracks["client-a"]
        assert entry["name"] == "Alice"
        state = entry["track"].get_latest_state()
        assert state["lat"] == 39.1
        assert state["lon"] == -83.1
        assert state["alt"] == 300.0

        events = _telemetry_events(listener)
        assert len(events) == 1
        telem = events[0]
        assert telem["callsign"] == "CAR"
        assert telem["car_id"] == "client-a"
        assert telem["car_name"] == "Alice"
        assert telem["position"] == [39.1, -83.1, 300.0]
        assert telem["vel_v"] == 0.0
        assert "heading" in telem
        assert "heading_valid" in telem
        assert "heading_status" in telem
        assert "speed" in telem
    finally:
        listener.disconnect(namespace="/chasemapper")


def test_two_client_ids_tracked_independently(sio_client):
    listener = sio_client()
    try:
        horusmapper.handle_client_car_position("client-a", "Alice", _position(lat=39.1, lon=-83.1))
        horusmapper.handle_client_car_position("client-b", "Bob", _position(lat=40.2, lon=-84.2))

        assert set(horusmapper.client_car_tracks.keys()) == {"client-a", "client-b"}

        state_a = horusmapper.client_car_tracks["client-a"]["track"].get_latest_state()
        state_b = horusmapper.client_car_tracks["client-b"]["track"].get_latest_state()
        assert (state_a["lat"], state_a["lon"]) == (39.1, -83.1)
        assert (state_b["lat"], state_b["lon"]) == (40.2, -84.2)

        # A further update to A must not perturb B.
        horusmapper.handle_client_car_position("client-a", "Alice", _position(lat=39.9, lon=-83.9))
        state_b_again = horusmapper.client_car_tracks["client-b"]["track"].get_latest_state()
        assert (state_b_again["lat"], state_b_again["lon"]) == (40.2, -84.2)

        events = _telemetry_events(listener)
        car_ids = [e["car_id"] for e in events]
        assert car_ids == ["client-a", "client-b", "client-a"]
    finally:
        listener.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# client_car_clear removes only the targeted client_id.
# ---------------------------------------------------------------------------


def test_client_car_clear_removes_only_targeted_client(sio_client):
    a = sio_client()
    b = sio_client()
    try:
        a.emit("device_position", _position(lat=39.1, lon=-83.1, client_id="client-a"), namespace="/chasemapper")
        b.emit("device_position", _position(lat=40.2, lon=-84.2, client_id="client-b"), namespace="/chasemapper")
        assert set(horusmapper.client_car_tracks.keys()) == {"client-a", "client-b"}
        a.get_received(namespace="/chasemapper")
        b.get_received(namespace="/chasemapper")

        a.emit("client_car_clear", {"client_id": "client-a"}, namespace="/chasemapper")

        assert "client-a" not in horusmapper.client_car_tracks
        assert "client-b" in horusmapper.client_car_tracks
    finally:
        a.disconnect(namespace="/chasemapper")
        b.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# client_connected replays other active client cars to the new
#    connection only, without spamming already-connected clients.
# ---------------------------------------------------------------------------


def test_client_connected_replays_other_cars_to_new_client_only(sio_client):
    a = sio_client()
    try:
        a.emit("device_position", _position(lat=39.1, lon=-83.1, client_id="client-a", name="Alice"), namespace="/chasemapper")
        a.get_received(namespace="/chasemapper")  # drain the broadcast from the position update

        b = sio_client()
        try:
            # The new connection asks the server to replay current state.
            b.emit("client_connected", {}, namespace="/chasemapper")

            b_events = _telemetry_events(b)
            assert len(b_events) == 1
            assert b_events[0]["car_id"] == "client-a"
            assert b_events[0]["car_name"] == "Alice"
            assert b_events[0]["position"] == [39.1, -83.1, 250.0]

            # A must not have received any *telemetry* as a side effect of
            # B's client_connected (the replay is targeted at B's sid only).
            # A legitimately does receive a presence_update - that's a
            # broadcast triggered by B's connection itself, not by the
            # per-sid-targeted replay this test is checking.
            a_received = a.get_received(namespace="/chasemapper")
            assert [pkt for pkt in a_received if pkt["name"] == "telemetry_event"] == []
        finally:
            b.disconnect(namespace="/chasemapper")
    finally:
        a.disconnect(namespace="/chasemapper")


def test_client_connected_replay_empty_when_no_cars_active(sio_client):
    c = sio_client()
    try:
        c.emit("client_connected", {}, namespace="/chasemapper")
        assert _telemetry_events(c) == []
    finally:
        c.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# Stale client_car_tracks entries get aged out by check_data_age();
#    fresh ones don't. check_data_age() is an infinite loop
#    (`while data_monitor_thread_running: ... time.sleep(2)`), so rather than
#    reimplementing its staleness formula in the test (which would test the
#    test, not the code) we let the real function run for exactly one
#    iteration by making time.sleep raise a sentinel exception, which
#    deterministically breaks out of the loop right where the real
#    `time.sleep(2)` call is (after both aging passes for that iteration have
#    completed) - no real waiting, no thread, no flakiness.
# ---------------------------------------------------------------------------


class _StopLoop(Exception):
    pass


def test_check_data_age_ages_out_stale_client_cars_but_not_fresh(monkeypatch):
    horusmapper.chasemapper_config["payload_max_age"] = 5  # minutes -> 300s stale threshold
    now = time.time()

    with horusmapper.client_car_tracks_lock:
        horusmapper.client_car_tracks["stale-car"] = {
            "track": GenericTrack(),
            "name": "Stale",
            "last_seen": now - 400,  # older than 300s -> should be aged out
        }
        horusmapper.client_car_tracks["fresh-car"] = {
            "track": GenericTrack(),
            "name": "Fresh",
            "last_seen": now - 10,  # well within 300s -> should survive
        }

    def _sleep_then_stop(_seconds):
        raise _StopLoop()

    monkeypatch.setattr(horusmapper.time, "sleep", _sleep_then_stop)

    with pytest.raises(_StopLoop):
        horusmapper.check_data_age()

    assert "stale-car" not in horusmapper.client_car_tracks
    assert "fresh-car" in horusmapper.client_car_tracks


def test_check_data_age_boundary_just_within_max_age_is_not_stale(monkeypatch):
    horusmapper.chasemapper_config["payload_max_age"] = 5  # -> 300s
    now = time.time()

    with horusmapper.client_car_tracks_lock:
        horusmapper.client_car_tracks["borderline-car"] = {
            "track": GenericTrack(),
            "name": "Borderline",
            "last_seen": now - 100,  # comfortably within the window
        }

    def _sleep_then_stop(_seconds):
        raise _StopLoop()

    monkeypatch.setattr(horusmapper.time, "sleep", _sleep_then_stop)

    with pytest.raises(_StopLoop):
        horusmapper.check_data_age()

    assert "borderline-car" in horusmapper.client_car_tracks


# ---------------------------------------------------------------------------
# Ownership lease / anti-spoofing.
# ---------------------------------------------------------------------------


def test_owner_can_repeatedly_update_own_client_id(sio_client):
    owner = sio_client()
    try:
        owner.emit("device_position", _position(lat=1.0, lon=1.0, client_id="carX"), namespace="/chasemapper")
        owner.emit("device_position", _position(lat=2.0, lon=2.0, client_id="carX"), namespace="/chasemapper")
        owner.emit("device_position", _position(lat=3.0, lon=3.0, client_id="carX"), namespace="/chasemapper")

        state = horusmapper.client_car_tracks["carX"]["track"].get_latest_state()
        assert (state["lat"], state["lon"]) == (3.0, 3.0)
    finally:
        owner.disconnect(namespace="/chasemapper")


def test_second_sid_cannot_hijack_active_owned_client_id(sio_client):
    owner = sio_client()
    impostor = sio_client()
    try:
        owner.emit("device_position", _position(lat=1.0, lon=1.0, client_id="carX"), namespace="/chasemapper")

        # A different, still-connected sid tries to claim the same client_id.
        impostor.emit("device_position", _position(lat=99.0, lon=99.0, client_id="carX"), namespace="/chasemapper")

        # The impostor's update must be dropped - position unchanged.
        state = horusmapper.client_car_tracks["carX"]["track"].get_latest_state()
        assert (state["lat"], state["lon"]) == (1.0, 1.0)

        # Owner can still update normally.
        owner.emit("device_position", _position(lat=1.5, lon=1.5, client_id="carX"), namespace="/chasemapper")
        state = horusmapper.client_car_tracks["carX"]["track"].get_latest_state()
        assert (state["lat"], state["lon"]) == (1.5, 1.5)
    finally:
        owner.disconnect(namespace="/chasemapper")
        impostor.disconnect(namespace="/chasemapper")


def test_client_car_clear_also_respects_ownership(sio_client):
    owner = sio_client()
    impostor = sio_client()
    try:
        owner.emit("device_position", _position(lat=1.0, lon=1.0, client_id="carX"), namespace="/chasemapper")

        impostor.emit("client_car_clear", {"client_id": "carX"}, namespace="/chasemapper")

        # Impostor cannot clear a client_id it doesn't own.
        assert "carX" in horusmapper.client_car_tracks
    finally:
        owner.disconnect(namespace="/chasemapper")
        impostor.disconnect(namespace="/chasemapper")


def test_new_sid_can_claim_client_id_after_owner_disconnects(sio_client):
    owner = sio_client()
    owner.emit("device_position", _position(lat=1.0, lon=1.0, client_id="carX"), namespace="/chasemapper")
    owner.disconnect(namespace="/chasemapper")

    new_owner = sio_client()
    try:
        new_owner.emit("device_position", _position(lat=5.0, lon=5.0, client_id="carX"), namespace="/chasemapper")
        state = horusmapper.client_car_tracks["carX"]["track"].get_latest_state()
        assert (state["lat"], state["lon"]) == (5.0, 5.0)
    finally:
        new_owner.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# Rate limiting on device_position.
# ---------------------------------------------------------------------------


def test_device_position_rate_limit_drops_excess_in_burst(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_MIN", "3")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_WINDOW_S", "60")

    client = sio_client()
    try:
        for i in range(5):
            client.emit(
                "device_position",
                _position(lat=float(i), lon=float(i), client_id="rl-car"),
                namespace="/chasemapper",
            )

        # Only the first 3 (the configured limit) should have been accepted;
        # the other 2 are silently dropped before ownership/track mutation.
        assert "rl-car" in horusmapper.client_car_tracks
        history_len = len(horusmapper.client_car_tracks["rl-car"]["track"].track_history)
        assert history_len == 3

        events = _telemetry_events(client)
        assert len(events) == 3
    finally:
        client.disconnect(namespace="/chasemapper")


def test_device_position_rate_limit_configurable_via_env(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_MIN", "1")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_WINDOW_S", "60")

    client = sio_client()
    try:
        for i in range(4):
            client.emit(
                "device_position",
                _position(lat=float(i), lon=float(i), client_id="rl-car-2"),
                namespace="/chasemapper",
            )

        history_len = len(horusmapper.client_car_tracks["rl-car-2"]["track"].track_history)
        assert history_len == 1
    finally:
        client.disconnect(namespace="/chasemapper")


def test_device_position_rate_limit_disabled_allows_burst(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_ENABLED", "false")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_MIN", "1")

    client = sio_client()
    try:
        for i in range(5):
            client.emit(
                "device_position",
                _position(lat=float(i), lon=float(i), client_id="rl-car-3"),
                namespace="/chasemapper",
            )

        history_len = len(horusmapper.client_car_tracks["rl-car-3"]["track"].track_history)
        assert history_len == 5
    finally:
        client.disconnect(namespace="/chasemapper")


def test_device_position_rate_limit_bypassed_in_testing_mode(sio_client, monkeypatch):
    # CHASEMAPPER_TESTING=1 (the autouse fixture's default) must bypass the
    # rate limiter entirely, even with an aggressive limit configured.
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_MIN", "1")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_WINDOW_S", "60")

    client = sio_client()
    try:
        for i in range(5):
            client.emit(
                "device_position",
                _position(lat=float(i), lon=float(i), client_id="rl-car-4"),
                namespace="/chasemapper",
            )

        history_len = len(horusmapper.client_car_tracks["rl-car-4"]["track"].track_history)
        assert history_len == 5
    finally:
        client.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# POST /api/device_position - the REST equivalent of the `device_position`
#     event, used by the mobile app's background location task (no live
#     socket to rely on while backgrounded). Reuses the same
#     handle_client_car_position/udp_listener_car_callback,
#     claim_car_ownership and rate-limit machinery as the socket
#     path, anchored to a synthetic per-client_id sid ("rest:<client_id>")
#     since a plain HTTP request has no Socket.IO session id of its own.
# ---------------------------------------------------------------------------


def test_api_device_position_creates_independent_track(sio_client, app_client):
    listener = sio_client()
    try:
        resp = app_client.post(
            "/api/device_position",
            json=_position(lat=39.1, lon=-83.1, alt=300.0, client_id="rest-car", name="Alice"),
        )
        assert resp.status_code == 200
        assert resp.get_json() == {"ok": True}

        assert "rest-car" in horusmapper.client_car_tracks
        entry = horusmapper.client_car_tracks["rest-car"]
        assert entry["name"] == "Alice"
        state = entry["track"].get_latest_state()
        assert (state["lat"], state["lon"], state["alt"]) == (39.1, -83.1, 300.0)

        events = _telemetry_events(listener)
        assert len(events) == 1
        assert events[0]["car_id"] == "rest-car"
    finally:
        listener.disconnect(namespace="/chasemapper")


def test_api_device_position_without_client_id_updates_primary_car_track(app_client):
    assert horusmapper.car_track.get_latest_state() is None

    resp = app_client.post("/api/device_position", json=_position(lat=1.0, lon=2.0, alt=3.0))
    assert resp.status_code == 200

    state = horusmapper.car_track.get_latest_state()
    assert (state["lat"], state["lon"], state["alt"]) == (1.0, 2.0, 3.0)
    assert "rest-car" not in horusmapper.client_car_tracks


def test_api_device_position_rejects_when_owned_by_active_socket_connection(sio_client, app_client):
    owner = sio_client()
    try:
        owner.emit(
            "device_position", _position(lat=1.0, lon=1.0, client_id="carX"), namespace="/chasemapper"
        )

        resp = app_client.post(
            "/api/device_position", json=_position(lat=9.0, lon=9.0, client_id="carX")
        )
        assert resp.status_code == 409

        # Owner's position (not the rejected REST update) must be what's stored.
        state = horusmapper.client_car_tracks["carX"]["track"].get_latest_state()
        assert (state["lat"], state["lon"]) == (1.0, 1.0)
    finally:
        owner.disconnect(namespace="/chasemapper")


def test_api_device_position_accepted_once_socket_owner_disconnects(sio_client, app_client):
    owner = sio_client()
    owner.emit("device_position", _position(lat=1.0, lon=1.0, client_id="carY"), namespace="/chasemapper")
    owner.disconnect(namespace="/chasemapper")

    # release_car_ownership (run on the socket disconnect handler)
    # frees the lease immediately - a REST update right after should succeed
    # without waiting out OWNERSHIP_GRACE_S.
    resp = app_client.post("/api/device_position", json=_position(lat=5.0, lon=5.0, client_id="carY"))
    assert resp.status_code == 200

    state = horusmapper.client_car_tracks["carY"]["track"].get_latest_state()
    assert (state["lat"], state["lon"]) == (5.0, 5.0)


def test_api_device_position_invalid_body_returns_400(app_client):
    resp = app_client.post("/api/device_position", json=["not", "an", "object"])
    assert resp.status_code == 400
    assert "error" in resp.get_json()


def test_api_device_position_auth_required_rejects_missing_key(app_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    resp = app_client.post("/api/device_position", json=_position(client_id="authcar"))
    assert resp.status_code == 401
    assert "authcar" not in horusmapper.client_car_tracks


def test_api_device_position_auth_required_accepts_correct_key(app_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret-key")

    resp = app_client.post(
        "/api/device_position",
        json=_position(client_id="authcar"),
        headers={"X-API-Key": "s3cret-key"},
    )
    assert resp.status_code == 200


# ---------------------------------------------------------------------------
# Rate limiting is bucketed per (ip, client_id), not just per ip - so
#     several real people behind one shared IP/NAT don't throttle each
#     other out of one bucket, while a coarser per-IP backstop still catches
#     one address minting many fake client_ids.
# ---------------------------------------------------------------------------


def test_rate_limit_is_per_client_id_not_shared_across_ip(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_MIN", "3")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_WINDOW_S", "60")
    # Generous backstop so it doesn't interfere with this test.
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_IP_PER_MIN", "1000")

    alice = sio_client()
    bob = sio_client()
    try:
        # Both connections share a source IP (the test client), but each is a
        # distinct person (client_id). Each should get their own full quota.
        for i in range(3):
            alice.emit("device_position", _position(lat=float(i), lon=float(i), client_id="alice"), namespace="/chasemapper")
        for i in range(3):
            bob.emit("device_position", _position(lat=float(i), lon=float(i), client_id="bob"), namespace="/chasemapper")

        assert len(horusmapper.client_car_tracks["alice"]["track"].track_history) == 3
        assert len(horusmapper.client_car_tracks["bob"]["track"].track_history) == 3
    finally:
        alice.disconnect(namespace="/chasemapper")
        bob.disconnect(namespace="/chasemapper")


def test_rate_limit_per_ip_backstop_still_applies_across_many_client_ids(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_ENABLED", "true")
    # Generous per-client_id limit so it never trips on its own here.
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_MIN", "1000")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_IP_PER_MIN", "5")
    monkeypatch.setenv("CHASEMAPPER_SOCKETIO_RATE_LIMIT_WINDOW_S", "60")

    client = sio_client()
    try:
        # One address minting a fresh client_id per update, trying to dodge
        # the per-client_id limit - the coarser per-IP backstop must still
        # cut it off.
        for i in range(8):
            client.emit(
                "device_position",
                _position(lat=float(i), lon=float(i), client_id="spammer-%d" % i),
                namespace="/chasemapper",
            )

        accepted = sum(
            1 for cid in horusmapper.client_car_tracks if cid.startswith("spammer-")
        )
        assert accepted == 5
    finally:
        client.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# Presence tracking: connected_sids / presence_update broadcasts.
# ---------------------------------------------------------------------------


def _presence_counts(client):
    return [
        pkt["args"][0]["connected"]
        for pkt in client.get_received(namespace="/chasemapper")
        if pkt["name"] == "presence_update"
    ]


def test_presence_broadcast_on_connect_and_disconnect(sio_client):
    a = sio_client()
    try:
        assert len(horusmapper.connected_sids) == 1
        _presence_counts(a)  # whether a sees its own connect broadcast depends on python-socketio

        b = sio_client()
        try:
            assert len(horusmapper.connected_sids) == 2
            assert _presence_counts(a) == [2]
        finally:
            b.disconnect(namespace="/chasemapper")

        assert len(horusmapper.connected_sids) == 1
        assert _presence_counts(a) == [1]
    finally:
        a.disconnect(namespace="/chasemapper")


def test_client_connected_sends_presence_to_that_client_only(sio_client):
    a = sio_client()
    b = sio_client()
    try:
        _presence_counts(a), _presence_counts(b)
        b.emit("client_connected", {}, namespace="/chasemapper")
        assert _presence_counts(b) == [2]
        assert _presence_counts(a) == []
    finally:
        b.disconnect(namespace="/chasemapper")
        a.disconnect(namespace="/chasemapper")


def test_presence_rejected_connection_not_counted(sio_client, monkeypatch):
    monkeypatch.setenv("CHASEMAPPER_TESTING", "0")
    monkeypatch.setenv("CHASEMAPPER_REQUIRE_API_AUTH", "true")
    monkeypatch.setenv("CHASEMAPPER_API_KEY", "s3cret")

    before = len(horusmapper.connected_sids)
    rejected = sio_client()
    try:
        assert not rejected.is_connected(namespace="/chasemapper")
        assert len(horusmapper.connected_sids) == before
    finally:
        pass


# ---------------------------------------------------------------------------
# Per-user bearing attribution: source naming and relative-bearing
#     fusion with the SUBMITTING person's own tracked position, not the
#     primary car's.
# ---------------------------------------------------------------------------


def test_absolute_manual_bearing_source_includes_submitter_name(sio_client):
    client = sio_client()
    try:
        client.emit(
            "add_manual_bearing",
            {
                "type": "BEARING",
                "bearing_type": "absolute",
                "source": "EasyBearing",
                "latitude": 10.0,
                "longitude": 20.0,
                "bearing": 90.0,
                "client_id": "bearer-1",
                "name": "VK5QI",
            },
            namespace="/chasemapper",
        )

        assert len(horusmapper.bearing_store.bearings) == 1
        _bearing = list(horusmapper.bearing_store.bearings.values())[0]
        assert _bearing["source"] == "EasyBearing: VK5QI"
        # manual_bearing_sources substring match in bearings.js keys off the
        # original "EasyBearing" prefix still being present.
        assert "EasyBearing" in _bearing["source"]
    finally:
        client.disconnect(namespace="/chasemapper")


def test_relative_bearing_fused_with_submitters_own_position(sio_client):
    client = sio_client()
    try:
        # This person must be sharing their own position for a relative
        # bearing to be fusable at all.
        client.emit(
            "device_position",
            _position(lat=5.0, lon=6.0, client_id="bearer-2", name="Bob"),
            namespace="/chasemapper",
        )

        client.emit(
            "add_manual_bearing",
            {
                "type": "BEARING",
                "bearing_type": "relative",
                "source": "EasyBearing",
                "bearing": 45.0,
                "client_id": "bearer-2",
                "name": "Bob",
            },
            namespace="/chasemapper",
        )

        assert len(horusmapper.bearing_store.bearings) == 1
        _bearing = list(horusmapper.bearing_store.bearings.values())[0]
        assert _bearing["source"] == "EasyBearing: Bob"
        # Fused with Bob's own position (5.0, 6.0), not the primary car_track.
        assert (_bearing["lat"], _bearing["lon"]) == (5.0, 6.0)
        assert _bearing["true_bearing"] == 45.0  # heading 0 (no heading_valid) -> bearing unchanged
    finally:
        client.disconnect(namespace="/chasemapper")


def test_relative_bearing_rejected_without_known_position(sio_client):
    client = sio_client()
    try:
        client.emit(
            "add_manual_bearing",
            {
                "type": "BEARING",
                "bearing_type": "relative",
                "source": "EasyBearing",
                "bearing": 45.0,
                "client_id": "bearer-3",
                "name": "Carol",
            },
            namespace="/chasemapper",
        )

        assert len(horusmapper.bearing_store.bearings) == 0
        rejections = [
            pkt["args"][0] for pkt in client.get_received(namespace="/chasemapper")
            if pkt["name"] == "bearing_rejected"
        ]
        assert len(rejections) == 1
        assert rejections[0]["reason"] == "no_known_position"
    finally:
        client.disconnect(namespace="/chasemapper")


def test_manual_bearing_without_client_id_keeps_legacy_behaviour(sio_client):
    # Backward compat: a submission with no client_id (e.g. an older client,
    # or the primary hardware DF path) must be unaffected by any of the
    # above - source is passed through as-is, fused with the shared
    # bearing_store.current_car_position as before.
    client = sio_client()
    try:
        client.emit(
            "add_manual_bearing",
            {
                "type": "BEARING",
                "bearing_type": "absolute",
                "source": "EasyBearing",
                "latitude": 1.0,
                "longitude": 2.0,
                "bearing": 10.0,
            },
            namespace="/chasemapper",
        )

        assert len(horusmapper.bearing_store.bearings) == 1
        _bearing = list(horusmapper.bearing_store.bearings.values())[0]
        assert _bearing["source"] == "EasyBearing"
    finally:
        client.disconnect(namespace="/chasemapper")


# ---------------------------------------------------------------------------
# REST vs Socket.IO ownership of the same client_id. The mobile app's
#     background location task POSTs to /api/device_position under the
#     synthetic sid "rest:<client_id>"; when the app returns to the
#     foreground its live socket must take the car back immediately rather
#     than be locked out for OWNERSHIP_GRACE_S. A REST update must
#     still yield to an active socket owner.
# ---------------------------------------------------------------------------


def test_claim_socket_takes_over_active_rest_lease_and_cleans_bookkeeping():
    assert security.claim_car_ownership("carR", "rest:carR") is True
    # Lease is fresh (well within the grace period) but held by REST.
    assert security.claim_car_ownership("carR", "sid-socket") is True

    assert security.car_owners["carR"][0] == "sid-socket"
    assert "rest:carR" not in security.car_owners_by_sid
    assert security.car_owners_by_sid["sid-socket"] == {"carR"}


def test_claim_rest_yields_to_active_socket_lease():
    assert security.claim_car_ownership("carS", "sid-socket") is True
    assert security.claim_car_ownership("carS", "rest:carS") is False

    assert security.car_owners["carS"][0] == "sid-socket"
    assert "rest:carS" not in security.car_owners_by_sid


def test_claim_rest_can_take_stale_socket_lease(monkeypatch):
    assert security.claim_car_ownership("carT", "sid-socket") is True
    # Age the socket owner's lease past the grace period.
    _sid, _seen = security.car_owners["carT"]
    security.car_owners["carT"] = (
        _sid,
        _seen - security.OWNERSHIP_GRACE_S - 1,
    )
    assert security.claim_car_ownership("carT", "rest:carT") is True
    assert security.car_owners["carT"][0] == "rest:carT"
    assert "sid-socket" not in security.car_owners_by_sid


def test_socket_still_cannot_take_over_another_active_socket():
    assert security.claim_car_ownership("carU", "sid-a") is True
    assert security.claim_car_ownership("carU", "sid-b") is False
    assert security.car_owners["carU"][0] == "sid-a"


def test_socket_update_accepted_right_after_rest_update(sio_client, app_client):
    resp = app_client.post(
        "/api/device_position", json=_position(lat=5.0, lon=5.0, client_id="carV")
    )
    assert resp.status_code == 200

    owner = sio_client()
    try:
        owner.emit(
            "device_position", _position(lat=6.0, lon=6.0, client_id="carV"), namespace="/chasemapper"
        )
        state = horusmapper.client_car_tracks["carV"]["track"].get_latest_state()
        assert (state["lat"], state["lon"]) == (6.0, 6.0)

        # And the REST path now yields to the active socket.
        resp = app_client.post(
            "/api/device_position", json=_position(lat=7.0, lon=7.0, client_id="carV")
        )
        assert resp.status_code == 409
    finally:
        owner.disconnect(namespace="/chasemapper")
