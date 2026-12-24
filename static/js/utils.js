//
//   Project Horus - Browser-Based Chase Mapper - Utility Functions
//
//   Copyright (C) 2019  Mark Jessop <vk5qi@rfhead.net>
//   Released under GNU GPL v3 or later
//

// Color cycling for balloon traces and icons - Hopefully 4 colors should be enough for now!
var colour_values = ['blue','green','purple'];
var colour_idx = 0;

// Create a set of icons for the different colour values.
var balloonAscentIcons = {};
var balloonDescentIcons = {};
var balloonLandingIcons = {};
var balloonPayloadIcons = {};

// Habitat (or APRS?) sourced chase car icons - colour cycle. Declared
// unconditionally (unlike the L.icon objects below) since car.js reads
// car_colour_values/car_colour_idx directly for colour-naming, independent
// of which map engine is active.
var car_colour_values = ['red', 'green', 'yellow'];
var car_colour_idx = 0;
var habitat_car_icons = {};
var habitat_car_icons_flipped = {};

// TODO: Make these /static URLS be filled in with templates (or does it not matter?)
//
// Guarded on `L` existing: this file is shared with bearing_entry.html/oclock.html,
// which still render with Leaflet and need these as real L.icon objects. The main
// map (index.html) doesn't load Leaflet any more and renders balloon/car markers
// directly as Cesium billboards (see cesium-map.js), so this block is simply
// skipped there rather than throwing on the undefined `L`.
if (typeof L !== 'undefined'){
for (var _col in colour_values){
	balloonAscentIcons[colour_values[_col]] =  L.icon({
        iconUrl: "/static/img/balloon-" + colour_values[_col] + '.png',
        iconSize: [46, 85],
        iconAnchor: [23, 83]
    });
    balloonDescentIcons[colour_values[_col]] = L.icon({
	    iconUrl: "/static/img/parachute-" + colour_values[_col] + '.png',
	    iconSize: [46, 85],
	    iconAnchor: [23, 83]
    });
    balloonLandingIcons[colour_values[_col]] = L.icon({
        iconUrl: "/static/img/target-" + colour_values[_col] + '.png',
        iconSize: [26, 26],
        iconAnchor: [13, 13]
    });
    balloonPayloadIcons[colour_values[_col]] = L.icon({
        iconUrl: "/static/img/payload-" + colour_values[_col] + '.png',
        iconSize: [26, 26],
        iconAnchor: [13, 24]
    });
}

// Burst Icon
var burstIcon = L.icon({
    iconUrl: "/static/img/balloon-pop.png",
    iconSize: [26,26],
    iconAnchor: [13,13]
});

// Abort prediction icon (red)
var abortIcon = L.icon({
    iconUrl: "/static/img/target-red.png",
    iconSize: [26,26],
    iconAnchor: [13,13]
});

// Icons for our own chase car.
var carIcon = L.icon({
    iconUrl: "/static/img/car-blue.png",
    iconSize: [56,37],
    iconAnchor: [28,18]
});

var carIconFlip = L.icon({
    iconUrl: "/static/img/car-blue-flip.png",
    iconSize: [56,37],
    iconAnchor: [28,18]
});

// Home Icon.
var homeIcon = L.icon({
    iconUrl: '/static/img/antenna-green.png',
    iconSize: [26, 34],
    iconAnchor: [13, 34]
});

for (var _col in car_colour_values){
    habitat_car_icons[car_colour_values[_col]] = L.icon({
    iconUrl: "/static/img/car-"+car_colour_values[_col]+".png",
    iconSize: [56,37],
    iconAnchor: [28,18]
    });

    habitat_car_icons_flipped[car_colour_values[_col]] = L.icon({
    iconUrl: "/static/img/car-"+car_colour_values[_col]+"-flip.png",
    iconSize: [56,37],
    iconAnchor: [28,18]
    });
}
}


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
    var great_circle_distance = angle_at_centre * EARTH_RADIUS;

    ta = EARTH_RADIUS + a.alt;
    tb = EARTH_RADIUS + b.alt;
    ea = (Math.cos(angle_at_centre) * tb) - ta;
    eb = Math.sin(angle_at_centre) * tb;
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

function textToClipboard(text) {
    // Copy a string to the user's clipboard.
    // From here: https://stackoverflow.com/questions/33855641/copy-output-of-a-javascript-variable-to-the-clipboard
    var dummy = document.createElement("textarea");
    document.body.appendChild(dummy);
    dummy.value = text;
    dummy.select();
    document.execCommand("copy");
    document.body.removeChild(dummy);
}