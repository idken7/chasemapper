//
//   Project Horus - Browser-Based Chase Mapper - Utility Functions
//
//   Copyright (C) 2019  Mark Jessop <vk5qi@rfhead.net>
//   Released under GNU GPL v3 or later
//

// Color cycling for balloon traces and icons - Hopefully 4 colors should be enough for now!
var colour_values = ['blue','green','purple'];
var colour_idx = 0;

// Other chase cars' marker colours - colour cycle.
var car_colour_values = ['red', 'green', 'yellow'];
var car_colour_idx = 0;

// UI glyph from static/img/icons.svg (drawn in tools/build_icons.py). Inherits
// the surrounding text colour. Templates use the matching macro in _icons.html.
function cdIcon(name, size, className) {
    var dim = size || 18;
    return '<svg class="cd-icon' + (className ? ' ' + className : '') + '" width="' + dim + '" height="' + dim +
        '" aria-hidden="true" focusable="false"><use href="/static/img/icons.svg?v=20261224a#' + name + '"></use></svg>';
}

// Safely read the checked state of a checkbox that may have been removed from
// the current UI. Several settings toggles (chaseCarTrack, showCarSpeed,
// rangeRingsEnabled, bearingsEnabled, ...) were removed from the page during
// GUI refactors while the code still reads their state; a missing element made
// `getElementById(id).checked` throw "Cannot read properties of null". This
// returns `defaultValue` (false unless specified) when the element is absent.
function getCheckboxState(id, defaultValue) {
    var el = document.getElementById(id);
    if (!el) {
        return (typeof defaultValue === 'undefined') ? false : defaultValue;
    }
    return !!el.checked;
}

// Escape a string for safe insertion into innerHTML. Needed anywhere a
// user-chosen free-text value (chaser name, bearing source) ends up in
// rendered HTML - e.g. Leaflet's bindTooltip() and bindPopup() render
// string content as raw HTML by default, not text.
function escapeHtml(value) {
    return (value || '').toString()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// calculates look angles between two points
// format of a and b should be {lon: 0, lat: 0, alt: 0}
// returns {elevention: 0, azimut: 0, bearing: "", range: 0}
//
// based on earthmath.py
// Copyright 2012 (C) Daniel Richman; GNU GPL 3

var DEG_TO_RAD = Math.PI / 180.0;
var EARTH_RADIUS = 6371000.0;

function calculate_lookangles(a, b) {
    // degrees to radii
    a.lat = a.lat * DEG_TO_RAD;
    a.lon = a.lon * DEG_TO_RAD;
    b.lat = b.lat * DEG_TO_RAD;
    b.lon = b.lon * DEG_TO_RAD;

    var d_lon = b.lon - a.lon;
    var sa = Math.cos(b.lat) * Math.sin(d_lon);
    var sb = (Math.cos(a.lat) * Math.sin(b.lat)) - (Math.sin(a.lat) * Math.cos(b.lat) * Math.cos(d_lon));
    var bearing = Math.atan2(sa, sb);
    var aa = Math.sqrt(Math.pow(sa, 2) + Math.pow(sb, 2));
    var ab = (Math.sin(a.lat) * Math.sin(b.lat)) + (Math.cos(a.lat) * Math.cos(b.lat) * Math.cos(d_lon));
    var angle_at_centre = Math.atan2(aa, ab);

    var ta = EARTH_RADIUS + a.alt;
    var tb = EARTH_RADIUS + b.alt;
    var ea = (Math.cos(angle_at_centre) * tb) - ta;
    var eb = Math.sin(angle_at_centre) * tb;
    var elevation = Math.atan2(ea, eb) / DEG_TO_RAD;

    // Use Math.coMath.sine rule to find unknown side.
    var distance = Math.sqrt(Math.pow(ta, 2) + Math.pow(tb, 2) - 2 * tb * ta * Math.cos(angle_at_centre));

    // Give a bearing in range 0 <= b < 2pi
    bearing += (bearing < 0) ? 2 * Math.PI : 0;
    bearing /= DEG_TO_RAD;

    var value = Math.round(bearing % 90);
    value = ((bearing > 90 && bearing < 180) || (bearing > 270 && bearing < 360)) ? 90 - value : value;

    var str_bearing = "" + ((bearing < 90 || bearing > 270) ? 'N' : 'S')+ " " + value + '° ' + ((bearing < 180) ? 'E' : 'W');

    return {
        'elevation': elevation,
        'azimuth': bearing,
        'range': distance,
        'bearing': str_bearing
    };
}

// Standard great-circle (Haversine) distance in metres.
function haversineMetres(lat1, lon1, lat2, lon2){
    var dLat = (lat2 - lat1) * DEG_TO_RAD;
    var dLon = (lon2 - lon1) * DEG_TO_RAD;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
    var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return EARTH_RADIUS * c;
}

// The [lat, lon] a distance in metres along a heading (degrees true) from
// [lat, lon]. From http://www.movable-type.co.uk/scripts/latlong.html
function calculateDestination(latlng, heading, distance){
    var bearing = heading * DEG_TO_RAD;
    var arc = distance / 6378137; // equatorial radius
    var lat1 = latlng[0] * DEG_TO_RAD;
    var lat2 = Math.asin(Math.sin(lat1) * Math.cos(arc) + Math.cos(lat1) * Math.sin(arc) * Math.cos(bearing));
    var lon2 = latlng[1] + Math.atan2(
        Math.sin(bearing) * Math.sin(arc) * Math.cos(lat1),
        Math.cos(arc) - Math.sin(lat1) * Math.sin(lat2)) / DEG_TO_RAD;
    return [lat2 / DEG_TO_RAD, lon2 > 180 ? lon2 - 360 : lon2 < -180 ? lon2 + 360 : lon2];
}

// The time-sequenced transmitter ("fox") on air at `now` (ms) as
// {index, remaining (s)}, or null. `config` holds the server's time_seq_* settings.
function getActiveFox(config, now){
    if (!config.time_seq_enabled) return null;
    for (var i = 0; i < config.time_seq_times.length; i++){
        var start = config.time_seq_times[i];
        var elapsed = ((now - start) / 1000) % config.time_seq_cycle;
        if (start > 0 && elapsed < config.time_seq_active){
            return {index: i, remaining: config.time_seq_active - elapsed};
        }
    }
    return null;
}

// 27586 -> "27,586"
function formatNumber(value, decimals){
    return value.toLocaleString('en-US', {minimumFractionDigits: decimals || 0, maximumFractionDigits: decimals || 0});
}

function isImperial(){
    return chase_config.unitselection === 'imperial';
}

// Ground distance in the user's units, short distances in ft/m.
function formatDistance(metres){
    if (isImperial()){
        return metres > (chase_config.switch_miles_feet || 400) ?
            formatNumber(metres * 0.000621371, 1) + ' mi' : formatNumber(metres * 3.28084) + ' ft';
    }
    return metres >= 1000 ? formatNumber(metres / 1000, 1) + ' km' : formatNumber(metres) + ' m';
}

function formatAltitude(metres){
    metres = parseFloat(metres);
    if (isNaN(metres)) return '—';
    return isImperial() ? formatNumber(metres * 3.28084) + ' ft' : formatNumber(metres) + ' m';
}

function formatVerticalRate(metresPerSecond){
    metresPerSecond = parseFloat(metresPerSecond);
    if (isNaN(metresPerSecond)) return '—';
    return isImperial() ? formatNumber(metresPerSecond * 196.850394) + ' ft/min' : formatNumber(metresPerSecond, 1) + ' m/s';
}

function formatSpeed(metresPerSecond){
    metresPerSecond = parseFloat(metresPerSecond);
    if (isNaN(metresPerSecond)) return '—';
    return isImperial() ? formatNumber(metresPerSecond * 2.236936) + ' mph' : formatNumber(metresPerSecond * 3.6) + ' km/h';
}

// "1.2 km" with the unit set smaller than the number.
function quantityHtml(text){
    return escapeHtml(text).replace(/ ([a-z/]+)/g, '<span class="unit"> $1</span>');
}

// Closest vertex of a [[lat, lon], ...] path to a point.
function nearestPathVertex(path, lat, lon){
    var nearest = {index: -1, distance: Infinity};
    path.forEach(function(p, i){
        var distance = haversineMetres(lat, lon, p[0], p[1]);
        if (distance < nearest.distance) nearest = {index: i, distance: distance};
    });
    return nearest;
}

// "42.3, -83.7" -> [42.3, -83.7], or null when it isn't a valid position.
function parseLatLon(text){
    var parts = text.split(',').map(function(s){ return s.trim() === '' ? NaN : Number(s); });
    var valid = parts.length === 2 && Math.abs(parts[0]) <= 90 && Math.abs(parts[1]) <= 180;
    return valid ? parts : null;
}

// Append a point to a plain path-point array while keeping its length
// bounded, so a multi-hour session (balloon flight, or a chase-car track
// spanning the whole drive) doesn't grow the track - and the browser's
// per-point render/pan/zoom cost - without limit. Trims in batches (only
// once the track is `overshoot` points past the cap) rather than on every
// call, so the O(n) rebuild this requires stays rare instead of running on
// every single message. Mutates `pathPoints` in place.
function addBoundedLatLng(pathPoints, latlng, maxPoints, overshoot) {
    maxPoints = maxPoints || 8000;
    overshoot = overshoot || Math.max(200, Math.round(maxPoints * 0.05));
    pathPoints.push(latlng);
    if (pathPoints.length > maxPoints + overshoot) {
        pathPoints.splice(0, pathPoints.length - maxPoints);
    }
    return pathPoints;
}
