#
#   Access policy for the web server: API-key auth, per-IP rate limiting, and
#   the chase-car ownership lease.
#
#   REST and Socket.IO share one policy (CHASEMAPPER_API_KEY and
#   CHASEMAPPER_REQUIRE_API_AUTH), so there is a single answer to "who can do
#   what". Flask-SocketIO (in the threading async mode this app runs under)
#   preserves the handshake's Flask request context for the lifetime of a
#   connection, so the request helpers here work inside socket event handlers
#   too: a client supplies its key once, as an `api_key` query param at connect.
#
import hmac
import ipaddress
import math
import os
import time
from collections import deque
from threading import Lock

import flask

# Externally reachable endpoints that need the API key. The value is the default
# per-IP requests per minute, or None if the endpoint does its own limiting.
GUARDED_ENDPOINTS = {
    # Route computation is more expensive than state reads.
    "/api/route": 60,
    "/api/latest_route": 240,
    "/api/mobile_state": 120,
    # Limited per (IP, client_id) - see consume_device_position_rate_limit().
    "/api/device_position": None,
    # Flight/bearing data and server config, fetched once per page load and on
    # reconnect - generous enough for a flapping mobile connection, still a cap
    # on scraping.
    "/get_config": 60,
    "/get_telemetry_archive": 60,
    "/get_bearings": 60,
    # Each call can start a multi-hundred-MB GFS download.
    "/download_model": 5,
}

_ON = ("1", "true", "yes", "on")
_OFF = ("0", "false", "no", "off")


def _env_flag(name, default=False):
    value = os.environ.get(name, "").strip().lower()
    if value in _ON:
        return True
    if value in _OFF:
        return False
    return default


def _env_positive_int(name, default):
    try:
        parsed = int(os.environ.get(name, ""))
    except ValueError:
        return default
    return parsed if parsed > 0 else default


def testing_mode():
    """Return True when the app is running in testing mode.

    Tests set `CHASEMAPPER_TESTING=1` to enable test-only endpoints and to skip
    auth and rate limiting.
    """
    return os.environ.get("CHASEMAPPER_TESTING", "").lower() in ("1", "true", "yes")


#
# API-key auth
#


def client_ip():
    # Only honour X-Forwarded-For when explicitly enabled (i.e. the server is
    # actually behind a trusted reverse proxy). Otherwise a client can spoof the
    # header to appear on a private network (bypassing auth) or to evade the
    # per-IP rate limiter.
    if _env_flag("CHASEMAPPER_TRUST_PROXY"):
        forwarded = flask.request.headers.get("X-Forwarded-For", "")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return (flask.request.remote_addr or "").strip()


def _is_private_ip(ip_text):
    try:
        ip_obj = ipaddress.ip_address(ip_text)
    except ValueError:
        # Unknown/invalid addresses are treated as non-private.
        return False
    return ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local


def configured_api_key(config):
    """The environment variable has precedence; the config file is a fallback."""
    env_key = os.environ.get("CHASEMAPPER_API_KEY", "").strip()
    return env_key or str(config.get("api_access_key", "")).strip()


def keys_match(provided_key, configured_key):
    """Constant-time API key comparison. An empty/unset configured key never
    matches anything (including an empty provided key)."""
    if not configured_key or not provided_key:
        return False
    return hmac.compare_digest(str(provided_key).encode("utf-8"), str(configured_key).encode("utf-8"))


def request_api_key():
    # Header first, query fallback.
    header_key = (flask.request.headers.get("X-API-Key", "") or "").strip()
    return header_key or (flask.request.args.get("api_key", "") or "").strip()


def _auth_required(ip, configured_key):
    # CHASEMAPPER_REQUIRE_API_AUTH, when a key is configured:
    #   auto (default): require it only from non-private IPs.
    #   true: require it from everyone.
    #   false: disable API-key checks.
    mode = os.environ.get("CHASEMAPPER_REQUIRE_API_AUTH", "auto").strip().lower()
    if not configured_key or mode in _OFF:
        return False
    return mode in _ON or not _is_private_ip(ip)


def request_authorised(config):
    """Whether the current request or Socket.IO connection satisfies the policy."""
    if testing_mode():
        return True
    key = configured_api_key(config)
    return not _auth_required(client_ip(), key) or keys_match(request_api_key(), key)


#
# Rate limiting
#

rate_limit_lock = Lock()
rate_limit_buckets = {}  # "ip:bucket_name" -> deque of request times
# Every distinct bucket ever seen gets its own entry above, so periodically
# sweep out the ones that have gone quiet, or a long-running server accumulates
# one forever per visitor. A bucket's deque is never left empty (trimming is
# always followed by an append, or by a refusal that leaves entries), so
# "abandoned" means its most recent request is older than this, regardless of
# its own (possibly much shorter) window.
RATE_LIMIT_BUCKET_STALE_S = 3600
RATE_LIMIT_SWEEP_INTERVAL = 500
_calls_since_sweep = 0


def consume_rate_limit(ip, bucket_name, limit, window_s):
    """Record a request. Returns (True, 0), or (False, retry_after_s) if the
    bucket is already full."""
    global _calls_since_sweep
    now = time.time()
    bucket_key = f"{ip}:{bucket_name}"

    with rate_limit_lock:
        dq = rate_limit_buckets.setdefault(bucket_key, deque())

        # Drop entries outside window.
        cutoff = now - float(window_s)
        while dq and dq[0] <= cutoff:
            dq.popleft()

        if len(dq) >= limit:
            result = (False, int(max(1, math.ceil((dq[0] + window_s) - now))))
        else:
            dq.append(now)
            result = (True, 0)

        _calls_since_sweep += 1
        if _calls_since_sweep >= RATE_LIMIT_SWEEP_INTERVAL:
            _calls_since_sweep = 0
            stale_cutoff = now - RATE_LIMIT_BUCKET_STALE_S
            for key in [k for k, v in rate_limit_buckets.items() if not v or v[-1] <= stale_cutoff]:
                del rate_limit_buckets[key]

        return result


def consume_device_position_rate_limit(client_id):
    """Rate limit a position report, over either transport.

    Limited per (source IP, client_id), not just per IP, so several people
    sharing one network (e.g. a chase club on one hotspot) don't throttle each
    other out of a single bucket. A coarser per-IP backstop, deliberately
    generous, still catches one address minting many fake client_ids.

    Returns 0 if allowed, otherwise the number of seconds to wait.
    """
    if testing_mode() or not _env_flag("CHASEMAPPER_SOCKETIO_RATE_LIMIT_ENABLED", True):
        return 0
    limit = _env_positive_int("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_MIN", 120)
    window_s = _env_positive_int("CHASEMAPPER_SOCKETIO_RATE_LIMIT_WINDOW_S", 60)
    ip_limit = _env_positive_int("CHASEMAPPER_SOCKETIO_RATE_LIMIT_PER_IP_PER_MIN", limit * 20)

    ip = client_ip()
    ok, retry_after_s = consume_rate_limit(ip, "device_position:ip", ip_limit, window_s)
    if ok:
        ok, retry_after_s = consume_rate_limit(
            ip, f"device_position:{client_id or 'primary'}", limit, window_s
        )
    return retry_after_s


def check_endpoint(config):
    """`before_request` hook body: auth and rate limit GUARDED_ENDPOINTS.

    Returns an error response, or None to let the request through.
    """
    path = flask.request.path
    # Testing mode skips both, to keep test fixtures simple.
    if path not in GUARDED_ENDPOINTS or testing_mode():
        return None

    if not request_authorised(config):
        return flask.jsonify({"error": "unauthorized"}), 401

    default_limit = GUARDED_ENDPOINTS[path]
    if default_limit is None or not _env_flag("CHASEMAPPER_API_RATE_LIMIT_ENABLED", True):
        return None

    ok, retry_after_s = consume_rate_limit(
        client_ip() or "unknown",
        f"{flask.request.method}:{path}",
        _env_positive_int("CHASEMAPPER_API_RATE_LIMIT_PER_MIN", default_limit),
        _env_positive_int("CHASEMAPPER_API_RATE_LIMIT_WINDOW_S", 60),
    )
    if ok:
        return None
    response = flask.jsonify({"error": "rate limit exceeded", "retry_after_s": retry_after_s})
    response.status_code = 429
    response.headers["Retry-After"] = str(retry_after_s)
    return response


#
# Chase-car ownership lease
#
# Tracks which session ("sid") currently owns each independently tracked
# chase-car client_id, so one browser can't spoof another's live position by
# reusing its client_id while it is still connected. A lease, not a permanent
# lock: an owner that has sent nothing for longer than the grace period is
# assumed to be a dead connection (a network drop Socket.IO's ping timeout
# hasn't noticed yet - realistic on a cell connection in a moving car), and a
# reconnecting client with the same client_id may take over.
#

OWNERSHIP_GRACE_S = 20.0

# Prefix of the synthetic sid that POST /api/device_position claims under, as a
# plain HTTP request has no Socket.IO session.
REST_OWNER_SID_PREFIX = "rest:"

car_owners = {}  # client_id -> (sid, last_seen_monotonic)
car_owners_by_sid = {}  # sid -> set of client_ids
car_owners_lock = Lock()


def is_rest_owner_sid(sid):
    return isinstance(sid, str) and sid.startswith(REST_OWNER_SID_PREFIX)


def claim_car_ownership(client_id, sid):
    """Return True if `sid` is allowed to act as `client_id` right now.

    The REST transport is only a fallback for when the mobile app's live socket
    isn't usable, so a socket connection always takes over a lease held by a
    REST owner - otherwise a device returning to the foreground would have its
    socket updates rejected for up to the grace period. A REST claimant still
    yields to an active (within-grace) socket owner.
    """
    with car_owners_lock:
        owner = car_owners.get(client_id)
        if owner is not None and owner[0] != sid:
            owner_sid, last_seen = owner
            socket_takes_over_rest = is_rest_owner_sid(owner_sid) and not is_rest_owner_sid(sid)
            if not socket_takes_over_rest and (time.monotonic() - last_seen) < OWNERSHIP_GRACE_S:
                return False
            # Release the client_id from the old owner's bookkeeping.
            old_owned = car_owners_by_sid.get(owner_sid)
            if old_owned is not None:
                old_owned.discard(client_id)
                if not old_owned:
                    car_owners_by_sid.pop(owner_sid, None)
        car_owners[client_id] = (sid, time.monotonic())
        car_owners_by_sid.setdefault(sid, set()).add(client_id)
        return True


def release_car_ownership(sid):
    """Free every client_id owned by `sid` (on disconnect)."""
    with car_owners_lock:
        for client_id in car_owners_by_sid.pop(sid, ()):
            owner = car_owners.get(client_id)
            if owner is not None and owner[0] == sid:
                car_owners.pop(client_id, None)
