//
//   Project Horus - Browser-Based Chase Mapper - Settings
//
//   Copyright (C) 2019  Mark Jessop <vk5qi@rfhead.net>
//   Released under GNU GPL v3 or later
//

// Global map settings
var parachute_min_alt = 300; // Show the balloon as a 'landed' payload below this altitude.

// Chase Mapper Configuration Parameters.
// These are dummy values which will be populated on startup.
var chase_config = {
    // Start location for the map (until either a chase car position, or balloon position is available.)
    // Default changed to Ann Arbor, MI
    default_lat: 42.2808,
    default_lon: -83.7430,

    // Predictor settings
    pred_enabled: true,  // Enable running and display of predicted flight paths.
    // Default prediction settings (actual values will be used once the flight is underway)
    pred_desc_rate: 6.0,
    pred_burst: 28000,
    pred_update_rate: 15,
    pred_model: 'Disabled',
    pred_model_time: '—',
    enable_3d_map_view: false,
    cesium_map_mode: 'standard',
    show_abort: true, // Show a prediction of an 'abort' paths (i.e. if the balloon bursts *now*)
    offline_tile_layers: [],
    habitat_call: 'N0CALL',
    aprs_prediction_overrides: {}
};

//
// Personal display settings.
//
// These are purely cosmetic/per-viewer preferences (unit selection, map
// centre, line colours/sizes, view modes, etc) that used to be pushed to the
// server and re-broadcast to every connected client - meaning one person's
// choice would silently change everyone else's screen. The server no longer
// accepts these keys at all (see CLIENT_SETTABLE_CONFIG_KEYS in
// horusmapper.py); instead each browser keeps its own copy in localStorage,
// and reapplies it on top of chase_config every time the server sends a
// settings update (see applyLocalDisplayOverrides()).
//
// (cesium_map_mode / enable_3d_map_view already have their own dedicated
// localStorage-backed handling elsewhere, so they're intentionally excluded
// here to avoid double-handling.)
var LOCAL_DISPLAY_CONFIG_KEYS = [
    'aprs_timezone',
    'bearing_color',
    'bearing_custom_color',
    'bearing_length',
    'bearing_weight',
    'bearings_only_mode',
    'chase_car_speed',
    'default_alt',
    'default_lat',
    'default_lon',
    'doa_confidence_threshold',
    'range_ring_color',
    'range_ring_custom_color',
    'range_ring_quantity',
    'range_ring_spacing',
    'range_ring_weight',
    'range_rings_enabled',
    'switch_miles_feet',
    'unitselection'
];

function getLocalDisplaySetting(key, fallback){
    try{
        var raw = localStorage.getItem('chasemapper_display_' + key);
        if (raw === null){
            return fallback;
        }
        return JSON.parse(raw);
    }catch(e){
        return fallback;
    }
}

function setLocalDisplaySetting(key, value){
    try{
        localStorage.setItem('chasemapper_display_' + key, JSON.stringify(value));
    }catch(e){ /* localStorage unavailable - ignore */ }
}

// Re-apply this browser's own saved display preferences on top of whatever
// the server just sent, so a settings broadcast from another client (or the
// server's config-file defaults) never overwrites them.
function applyLocalDisplayOverrides(){
    LOCAL_DISPLAY_CONFIG_KEYS.forEach(function(key){
        var stored = getLocalDisplaySetting(key, undefined);
        // null shouldn't legitimately occur for any of these settings - it
        // most likely means a NaN got JSON-stringified to "null" by a past
        // bug (JSON.stringify(NaN) === "null"). Treat it the same as
        // "nothing stored" rather than clobbering chase_config with it.
        if (stored !== undefined && stored !== null){
            chase_config[key] = stored;
        }
    });
}

// Persist the current value of every local display setting present in
// chase_config. Called whenever the user changes one, so it survives future
// settings broadcasts triggered by other clients.
function captureLocalDisplaySettings(){
    LOCAL_DISPLAY_CONFIG_KEYS.forEach(function(key){
        if (chase_config.hasOwnProperty(key)){
            setLocalDisplaySetting(key, chase_config[key]);
        }
    });
}

function populateTimezoneOptions() {
    var list = $('#timezoneOptions');
    if (list.length === 0 || list.children().length > 0) {
        return;
    }

    var zones = [];
    try {
        if (typeof Intl !== 'undefined' && typeof Intl.supportedValuesOf === 'function') {
            zones = Intl.supportedValuesOf('timeZone');
        }
    } catch (e) {
        zones = [];
    }

    if (zones.length === 0) {
        zones = ['UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'];
    }

    zones.forEach(function(tz) {
        list.append($('<option>').attr('value', tz));
    });
}

function setPredictorModelDisplay(model, modelTime) {
    $('#predictorModelValue').text(model || 'Disabled');
    // Progress updates carry no time; keep showing the last one.
    if (modelTime !== undefined) {
        $('#predictorModelTimeValue').text(modelTime === '—' ? '' : modelTime);
    }
}

function updatePredictorDetailsPanel(data) {
    var inputs = data && data.pred_inputs;
    if (inputs && typeof inputs === 'object' && Object.keys(inputs).length > 0) {
        $('#predAscentRateValue').text(formatVerticalRate(inputs.ascent_rate));
        $('#predDescentRateValue').text(formatVerticalRate(inputs.descent_rate));
        $('#predBurstAltitudeValue').text(formatAltitude(inputs.burst_altitude));

        var lat = parseFloat(inputs.launch_lat);
        var lon = parseFloat(inputs.launch_lon);
        $('#predLaunchPositionValue').text(
            (!isNaN(lat) && !isNaN(lon)) ? (lat.toFixed(5) + ', ' + lon.toFixed(5)) : '—'
        );

        var launchTimeText = '—';
        if (inputs.launch_time) {
            var launchDate = new Date(inputs.launch_time);
            if (!isNaN(launchDate.getTime())) {
                launchTimeText = launchDate.toISOString().replace('T', ' ').replace('.000Z', 'Z');
            }
        }
        $('#predLaunchTimeValue').text(launchTimeText);
    }

    var windProfile = (data && Array.isArray(data.wind_profile)) ? data.wind_profile : [];
    var $table = $('#windProfileTable');
    var $unavailable = $('#windProfileUnavailable');
    var $tbody = $('#windProfileTableBody');

    if (windProfile.length === 0) {
        $table.hide();
        $unavailable.show();
        return;
    }

    var sortedProfile = windProfile.slice().sort(function(a, b) {
        return (b.altitude_m || 0) - (a.altitude_m || 0);
    });

    $tbody.empty();
    sortedProfile.forEach(function(level) {
        var direction = parseFloat(level.direction_deg) || 0;
        var $row = $('<tr>');
        $row.append($('<td>').text(formatAltitude(level.altitude_m)));
        $row.append($('<td>').text(formatSpeed(level.speed_ms)));
        var $dirCell = $('<td>');
        $dirCell.append($('<span>').addClass('wind-direction-arrow').css('transform', 'rotate(' + direction + 'deg)'));
        $dirCell.append(document.createTextNode(' ' + direction.toFixed(0) + '°'));
        $row.append($dirCell);
        $tbody.append($row);
    });

    $unavailable.hide();
    $table.show();
}

function get3DMapViewEnabled() {
    try {
        var stored = localStorage.getItem('enable_3d_map_view');
        if (stored === '1' || stored === 'true') {
            return true;
        }
        if (stored === '0' || stored === 'false') {
            return false;
        }
    } catch (e) {
        // Ignore storage failures and fall through to config state.
    }

    if (typeof chase_config !== 'undefined' && chase_config.enable_3d_map_view === true) {
        return true;
    }

    return false;
}

function set3DMapViewEnabled(enabled, persistStorage) {
    var next = !!enabled;
    chase_config.enable_3d_map_view = next;

    if (persistStorage !== false) {
        try {
            localStorage.setItem('enable_3d_map_view', next ? '1' : '0');
        } catch (e) {
            // Ignore storage failures.
        }
    }

    return next;
}

function apply3DMapViewState() {
    var active = get3DMapViewEnabled();
    $('#map').toggleClass('map-3d-view', active);
    $('body').toggleClass('map-3d-view', active);
    if (typeof applyCesiumMapViewState === 'function') {
        applyCesiumMapViewState(active);
    }

    if (active && typeof window !== 'undefined' && typeof window.applyCesiumMapMode === 'function') {
        var selectedMode = null;
        try {
            selectedMode = localStorage.getItem('chasemapper_cesium_map_mode');
        } catch (e) {
            selectedMode = null;
        }
        window.applyCesiumMapMode(selectedMode || chase_config.cesium_map_mode || 'standard', {persist: false});
    }

    try {
        var $cesiumMode = $('#cesiumMapModeSelect');
        if ($cesiumMode && $cesiumMode.length) {
            $cesiumMode.prop('disabled', !active);
            $cesiumMode.attr('aria-disabled', !active);
        }
    } catch (e) {
        // ignore
    }
}

var _destructiveConfirmCallback = null;

function showDestructiveConfirmModal(title, message, confirmLabel, confirmCallback) {
    _destructiveConfirmCallback = typeof confirmCallback === 'function' ? confirmCallback : null;
    $('#destructiveConfirmModalTitle').text(title || 'Confirm Action');
    $('#destructiveConfirmModalMessage').text(message || 'Are you sure?');
    $('#destructiveConfirmModalSubmitBtn').text(confirmLabel || 'Confirm');

    openModal('destructiveConfirmModal');
}

function populateCesiumMapModeSelect() {
    var select = $('#cesiumMapModeSelect');
    if (select.length === 0) {
        return;
    }

    var modes = [];
    if (typeof window !== 'undefined' && typeof window.getCesiumMapModes === 'function') {
        try {
            modes = window.getCesiumMapModes();
        } catch (e) {
            modes = [];
        }
    }

    if (!Array.isArray(modes) || modes.length === 0) {
        modes = [{id: 'standard', label: 'Standard (OSM)'}];
    }

    select.empty();
    modes.forEach(function(mode) {
        if (!mode || !mode.id) {
            return;
        }
        select.append($('<option>').attr('value', mode.id).text(mode.label || mode.id));
    });

    var selectedMode = null;
    try {
        selectedMode = localStorage.getItem('chasemapper_cesium_map_mode');
    } catch (e) {
        selectedMode = null;
    }
    if (!selectedMode) {
        selectedMode = chase_config.cesium_map_mode || 'standard';
    }

    var hasSelected = modes.some(function(mode) {
        return mode && mode.id === selectedMode;
    });
    if (!hasSelected) {
        selectedMode = modes[0].id;
    }

    select.val(selectedMode);
}

function getButtonGroupValue(groupSelector) {
    var active = $(groupSelector).find('.button-select-btn.is-active').first();
    return active.length > 0 ? active.data('value') : null;
}

function setButtonGroupValue(groupSelector, value) {
    var buttons = $(groupSelector).find('button');
    buttons.removeClass('is-active').attr('aria-pressed', 'false');
    buttons.each(function() {
        var buttonValue = $(this).data('value');
        if ((buttonValue || '').toString() === (value || '').toString()) {
            $(this).addClass('is-active').attr('aria-pressed', 'true');
        }
    });
}

function serverSettingsUpdate(data){
    // Accept a json blob of settings data from the client, and update our local store.
    var previousAprsCallsigns = chase_config.aprs_callsigns || [];
    chase_config = data;
    // `data` is the server's shared config, which only ever holds config-file
    // defaults for personal display settings (the server no longer accepts
    // client changes to them). Re-apply this browser's own saved choices on
    // top so they aren't overwritten by that default, or by another client's
    // unrelated settings change triggering this same broadcast.
    applyLocalDisplayOverrides();
    if (typeof chase_config.pred_model_time !== 'string') {
        chase_config.pred_model_time = '—';
    }
    if (!chase_config.aprs_prediction_overrides || typeof chase_config.aprs_prediction_overrides !== 'object') {
        chase_config.aprs_prediction_overrides = {};
    }
    // Update a few fields based on this data.
    setPredictorModelDisplay(chase_config.pred_model, chase_config.pred_model_time);
    $('#burstAlt').val(chase_config.pred_burst.toFixed(0));
    $('#descentRate').val(chase_config.pred_desc_rate.toFixed(1));
    $('#predUpdateRate').val(chase_config.pred_update_rate.toFixed(0));
    $('#habitatUpdateRate').val(chase_config.habitat_update_rate.toFixed(0));
    $("#predictorEnabled").prop('checked', chase_config.pred_enabled);
    $("#habitatUploadEnabled").prop('checked', chase_config.habitat_upload_enabled);
    $("#showOtherCars").prop('checked', chase_config.habitat_upload_enabled);
    $("#habitatCall").val(chase_config.habitat_call);
    $("#abortPredictionEnabled").prop('checked', chase_config.show_abort);

    // Range ring settings.
    $('#ringQuantity').val(chase_config.range_ring_quantity.toFixed(0));
    $('#ringSpacing').val(chase_config.range_ring_spacing.toFixed(0));
    $('#ringWeight').val(chase_config.range_ring_weight.toFixed(1));
    $('#ringColorSelect').val(chase_config.range_ring_color);
    $('#ringCustomColor').val(chase_config.range_ring_custom_color);
    $('#rangeRingsEnabled').prop('checked', chase_config.range_rings_enabled);
    setButtonGroupValue('#unitSelection', localStorage.getItem('chasemapper_units') || chase_config.unitselection || 'metric');
    $('#timezoneSelection').val(chase_config.aprs_timezone || 'local');
    populateTimezoneOptions();
    setButtonGroupValue('#themeSelect', localStorage.getItem('chasemapper_theme') || 'dark');
    if (typeof populateCesiumMapModeSelect === 'function') {
        populateCesiumMapModeSelect();
    }
    setButtonGroupValue('#cameraAngleGroup', (typeof get2DMode === 'function' && get2DMode()) ? '2d' : '3d');
    
    // Chase Car Speedometer
    $('#showCarSpeed').prop('checked', chase_config.chase_car_speed);

    $('#aprsPollInterval').val(chase_config.aprs_poll_interval || 30);
    apply3DMapViewState();
    // The bearing page has no APRS list.
    if (typeof syncAprsCallsigns === 'function') {
        syncAprsCallsigns(previousAprsCallsigns);
    }

    // Bearing settings
    $('#bearingLength').val(chase_config.bearing_length.toFixed(0));
    $('#bearingWeight').val(chase_config.bearing_weight.toFixed(1));
    $('#bearingColorSelect').val(chase_config.bearing_color);
    $('#bearingCustomColor').val(chase_config.bearing_custom_color);
    $('#bearingMaximumAge').val((chase_config.max_bearing_age/60.0).toFixed(0));
    $('#bearingConfidenceThreshold').val(chase_config.doa_confidence_threshold.toFixed(1));

    $('#bearingsOnlyMode').prop('checked', chase_config.bearings_only_mode);
    if (typeof toggleBearingsOnlyMode === 'function') { toggleBearingsOnlyMode(); }

    // Clear and populate the profile selection.
    $('#profileSelect').children('option:not(:first)').remove();

    Object.keys(chase_config.profiles).forEach(function(name) {
        $('#profileSelect').append($('<option>').val(name).text(name));
    });
    $("#profileSelect").val(chase_config.selected_profile);

    // Update version
    $('#chasemapper_version').html(chase_config.version);

}

function clientSettingsUpdate(){
	// Read in changes to user-modifiable settings that are currently present in the UI.
	var _predictorEnabled = document.getElementById("predictorEnabled");
    if (_predictorEnabled) {
        chase_config.pred_enabled = _predictorEnabled.checked;
    }

    var _abortPredictionEnabled = document.getElementById("abortPredictionEnabled");
    if (_abortPredictionEnabled) {
        chase_config.show_abort = _abortPredictionEnabled.checked;
    }

    var _habitatUploadEnabled = document.getElementById("habitatUploadEnabled");
    if (_habitatUploadEnabled) {
        chase_config.habitat_upload_enabled = _habitatUploadEnabled.checked;
    }

    if ($('#habitatCall').length > 0) {
        chase_config.habitat_call = $('#habitatCall').val();
    }

    chase_config.unitselection = getButtonGroupValue('#unitSelection') || 'metric';
    if ($('#timezoneSelection').length > 0) {
        chase_config.aprs_timezone = $('#timezoneSelection').val().trim() || 'local';
    }

    // Attempt to parse the text field values.
    var _burst_alt = parseFloat($('#burstAlt').val());
    if ($('#burstAlt').length > 0 && isNaN(_burst_alt) == false){
        chase_config.pred_burst = _burst_alt;
    }
    var _desc_rate = parseFloat($('#descentRate').val());
    if ($('#descentRate').length > 0 && isNaN(_desc_rate) == false){
        chase_config.pred_desc_rate = _desc_rate
    }
    var _update_rate = parseInt($('#predUpdateRate').val());
    if ($('#predUpdateRate').length > 0 && isNaN(_update_rate) == false){
        chase_config.pred_update_rate = _update_rate
    }

    var _habitat_update_rate = parseInt($('#habitatUpdateRate').val());
    if ($('#habitatUpdateRate').length > 0 && isNaN(_habitat_update_rate) == false){
        chase_config.habitat_update_rate = _habitat_update_rate
    }

    // Ensure APRS tracking is enabled by default
    chase_config.aprs_enabled = true;

    // Persist this browser's own display preferences locally. They're also
    // present on chase_config below for code that reads them directly, but
    // the server ignores them entirely - they never reach other clients.
    captureLocalDisplaySettings();

    if (typeof socket !== 'undefined' && socket) {
        socket.emit('client_settings_update', chase_config);
    } else {
        console.warn('Socket is not ready; unable to send settings update.');
    }

    refreshAprsTelemetryRows();
};

$(document).on('click', '#unitSelection .button-select-btn', function(){
    var val = $(this).data('value');
    setButtonGroupValue('#unitSelection', val);
    try { localStorage.setItem('chasemapper_units', val); } catch(e) { /* ignore */ }
    clientSettingsUpdate();
    // Redraw the telemetry card now rather than on the next packet.
    var shown = (typeof balloon_positions !== 'undefined') && balloon_positions[$('#telemReadoutCallsign').text()];
    if (shown && shown.latest_data && typeof window.updateTelemReadoutCard === 'function') {
        window.updateTelemReadoutCard(shown.latest_data);
    }
});

$(document).on('change', '#timezoneSelection, #predUpdateRate', clientSettingsUpdate);

$(document).on('click', '#destructiveConfirmModalSubmitBtn', function(){
    closeModal('destructiveConfirmModal');
    if (_destructiveConfirmCallback) {
        _destructiveConfirmCallback();
    }
});

// Theme selector and use-current-location handler
$(document).on('click', '#themeSelect .button-select-btn', function(){
    var val = $(this).data('value');
    setButtonGroupValue('#themeSelect', val);
    localStorage.setItem('chasemapper_theme', val);
    applyTheme(val === 'dark');
});

// Camera angle (2D top-down / 3D tilted) — replaces the old floating
// map button; toggles the Cesium camera pitch via cesium-map.js.
$(document).on('click', '#cameraAngleGroup .button-select-btn', function(){
    var val = $(this).data('value');
    setButtonGroupValue('#cameraAngleGroup', val);
    if (val === '2d') {
        if (typeof set2DMode === 'function') set2DMode();
    } else {
        if (typeof set3DMode === 'function') set3DMode();
    }
});

$(document).on('change', '#cesiumMapModeSelect', function(){
    var mode = ($(this).val() || '').toString();
    if (!mode) {
        return;
    }

    chase_config.cesium_map_mode = mode;
    try {
        localStorage.setItem('chasemapper_cesium_map_mode', mode);
    } catch (e) {
        // ignore storage failures
    }

    if (typeof window !== 'undefined' && typeof window.applyCesiumMapMode === 'function') {
        window.applyCesiumMapMode(mode, {persist: false});
    }
});

$(document).on('click', '#useCurrentLocation', function(){
    if (navigator && navigator.geolocation){
        navigator.geolocation.getCurrentPosition(function(pos){
            $('#currentLocationDisplay').text(pos.coords.latitude.toFixed(5)+', '+pos.coords.longitude.toFixed(5));
            chase_config.default_lat = pos.coords.latitude;
            chase_config.default_lon = pos.coords.longitude;
            clientSettingsUpdate();
            if (typeof window !== 'undefined' && typeof window.syncAllCesiumStateFromStore === 'function') {
                window.syncAllCesiumStateFromStore();
            }
        }, function(err){ alert('Unable to get location: '+(err && err.message)); });
    } else {
        alert('Geolocation not available');
    }
});

// Manual apply location
$(document).on('click', '#applyLocation', function(){
    var lat = parseFloat($('#currentLat').val());
    var lon = parseFloat($('#currentLon').val());
    if (isNaN(lat) || isNaN(lon)){
        alert('Please enter valid numeric latitude and longitude');
        return;
    }
    $('#currentLocationDisplay').text(lat.toFixed(5)+', '+lon.toFixed(5));
    chase_config.default_lat = lat;
    chase_config.default_lon = lon;
    clientSettingsUpdate();
    if (typeof window !== 'undefined' && typeof window.syncAllCesiumStateFromStore === 'function') {
        window.syncAllCesiumStateFromStore();
    }
});

$(document).on('change', '#aprsPollInterval', function(){
    var v = parseInt($('#aprsPollInterval').val());
    if (!isNaN(v)){
        chase_config.aprs_poll_interval = v;
        clientSettingsUpdate();
        updateAprsStatusIndicator();
    }
});
