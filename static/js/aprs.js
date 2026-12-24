//
//   Project Horus - Browser-Based Chase Mapper - APRS callsigns
//
//   The APRS panel's list, the callsign summary and prediction settings
//   dialogs, and which callsign is being followed.
//

// APRS UI state, keyed by uppercased callsign.
var aprs_telemetry_cache = {};
var aprs_last_rx_ms = {};
var aprs_refresh_pending = {};
var aprs_prediction_meta_cache = {};

var APRS_LIVE_WITHIN_MS = 60 * 1000;
// Past this age a callsign is history rather than a signal that just dropped out.
var APRS_SILENT_AFTER_MS = 60 * 60 * 1000;
var APRS_REFRESH_TIMEOUT_MS = 20 * 1000;

// `key` is the field of formatAprsTelemetryValue() shown.
var APRS_DETAIL_FIELDS = [
    {label: 'Altitude', key: 'alt'},
    {label: 'Speed', key: 'speed'},
    {label: 'Ascent', key: 'ascent'},
    {label: 'Azimuth', key: 'az'},
    {label: 'Elevation', key: 'el'},
    {label: 'Range', key: 'range'}
];

// Cache for frequently accessed DOM elements to reduce selector overhead
var _aprsListCache = null;
var _aprsStatusDotCache = null;

function getAprsListElement() {
    if (_aprsListCache === null) {
        _aprsListCache = $('#aprsList');
    }
    return _aprsListCache;
}

function getAprsStatusDotElement() {
    if (_aprsStatusDotCache === null) {
        _aprsStatusDotCache = $('#aprsStatusDot');
    }
    return _aprsStatusDotCache;
}

function normalizeCallsign(value) {
    return (value || '').toString().toUpperCase();
}

function getAprsCallsigns() {
    return (chase_config.aprs_callsigns || []).map(normalizeCallsign).filter(Boolean);
}

function findAprsRow(csKey) {
    return getAprsListElement().children().filter(function() {
        return this.getAttribute('data-callsign') === csKey;
    });
}

// ---- Formatting ------------------------------------------------------------

function parseAprsPacketTimeMs(telem) {
    var rawTime = telem && (telem.packet_time || telem.time_dt || telem.timestamp);
    return rawTime ? new Date(rawTime).getTime() : NaN;
}

function getAprsReferencePosition() {
    var car = chase_car_position.latest_data;
    if (car.length === 3) {
        return {lat: car[0], lon: car[1], alt: car[2]};
    }
    return {
        lat: parseFloat(chase_config.default_lat),
        lon: parseFloat(chase_config.default_lon),
        alt: parseFloat(chase_config.default_alt || 0)
    };
}

// The chosen timezone, or undefined for the browser's own.
function getAprsTimezone() {
    var tz = (chase_config.aprs_timezone || 'local').toString().trim();
    if (tz === '' || tz.toLowerCase() === 'local') {
        return undefined;
    }

    try {
        new Intl.DateTimeFormat(undefined, {timeZone: tz});
        return tz;
    } catch (e) {
        return undefined;
    }
}

function formatAprsTime(ms) {
    if (!isFinite(ms)) {
        return '—';
    }
    return new Date(ms).toLocaleString(undefined, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
        timeZoneName: 'short',
        timeZone: getAprsTimezone()
    });
}

function formatAprsAgeFromMs(ageMs) {
    if (!isFinite(ageMs)) {
        return '—';
    }
    // A packet stamped slightly ahead of this device's clock counts as new.
    var seconds = Math.floor(Math.max(0, ageMs) / 1000);
    if (seconds < 60) return seconds + 's';
    if (seconds < 3600) return Math.floor(seconds / 60) + 'm';
    var hours = Math.floor(seconds / 3600);
    return hours <= 48 ? hours + 'h' : Math.floor(hours / 24) + 'd';
}

function formatAprsTimeAgo(csKey) {
    return aprs_last_rx_ms.hasOwnProperty(csKey)
        ? formatAprsAgeFromMs(Date.now() - aprs_last_rx_ms[csKey]) + ' ago'
        : 'No data yet';
}

function formatAprsDuration(seconds) {
    if (!isFinite(seconds) || seconds < 0) {
        return '—';
    }

    var total = Math.floor(seconds);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;

    if (h > 0) {
        return h + 'h ' + m + 'm';
    }
    if (m > 0) {
        return m + 'm ' + s + 's';
    }
    return s + 's';
}

function formatAprsLatLon(point) {
    var lat = parseFloat(point && point[0]);
    var lon = parseFloat(point && point[1]);
    return isFinite(lat) && isFinite(lon) ? lat.toFixed(5) + ', ' + lon.toFixed(5) : '—';
}

// [lat, lon, alt] in the form calculate_lookangles() takes.
function aprsLookPoint(position) {
    return {lat: parseFloat(position[0]), lon: parseFloat(position[1]), alt: parseFloat(position[2] || 0)};
}

function formatAprsTelemetryValue(telem) {
    var out = {alt: '—', speed: '—', ascent: '—', az: '—', el: '—', range: '—'};
    if (!telem || !telem.position || telem.position.length < 3) {
        return out;
    }

    out.alt = formatAltitude(telem.position[2]);
    out.speed = formatSpeed(telem.speed);
    out.ascent = formatVerticalRate(telem.vel_v);

    var look = calculate_lookangles(getAprsReferencePosition(), aprsLookPoint(telem.position));
    if (isFinite(look.range)) {
        out.az = look.azimuth.toFixed(0) + '°';
        out.el = look.elevation.toFixed(0) + '°';
        out.range = formatDistance(look.range);
    }
    return out;
}

// ---- Status dot in the top bar -----------------------------------------------

function setAprsStatusDot(state, title) {
    getAprsStatusDotElement()
        .removeClass('aprs-status-good aprs-status-broken aprs-status-connecting')
        .addClass('aprs-status-' + state)
        .attr('title', title);
}

function updateAprsStatusIndicator() {
    var calls = getAprsCallsigns();
    var seen = calls.filter(function(csKey) { return aprs_last_rx_ms.hasOwnProperty(csKey); });

    if (calls.length === 0) {
        setAprsStatusDot('broken', 'APRS status: broken (no callsigns configured)');
    } else if (seen.length === 0) {
        setAprsStatusDot('broken', 'APRS status: broken (no APRS data yet)');
    } else if (seen.some(function(csKey) { return Date.now() - aprs_last_rx_ms[csKey] <= APRS_LIVE_WITHIN_MS; })) {
        setAprsStatusDot('good', 'APRS status: good (receiving data)');
    } else {
        setAprsStatusDot('connecting', 'APRS status: stale (no recent APRS data)');
    }
}

// ---- Callsign list -------------------------------------------------------------

// Buttons under the expanded callsign, in order. `key` names the button's class
// (aprs-<key>-btn, see APRS_BUTTON_HANDLERS) and the data-test hook.
var APRS_ACTIONS = [
    {key: 'view', label: 'View', title: 'View callsign summary'},
    {key: 'settings', label: 'Settings', title: 'Prediction settings'},
    {key: 'refresh', label: 'Refresh', title: 'Force refresh callsign'},
    {key: 'recovery', test: 'recover', label: 'Recover', title: 'Mark recovered'},
    {key: 'remove', title: 'Remove callsign', icon: 'trash'}
];

function createAprsActionButton(action, csKey) {
    return $('<button type="button">')
        .addClass('btn aprs-' + action.key + '-btn')
        .append(action.label ? $('<span>').text(action.label) : cdIcon(action.icon, 18))
        .attr({
            title: action.title,
            'aria-label': action.title + ' ' + csKey,
            'data-test': 'aprs-' + (action.test || action.key) + '-' + csKey
        });
}

function createAprsDetailGrid() {
    return $('<div>').addClass('aprs-detail-grid').append(APRS_DETAIL_FIELDS.map(function(field) {
        return $('<div>').append(
            $('<div>').addClass('aprs-detail-label').text(field.label),
            $('<div>').addClass('aprs-detail-value aprs-val-' + field.key).text('—')
        );
    }));
}

// Every callsign is a one-line summary; the followed one also shows its details
// and actions (.aprs-is-following, see updateAprsFollowIndicators).
function createAprsListItem(csKey) {
    var summary = $('<button type="button">').addClass('aprs-collapsed-row').append(
        $('<span>').addClass('aprs-staleness-light'),
        $('<span>').addClass('aprs-callsign').text(csKey),
        $('<span>').addClass('aprs-collapsed-time').text(formatAprsTimeAgo(csKey))
    );
    var follow = createAprsActionButton({key: 'follow', title: 'Follow', icon: 'follow'}, csKey);

    var details = $('<div>').addClass('aprs-row').append(
        $('<div>').addClass('aprs-meta-row').append(
            $('<span>').addClass('aprs-last-time').text('Waiting for the first packet'),
            $('<span>').addClass('aprs-location')
        ),
        createAprsDetailGrid(),
        $('<div>').addClass('aprs-actions').append(APRS_ACTIONS.map(function(action) {
            return createAprsActionButton(action, csKey);
        }))
    );

    return $('<li>').addClass('aprs-item')
        .attr({'data-callsign': csKey, 'data-test': 'aprs-item-' + csKey})
        .append($('<div>').addClass('aprs-head').append(summary, follow), details);
}

function getAprsStaleness(csKey) {
    if (!aprs_last_rx_ms.hasOwnProperty(csKey)) {
        return {name: 'silent', title: 'No APRS data yet'};
    }
    var ageMs = Date.now() - aprs_last_rx_ms[csKey];
    if (ageMs <= APRS_LIVE_WITHIN_MS) {
        return {name: 'live', title: 'Live APRS telemetry'};
    }
    if (ageMs <= APRS_SILENT_AFTER_MS) {
        return {name: 'stale', title: 'Stale APRS telemetry'};
    }
    return {name: 'silent', title: 'No recent APRS telemetry'};
}

function updateAprsRowStaleness(csKey) {
    var item = findAprsRow(csKey);
    var staleness = getAprsStaleness(csKey);
    item.find('.aprs-staleness-light').attr({'data-staleness': staleness.name, title: staleness.title});
    item.find('.aprs-collapsed-time').text(formatAprsTimeAgo(csKey));
}

function renderAprsTelemetryRow(csKey) {
    var item = findAprsRow(csKey);
    var telem = aprs_telemetry_cache[csKey];
    if (item.length === 0 || !telem) {
        return;
    }

    var values = formatAprsTelemetryValue(telem);
    item.find('.aprs-location').text(formatAprsLatLon(telem.position));
    item.find('.aprs-last-time').text(formatAprsTime(parseAprsPacketTimeMs(telem)));
    APRS_DETAIL_FIELDS.forEach(function(field) {
        item.find('.aprs-val-' + field.key).text(values[field.key]);
    });
    updateAprsRowStaleness(csKey);
}

function refreshAprsTelemetryRows() {
    getAprsCallsigns().forEach(renderAprsTelemetryRow);
}

function cacheAprsTelemetry(csKey, telem) {
    aprs_telemetry_cache[csKey] = telem;
    var packetMs = parseAprsPacketTimeMs(telem);
    if (!isNaN(packetMs)) {
        aprs_last_rx_ms[csKey] = packetMs;
    }
}

function updateAprsTelemetryRow(telem) {
    var csKey = normalizeCallsign(telem && telem.callsign);
    if (!csKey) {
        return;
    }

    cacheAprsTelemetry(csKey, telem);
    if (aprs_last_rx_ms[csKey] >= aprs_refresh_pending[csKey]) {
        finishAprsRefresh(csKey);
    }

    // Azimuth, elevation and range are measured from the car.
    if (csKey === 'CAR') {
        refreshAprsTelemetryRows();
        return;
    }

    // If APRS telemetry exists but map state has not yet been created, backfill it.
    if (!balloon_positions.hasOwnProperty(csKey)) {
        if (initial_load_complete) {
            handleTelemetry(telem);
        } else {
            pending_telemetry_updates.push(telem);
        }
    }

    renderAprsTelemetryRow(csKey);
    updateAprsFollowIndicators();
    updateAprsStatusIndicator();
}

// Feed every tracked balloon's latest packet to its APRS row.
function syncAprsRowsFromBalloons() {
    Object.keys(balloon_positions).forEach(function(callsign) {
        updateAprsTelemetryRow(balloon_positions[callsign].latest_data);
    });
}

// Rebuild the list after a config update and forget callsigns no longer in it.
function syncAprsCallsigns(previousCallsigns) {
    var calls = getAprsCallsigns();

    getAprsListElement().empty().append(calls.map(createAprsListItem));
    calls.forEach(function(csKey) {
        var balloon = balloon_positions[csKey];
        if (!aprs_telemetry_cache[csKey] && balloon && balloon.latest_data) {
            cacheAprsTelemetry(csKey, balloon.latest_data);
        }
        renderAprsTelemetryRow(csKey);
        updateAprsRowStaleness(csKey);
        setAprsRefreshBusy(csKey, aprs_refresh_pending.hasOwnProperty(csKey));
    });

    previousCallsigns.map(normalizeCallsign).forEach(function(csKey) {
        if (calls.indexOf(csKey) === -1) {
            forgetAprsCallsign(csKey);
        }
    });

    if (initial_load_complete) {
        calls.forEach(function(csKey) {
            if (!balloon_positions.hasOwnProperty(csKey) && aprs_telemetry_cache[csKey]) {
                handleTelemetry(aprs_telemetry_cache[csKey]);
            }
        });
    }

    updateAprsFollowIndicators();
    updateAprsStatusIndicator();
}

// ---- Following -------------------------------------------------------------------

function getFollowedCallsign() {
    return normalizeCallsign(balloon_currently_following || 'none');
}

function updateAprsFollowIndicators() {
    var followed = getFollowedCallsign();
    getAprsListElement().children().each(function() {
        var item = $(this);
        var csKey = item.attr('data-callsign');
        var isActive = csKey === followed;
        var title = isActive ? 'Stop following' : 'Follow';

        item.toggleClass('aprs-is-following', isActive);
        item.find('.aprs-follow-btn')
            .toggleClass('is-active', isActive)
            .attr({'aria-pressed': String(isActive), title: title, 'aria-label': title + ' ' + csKey});
        item.find('.aprs-collapsed-row').attr('aria-expanded', String(isActive));
    });
}

function setFollowedCallsign(csKey) {
    balloon_currently_following = csKey;
    // The chase follows whichever callsign is selected here.
    window.setChaseTarget(csKey);
    updateAprsFollowIndicators();

    var latest = balloon_positions[csKey] && balloon_positions[csKey].latest_data;
    if (!latest || !latest.position) {
        return;
    }
    // Show it now instead of waiting for its next packet.
    updateTelemReadoutCard(latest);
    if (!window.focusCesiumOnCallsign(csKey, {duration: 1.2, alignToFollowViewport: true})) {
        panMapToVisibleCenter(latest.position);
    }
}

function toggleFollowedCallsign(csKey) {
    if (getFollowedCallsign() !== csKey) {
        setFollowedCallsign(csKey);
        return;
    }
    balloon_currently_following = 'none';
    window.setChaseTarget('none');
    updateAprsFollowIndicators();
}

// ---- Adding, refreshing, removing ----------------------------------------------------

function addAprsCallsign(csKey) {
    if (findAprsRow(csKey).length === 0) {
        getAprsListElement().append(createAprsListItem(csKey));
        updateAprsRowStaleness(csKey);
        // Show a placeholder marker until its first packet arrives.
        if (!balloon_positions.hasOwnProperty(csKey)) {
            var ref = getAprsReferencePosition();
            add_new_balloon({
                telem: {
                    callsign: csKey,
                    position: [ref.lat, ref.lon, ref.alt],
                    vel_v: 0,
                    speed: 0,
                    max_alt: 0
                },
                path: [],
                pred_path: [],
                pred_landing: [],
                burst: [],
                abort_path: [],
                abort_landing: []
            });
        }
    }
    socket.emit('aprs_callsign_add', {callsign: csKey});

    // Only the followed callsign is expanded, so a first one is followed at once.
    if (getFollowedCallsign() === 'NONE') {
        setFollowedCallsign(csKey);
    }
    updateAprsFollowIndicators();
    updateAprsStatusIndicator();
}

function setAprsRefreshBusy(csKey, isBusy) {
    findAprsRow(csKey).find('.aprs-refresh-btn').attr('aria-busy', isBusy ? 'true' : null);
}

function requestAprsRefresh(csKey) {
    aprs_refresh_pending[csKey] = Date.now();
    setAprsRefreshBusy(csKey, true);
    socket.emit('aprs_refresh_request', {callsign: csKey});
}

function finishAprsRefresh(csKey) {
    delete aprs_refresh_pending[csKey];
    setAprsRefreshBusy(csKey, false);
}

function removeAprsCallsign(csKey) {
    forgetAprsCallsign(csKey);
    socket.emit('aprs_callsign_remove', {callsign: csKey});
}

// Drop everything this page holds about a callsign the server no longer tracks.
function forgetAprsCallsign(csKey) {
    delete aprs_telemetry_cache[csKey];
    delete aprs_last_rx_ms[csKey];
    delete aprs_refresh_pending[csKey];
    delete aprs_prediction_meta_cache[csKey];

    if ($('#aprsCallsignModal').attr('data-callsign') === csKey) {
        closeModal('aprsCallsignModal');
    }

    hideBalloon(csKey);
    delete balloon_positions[csKey];
    findAprsRow(csKey).remove();

    if (getFollowedCallsign() === csKey) {
        balloon_currently_following = 'none';
    }
    if (window.balloon_currently_chased === csKey) {
        window.setChaseTarget('none');
    }

    updateAprsFollowIndicators();
    updateAprsStatusIndicator();
}

function registerAprsSocketHandlers() {
    socket.on('aprs_refresh_complete', function(data) {
        finishAprsRefresh(normalizeCallsign(data && data.callsign));
    });
    socket.on('aprs_callsign_removed', function(data) {
        forgetAprsCallsign(normalizeCallsign(data && data.callsign));
    });
}

// ---- Prediction settings dialog --------------------------------------------------------

function openAprsPredictionSettingsModal(csKey) {
    var override = chase_config.aprs_prediction_overrides[csKey] || {};
    var burst = parseFloat(override.pred_burst);
    var descentRate = parseFloat(override.pred_desc_rate);

    $('#aprsPredictionModalTitle').text('Prediction settings for ' + csKey);
    $('#aprsPredictionBurstAlt').val((isFinite(burst) ? burst : chase_config.pred_burst).toFixed(0));
    $('#aprsPredictionDescentRate').val((isFinite(descentRate) ? descentRate : chase_config.pred_desc_rate).toFixed(1));
    $('#aprsPredictionModal').attr('data-callsign', csKey);
    openModal('aprsPredictionModal');
}

function saveAprsPredictionSettingsModal() {
    var burstAlt = parseFloat($('#aprsPredictionBurstAlt').val());
    var descentRate = parseFloat($('#aprsPredictionDescentRate').val());
    if (!(burstAlt > 0)) {
        setFieldError($('#aprsPredictionBurstAltField'), 'Enter a burst altitude above 0 m.');
        return;
    }
    if (!(descentRate > 0)) {
        setFieldError($('#aprsPredictionDescentRateField'), 'Enter a descent rate above 0 m/s.');
        return;
    }
    if (!socket.connected) {
        setFieldError($('#aprsPredictionModal .recovery-modal-footer'), 'Not connected to the server. Try again once it reconnects.');
        return;
    }

    socket.emit('aprs_prediction_override_update', {
        callsign: $('#aprsPredictionModal').attr('data-callsign'),
        pred_burst: burstAlt,
        pred_desc_rate: descentRate
    });
    closeModal('aprsPredictionModal');
}

// ---- Callsign summary dialog -------------------------------------------------------------

function cacheAprsPredictionMeta(data) {
    var csKey = normalizeCallsign(data.callsign);
    aprs_prediction_meta_cache[csKey] = {
        last_prediction_ms: Date.now(),
        pred_path_points: (data.pred_path || []).length,
        pred_landing: data.pred_landing,
        burst: data.burst,
        abort_landing: data.abort_landing
    };
}

function getAprsPredictionMeta(csKey) {
    var balloon = balloon_positions[csKey];
    if (aprs_prediction_meta_cache[csKey] || !balloon) {
        return aprs_prediction_meta_cache[csKey];
    }
    // From the archive, which doesn't say when the prediction was made.
    return {
        last_prediction_ms: NaN,
        pred_path_points: (balloon.pred_path || []).length,
        pred_landing: balloon.pred_marker,
        burst: balloon.burst_marker,
        abort_landing: balloon.abort_marker
    };
}

function estimateLandingEtaSeconds(telem, landingRange) {
    var countdown = /^(\d+):(\d+)$/.exec(telem.time_to_landing || '');
    if (countdown) {
        return Number(countdown[1]) * 60 + Number(countdown[2]);
    }
    return telem.speed > 0.5 ? landingRange / telem.speed : NaN;
}

// Values for the dialog, keyed by the end of each element's id.
function buildAprsSummary(csKey) {
    var balloon = balloon_positions[csKey];
    var telem = aprs_telemetry_cache[csKey] || (balloon && balloon.latest_data) || {};
    var values = formatAprsTelemetryValue(telem);
    var isLive = getAprsStaleness(csKey).name === 'live';
    var summary = {
        Packet: formatAprsTime(parseAprsPacketTimeMs(telem)),
        Freshness: aprs_last_rx_ms.hasOwnProperty(csKey)
            ? (isLive ? 'Fresh' : 'Stale') + ' (' + formatAprsTimeAgo(csKey) + ')'
            : 'No APRS data yet',
        Position: formatAprsLatLon(telem.position),
        Alt: values.alt,
        Speed: values.speed,
        Ascent: values.ascent,
        Az: values.az,
        El: values.el,
        Range: values.range,
        MaxAlt: formatAltitude(telem.max_alt),
        TTL: telem.time_to_landing || '—',
        PredAge: '—',
        PredTime: '—',
        PredPoints: '—',
        Landing: '—',
        LandingRange: '—',
        ETA: '—',
        Burst: '—',
        Abort: '—'
    };

    var prediction = getAprsPredictionMeta(csKey);
    if (!prediction) {
        return summary;
    }
    summary.PredAge = formatAprsAgeFromMs(Date.now() - prediction.last_prediction_ms);
    summary.PredTime = formatAprsTime(prediction.last_prediction_ms);
    summary.PredPoints = String(prediction.pred_path_points);
    summary.Landing = formatAprsLatLon(prediction.pred_landing);
    summary.Burst = formatAprsLatLon(prediction.burst);
    summary.Abort = formatAprsLatLon(prediction.abort_landing);

    if (telem.position && prediction.pred_landing && prediction.pred_landing.length >= 2) {
        var range = calculate_lookangles(aprsLookPoint(telem.position), aprsLookPoint(prediction.pred_landing)).range;
        if (isFinite(range)) {
            summary.LandingRange = formatDistance(range);
        }
        summary.ETA = formatAprsDuration(estimateLandingEtaSeconds(telem, range));
    }
    return summary;
}

function renderAprsCallsignSummaryModal(csKey) {
    $('#aprsCallsignModalTitle').text('Callsign summary: ' + csKey);
    $.each(buildAprsSummary(csKey), function(idSuffix, text) {
        $('#aprsCallsignSummary' + idSuffix).text(text);
    });
}

function openAprsCallsignSummaryModal(csKey) {
    $('#aprsCallsignModal').attr('data-callsign', csKey);
    renderAprsCallsignSummaryModal(csKey);
    openModal('aprsCallsignModal');
}

// Opens the APRS panel with one callsign's row scrolled into view and highlighted.
function showAprsPanel(callsign) {
    showSettingsPanel('aprs');

    var row = findAprsRow(normalizeCallsign(callsign));
    if (row.length === 0) {
        return;
    }
    // Once the panel has finished opening.
    setTimeout(function() {
        row[0].scrollIntoView({behavior: 'smooth', block: 'nearest'});
        row.addClass('highlight');
        setTimeout(function() { row.removeClass('highlight'); }, 2000);
    }, 300);
}

// ---- Events ----------------------------------------------------------------------------------

$(document).on('click', '#aprsAddBtn', function() {
    var csKey = normalizeCallsign($('#aprsCallInput').val().trim());
    if (csKey) {
        $('#aprsCallInput').val('');
        addAprsCallsign(csKey);
    }
});

$(document).on('keydown', '#aprsCallInput', function(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        $('#aprsAddBtn').trigger('click');
    }
});

var APRS_BUTTON_HANDLERS = {
    follow: toggleFollowedCallsign,
    view: openAprsCallsignSummaryModal,
    settings: openAprsPredictionSettingsModal,
    refresh: requestAprsRefresh,
    recovery: markPayloadRecovered,
    remove: removeAprsCallsign
};

// These stop the click from reaching the .aprs-item handler below.
$.each(APRS_BUTTON_HANDLERS, function(key, handler) {
    $(document).on('click', '.aprs-' + key + '-btn', function(e) {
        e.stopPropagation();
        handler($(this).closest('.aprs-item').attr('data-callsign'));
    });
});

// Clicking a collapsed row follows (and so expands) that callsign. On the
// expanded one the click carries on to the .aprs-item handler below.
$(document).on('click', '.aprs-collapsed-row', function(e) {
    var item = $(this).closest('.aprs-item');
    if (!item.hasClass('aprs-is-following')) {
        e.stopPropagation();
        setFollowedCallsign(item.attr('data-callsign'));
    }
});

$(document).on('click', '.aprs-item', function(e) {
    if ($(e.target).closest('.aprs-actions').length === 0) {
        openAprsCallsignSummaryModal($(this).attr('data-callsign'));
    }
});

$(document).on('click', '#aprsPredictionModalSubmitBtn', saveAprsPredictionSettingsModal);

window.setInterval(function() {
    updateAprsStatusIndicator();
    getAprsCallsigns().forEach(updateAprsRowStaleness);

    Object.keys(aprs_refresh_pending).forEach(function(csKey) {
        if (Date.now() - aprs_refresh_pending[csKey] > APRS_REFRESH_TIMEOUT_MS) {
            finishAprsRefresh(csKey);
        }
    });

    var summaryModal = $('#aprsCallsignModal');
    if (summaryModal.hasClass('is-open')) {
        renderAprsCallsignSummaryModal(summaryModal.attr('data-callsign'));
    }
}, 2000);
