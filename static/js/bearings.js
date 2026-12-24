//
//   Project Horus - Browser-Based Chase Mapper - Bearing Handlers
//
//   Copyright (C) 2019  Mark Jessop <vk5qi@rfhead.net>
//   Released under GNU GPL v3 or later
//
//
//	 TODO:
//		[x] Update bearing settings on change of fields
//		[ ] Check what's up with the opacity scaling (make it properly linear)
//		[ ] Load in default values from config file on startup
//		[ ] Add compass widget to map to show latest bearing data.
//
//

var bearing_store = {};

var bearing_sources = [];

var bearings_only_mode = false;


var bearing_confidence_threshold = 5.0;
var bearing_max_age = 10*60.0;

var bearing_length = 10000;
var bearing_weight = 1.0;
var manual_bearing_weight = 5.0; // Should probably add this to a setting
var bearing_color = "#000000";
var bearing_max_opacity = 0.8;
var bearing_min_opacity = 0.1;

// If any of these tags are in the bearing source name, we consider this a 'manual' bearing and make the line thicker.
var manual_bearing_sources = ["BPI", "manual", "EasyBearing"];

// How recent a bearing has to be to count as an "active source" in the DOA
// Bearing Panel (the compass card / legend / stat readout). Deliberately
// much shorter than bearing_max_age (which only governs how long a bearing
// *line* stays visible/fading on the map, default 10 minutes) - the panel is
// meant to read as "who's live right now", not a long history.
var doa_panel_stale_after_s = 120;
var doa_panel_max_sources = 6;

// Which of the DOA panel's three views (Readings / EasyBearing / O'Clock) is
// currently showing. All three live inside the one card (renderDoaPanel()),
// switched in place by a tab strip rather than navigating to /bearing or
// /oclock. doa_panel_built_tab/doa_panel_built_warning record what's actually
// in the DOM right now, so renderDoaPanel() can tell a "just redraw the
// compass, nothing else changed" call (new bearing arrived) apart from a
// "the panel needs to be rebuilt" one (tab switch, warning state flipped) -
// EasyBearing/O'Clock hold interaction state (a dial drag's pointer capture,
// mid-drag angle) in the DOM itself, which a wholesale innerHTML replace on
// every incoming bearing would otherwise clobber.
var doa_panel_active_tab = 'readings';
var doa_panel_built_tab = null;
var doa_panel_built_warning = false;

// EasyBearing tab: current (not-yet-sent) absolute bearing shown on the dial.
var doa_eb_bearing = 0;
var doa_eb_dragging = false;

// O'Clock tab: most recent relative bearing sent from this tab, for the
// "Last: 180° (6 o'clock) · 42s" readout.
var doa_oclock_last_value = null;
var doa_oclock_last_clock = null;
var doa_oclock_last_time = null;

// Store for the latest server timestamp.
// Start out with just our own local timestamp.
var latest_server_timestamp = Date.now()/1000.0;

function updateBearingSettings(){
	// Update bearing settings, but do *not* redraw. Several of these inputs
	// were removed from the page in an earlier GUI refactor (see
	// getCheckboxState's comment in utils.js) but this function still tries
	// to read them - guard every parse against NaN/undefined and fall back
	// to the current value, so a missing control can't corrupt these (and,
	// below, can't get persisted as a broken localStorage value either).
	var _weight = parseFloat($('#bearingWeight').val());
	if (!isNaN(_weight)) bearing_weight = _weight;

	var _manual_weight = parseFloat($('#manualBearingWeight').val());
	if (!isNaN(_manual_weight)) manual_bearing_weight = _manual_weight;

	var _length_km = parseFloat($('#bearingLength').val());
	if (!isNaN(_length_km)) bearing_length = _length_km * 1000;

	var _confidence = parseFloat($('#bearingConfidenceThreshold').val());
	if (!isNaN(_confidence)) bearing_confidence_threshold = _confidence;

	var _max_age = parseFloat($('#bearingMaximumAge').val());
	if (!isNaN(_max_age)) bearing_max_age = _max_age * 60.0;

	var _min_opacity = parseFloat($('#bearingMinOpacity').val());
	if (!isNaN(_min_opacity)) bearing_min_opacity = _min_opacity;

	var _max_opacity = parseFloat($('#bearingMaxOpacity').val());
	if (!isNaN(_max_opacity)) bearing_max_opacity = _max_opacity;

	var _bearing_color = $('#bearingColorSelect').val();
	var _bearing_custom_color = $('#bearingCustomColor').val();

	if(_bearing_color == "red"){
		bearing_color = "#FF0000";
	} else if (_bearing_color == "black"){
		bearing_color = "#000000";
	} else if (_bearing_color == "blue"){
		bearing_color = "#0000FF";
	} else if (_bearing_color == "green"){
		bearing_color = "#00AA00";
	} else if (_bearing_color == "white"){
		bearing_color = "#FFFFFF";
	} else if (_bearing_color == "custom"){
		bearing_color = _bearing_custom_color;
	}
	// else: control is absent - leave bearing_color as whatever it already was.

	// Persist as personal display preferences (never sent to the server),
	// only when we actually read a valid value.
	if (typeof setLocalDisplaySetting === 'function'){
		if (!isNaN(_weight)) setLocalDisplaySetting('bearing_weight', bearing_weight);
		if (!isNaN(_length_km)) setLocalDisplaySetting('bearing_length', _length_km);
		if (!isNaN(_confidence)) setLocalDisplaySetting('doa_confidence_threshold', bearing_confidence_threshold);
		if (_bearing_color) setLocalDisplaySetting('bearing_color', _bearing_color);
		if (_bearing_custom_color) setLocalDisplaySetting('bearing_custom_color', _bearing_custom_color);
	}
}

function destroyAllBearings(){
	Object.keys(bearing_store).forEach(removeBearingLineOnCesium);

	bearing_store = {};
	//bearing_sources = [];
	renderDoaPanel();
}


// bearing.source is now sometimes a free-text name (e.g. "EasyBearing: VK5QI",
// with the name coming from a user's own chosen chaser name) rather than a
// fixed hardware label. Build the per-source filter checkbox's DOM id from a
// sanitized version of it, since jQuery's "#id" selector syntax interprets
// unescaped ':' and other special characters as CSS pseudo-selectors and
// would break/misbehave otherwise.
function bearingSourceElementId(source){
	return "bearing_source_" + (source || '').toString().replace(/[^a-zA-Z0-9_-]/g, '_');
}

// Colour-codes bearing lines by source, so if more than one person is
// submitting bearings at once (see add_manual_bearing / bearingEntry.html /
// oclock.html), whose is whose is visually distinguishable rather than every
// line rendering identically. The first source seen this session keeps
// tracking the user's own configured bearing_color setting exactly as
// before (so a single-source setup looks unchanged); each additional
// distinct source gets a fixed colour from a small palette.
var bearing_source_colours = {};
var bearing_primary_source = null;
var bearing_source_colour_idx = 0;
var bearing_source_colour_palette = ['#e74c3c', '#2ecc71', '#9b59b6', '#1abc9c', '#e67e22', '#3498db'];

function getBearingLineColour(source){
	if (bearing_primary_source === null){
		bearing_primary_source = source;
	}
	if (source === bearing_primary_source){
		return bearing_color;
	}
	if (!bearing_source_colours.hasOwnProperty(source)){
		bearing_source_colours[source] = bearing_source_colour_palette[bearing_source_colour_idx % bearing_source_colour_palette.length];
		bearing_source_colour_idx++;
	}
	return bearing_source_colours[source];
}

function bearingValid(bearing){
	// Decide if a bearing should be plotted on the map, based on user options.
	var _show_bearing = false;

	// Filter out bearings below our confidence threshold.
	if (bearing.confidence > bearing_confidence_threshold){

		if (bearing.heading_valid == false) {
			// Only show bearings which have an invalid associated hearing if the user wants them.
			_show_bearing = getCheckboxState("showStationaryBearings", false);

		} else {
			_show_bearing = true;
		}
	}

	// Disable showing of this bearing if the source is not selected
	var _sourceCheckbox = document.getElementById(bearingSourceElementId(bearing.source));
	if (_sourceCheckbox && !_sourceCheckbox.checked){
		_show_bearing = false;
	}

	return _show_bearing;
}

function addBearing(timestamp, bearing, live){


	// Handle any raw data, if we have been passed it.
	var _raw_bearing_angles = [];
	var _raw_doa = [];
	if(bearing.hasOwnProperty('raw_bearing_angles')){
		// If we have raw data provided, extract it, then delete it from the bearing object,
		// as we don't want to store this persistently.
		_raw_bearing_angles = bearing.raw_bearing_angles;
		_raw_doa = bearing.raw_doa;
		delete bearing.raw_bearing_angles;
		delete bearing.raw_doa;
	}

	//console.log(timestamp);

	bearing_store[timestamp] = bearing;

	var _fox = getActiveFox(chase_config, Date.now());
	if (_fox){
		bearing.source = bearing.source + "_Fox" + _fox.index;
	}

	if ( !bearing_sources.includes(bearing.source)){
		bearing_sources.push(bearing.source);
		// bearing.source may now contain a free-text name (see comment on
		// bearingSourceElementId above) - escape it for display, and derive
		// a sanitized id for the checkbox rather than using it verbatim.
		var _new_bearing_div_name = bearingSourceElementId(bearing.source);
		var bearing_sources_div = "<div class='paramRow'><b>Source: " + escapeHtml(bearing.source) + "</b> <input type='checkbox' class='paramSelector' id='"+_new_bearing_div_name+"'></div>";
		$("#bearing_source_selector").append(bearing_sources_div);
		$(document.getElementById(_new_bearing_div_name)).prop('checked',true);

		$(document.getElementById(_new_bearing_div_name)).on('change', function(){
			redrawBearings();
		});
	}

	drawBearingLine(timestamp);

	if ( (live == true) && (getCheckboxState("bearingsEnabled", true) == true) ){

		if(_raw_bearing_angles.length > 0){
			if(getCheckboxState("tdoaEnabled", true) == true){
				var _valid_tdoa = bearing_store[timestamp].confidence > bearing_confidence_threshold;
				bearingPlotRender(_raw_bearing_angles, _raw_doa, _valid_tdoa);
				$('#bearing_plot').show();
			}else{
				$('#bearing_plot').hide();
			}
		}
	}

	renderDoaPanel();
}


// Upserts a bearing's line on the map, or removes it while it shouldn't show.
function drawBearingLine(key){
	var _bearing = bearing_store[key];
	if (!bearingValid(_bearing) || !getCheckboxState("bearingsEnabled", true)){
		removeBearingLineOnCesium(key);
		return;
	}

	var _source = _bearing.source.toLowerCase();
	var _is_manual = manual_bearing_sources.some(function(s){ return _source.includes(s.toLowerCase()); });
	var _start = [_bearing.lat, _bearing.lon];
	syncBearingLineOnCesium(
		key,
		[_start, calculateDestination(_start, _bearing.true_bearing, bearing_length)],
		getBearingLineColour(_bearing.source),
		_is_manual ? manual_bearing_weight : bearing_weight,
		calculateBearingOpacity(key)
	);
}


function removeBearings(timestamps){
	// Remove bearings from a supplied list
	timestamps.forEach(function(item){
		if(bearing_store.hasOwnProperty(item)){
			removeBearingLineOnCesium(item);
			delete bearing_store[item];
		}
	});

}


// Recomputes each bearing line's endpoint/colour/weight/opacity and
// upserts it on the map - used both to restyle in place as lines age
// (restyleBearings, e.g. opacity fading) and to fully redraw after a
// settings change (redrawBearings, e.g. bearing_length). Recomputing the
// endpoint is cheap trig, so there's no real cost to doing it in both cases.
function redrawBearings(){
	// Update the bearing settings.
	updateBearingSettings();

	Object.keys(bearing_store).forEach(drawBearingLine);
}

function restyleBearings(){
	redrawBearings();
}


function initialiseBearings(){

	// Destroy all existing bearings
	destroyAllBearings();

	// Update the bearing settings.
	updateBearingSettings();

	// Request the bearings from the client.
    $.ajax({
          url: "/get_bearings",
          dataType: 'json',
          async: true,
          success: function(data) {

			$.each(data, function(key, value) {
                addBearing(key, value, false);
            });
          }
    });

}


function bearingUpdate(data){
	// Remove any bearings that have been requested.
	removeBearings(data.remove);
	addBearing(data.add.key, data.add, true);
}


function toggleBearingsOnlyMode(){
	// Enable-disable bearing only mode, which hides the summary and telemetry displays

	// Grab the bearing-only-mode settings.
	var bearingsOnlyModeElement = document.getElementById("bearingsOnlyMode");
	if (bearingsOnlyModeElement == null){
		return;
	}
	var _bearings_only_enabled = bearingsOnlyModeElement.checked;

	// Persist as a personal display preference (never sent to the server).
	if (typeof setLocalDisplaySetting === 'function'){
		setLocalDisplaySetting('bearings_only_mode', _bearings_only_enabled);
	}

	bearings_only_mode = _bearings_only_enabled;
}


function bearingPlotRender(angles, doa, data_valid){
	var _stroke_color, _plot_dim, _bg_color;

	// Trying a colorblind-friendly color scheme.
	if(data_valid == true){
		_stroke_color = "#1A85FF";
	} else {
		_stroke_color = "#D41159";
	}

	if(getCheckboxState("bigTDOAEnabled", false)){
		_plot_dim = 400;
	}else{
		_plot_dim = 250;
	}

	if(dark_mode == true){
		_bg_color = "none";
	} else {
		_bg_color = "ghostwhite";
	}

	var _config = {
		"data": [{
			"t": angles,// [0,45,90,135,180,215,270,315], // theta values (x axis)
			"r": doa,//[-4,-3,-2,-1,0,-1,-2,-3,-4], // radial values (y axis)
			"name": "DOA", // name for the legend
			"visible": true,
			"color": _stroke_color, // color of data element
			"opacity": 1,
			"strokeColor": _stroke_color,
			"strokeDash": "solid", // solid, dot, dash (default)
			"strokeSize": 2,
			"visibleInLegend": false,
			"geometry": "AreaChart" // AreaChart, BarChart, DotPlot, LinePlot (default)
		}],
		"layout": {
			"height": _plot_dim, // (default: 450)
			"width": _plot_dim,
			"orientation":-90,
			"showlegend": false,
			"backgroundColor": _bg_color, // "ghostwhite",
			"radialAxis": {
				"domain": µ.DATAEXTENT,
				"visible": true
			},
			"margin": { 
				"top": 20,
				"right": 20,
				"bottom": 20,
				"left": 20
			},
		}};

    micropolar.Axis() // instantiate a new axis
  .config(_config) // configure it
  .render(d3.select('#bearing_plot'));
}

function calculateBearingOpacity(bearing_timestamp){
	if(bearing_timestamp > latest_server_timestamp){
		return bearing_max_opacity;
	}else if((latest_server_timestamp - bearing_timestamp) > bearing_max_age){
		return 0.0;
	}else{
		// Calculate an appropriate opacity.
		var _opacity = bearing_max_opacity -  (latest_server_timestamp - bearing_timestamp)/bearing_max_age;

		if (_opacity < bearing_min_opacity){
			_opacity = bearing_min_opacity;
		}
		return _opacity
	}

}


// ---------------------------------------------------------------------------
// DOA Bearing Panel - the floating compass card (desktop) / collapsed pill +
// expanded sheet (mobile) showing the most recent bearing per active source.
// ---------------------------------------------------------------------------

function getActiveDoaSources(){
	// Latest bearing per source, restricted to sources heard from within
	// doa_panel_stale_after_s, newest-first, capped to doa_panel_max_sources.
	var _latest_by_source = {};
	$.each(bearing_store, function(timestamp, bearing){
		var _existing = _latest_by_source[bearing.source];
		if (!_existing || timestamp > _existing.timestamp){
			_latest_by_source[bearing.source] = {
				source: bearing.source,
				timestamp: parseFloat(timestamp),
				bearing: bearing.true_bearing,
				confidence: bearing.confidence,
				power: bearing.power,
				color: getBearingLineColour(bearing.source)
			};
		}
	});

	var _active = [];
	$.each(_latest_by_source, function(source, entry){
		if ((latest_server_timestamp - entry.timestamp) <= doa_panel_stale_after_s){
			_active.push(entry);
		}
	});

	_active.sort(function(a, b){ return b.timestamp - a.timestamp; });
	return _active.slice(0, doa_panel_max_sources);
}

function doaCompassPoint(cx, cy, radius, bearingDeg){
	var _rad = (bearingDeg || 0) * Math.PI / 180;
	return { x: cx + radius * Math.sin(_rad), y: cy - radius * Math.cos(_rad) };
}

function buildDoaCompassSvg(sources){
	var _cx = 130, _cy = 130;

	// Colours come from .doa-compass, so the dial follows the theme.
	var _svg = '<g fill="none" stroke="currentColor" stroke-opacity="0.35">' +
		'<circle cx="130" cy="130" r="35"></circle><circle cx="130" cy="130" r="70"></circle><circle cx="130" cy="130" r="100"></circle>' +
		'<path d="M130 30V230M30 130H230"></path></g>';

	$.each(sources, function(i, entry){
		var _halfAngle = 8;
		var _edge1 = doaCompassPoint(_cx, _cy, 100, entry.bearing - _halfAngle);
		var _edge2 = doaCompassPoint(_cx, _cy, 100, entry.bearing + _halfAngle);
		var _tip = doaCompassPoint(_cx, _cy, 100, entry.bearing);
		_svg += '<path d="M' + _cx + ',' + _cy + ' L' + _edge1.x.toFixed(1) + ',' + _edge1.y.toFixed(1) +
			' A100,100 0 0 1 ' + _edge2.x.toFixed(1) + ',' + _edge2.y.toFixed(1) + ' Z" fill="' + entry.color + '" opacity="0.18"></path>';
		_svg += '<line x1="' + _cx + '" y1="' + _cy + '" x2="' + _tip.x.toFixed(1) + '" y2="' + _tip.y.toFixed(1) + '" stroke="' + entry.color + '" stroke-width="2"></line>';
		_svg += '<circle cx="' + _tip.x.toFixed(1) + '" cy="' + _tip.y.toFixed(1) + '" r="4" fill="' + entry.color + '"></circle>';
	});

	_svg += '<circle cx="130" cy="130" r="3" fill="currentColor"></circle>' +
		'<g class="mono" fill="currentColor" text-anchor="middle" font-size="16">' +
		'<text x="130" y="22">N</text><text x="130" y="250">S</text><text x="244" y="136">E</text><text x="16" y="136">W</text></g>';

	return '<svg class="doa-compass" width="180" height="180" viewBox="0 0 260 260">' + _svg + '</svg>';
}

var DOA_TABS = [
	{key: 'readings', label: 'Readings'},
	{key: 'easybearing', label: 'EasyBearing'},
	{key: 'oclock', label: "O'Clock"}
];

function buildDoaTabsHtml(){
	var _html = '<div class="button-select-group doa-tab-row" role="group" aria-label="Bearing tools">';
	$.each(DOA_TABS, function(i, tab){
		_html += '<button type="button" class="button-select-btn doa-tab-btn' + (doa_panel_active_tab === tab.key ? ' is-active' : '') + '" data-doa-tab="' + tab.key + '">' + tab.label + '</button>';
	});
	_html += '</div>';
	return _html;
}

function buildDoaReadingsHtml(sources){
	if (!sources.length){
		return '<p class="doa-panel-empty">No bearings yet. Readings appear here as they arrive.</p>';
	}

	var _legendHtml = sources.map(function(entry){
		return '<div class="doa-legend-item">' +
			'<span class="doa-legend-dot" style="background:' + entry.color + '"></span>' +
			'<span class="doa-legend-label">' + escapeHtml(entry.source) + '</span>' +
			'<span class="mono">' + Math.round(entry.bearing) + '&deg;</span>' +
			'<button type="button" class="icon-btn doa-legend-clear" data-source="' + escapeHtml(entry.source) + '" aria-label="Clear bearings from ' + escapeHtml(entry.source) + '" title="Clear bearings from this source">' + cdIcon('close', 14) + '</button>' +
			'</div>';
	}).join('');

	function _statHtml(label, value, unit){
		var _text = typeof value === 'number' ? value.toFixed(0) + unit : '&mdash;';
		return '<div><div class="telem-readout-label">' + label + '</div><div class="telem-readout-value mono">' + _text + '</div></div>';
	}

	// The most recently heard source.
	var _primary = sources[0];
	return buildDoaCompassSvg(sources) +
		'<div class="doa-panel-stats">' +
			_statHtml('Bearing', _primary.bearing, '&deg;') +
			_statHtml('Confidence', _primary.confidence, '%') +
			_statHtml('Power', _primary.power, '<span class="unit"> dBm</span>') +
		'</div>' +
		'<div class="doa-panel-legend">' + _legendHtml + '</div>';
}

// Shared by the EasyBearing/O'Clock tabs: both submit via add_manual_bearing,
// which the server rejects without a known position (see 'bearing_rejected'
// / no_known_position in horusmapper.py's add_manual_bearing handler) -
// show this instead of the controls rather than letting a tap silently fail.
function buildDoaLocationWarningHtml(message){
	return '<div class="doa-warning">' +
		'<div class="doa-warning-box">' +
			cdIcon('warning', 16) +
			'<div>' +
				'<div class="doa-warning-title">Location sharing is off</div>' +
				'<div class="doa-warning-sub">' + (message || 'A bearing needs your position to be recorded. Enable sharing to continue.') + '</div>' +
			'</div>' +
		'</div>' +
		'<button type="button" id="doaEnableLocationBtn" class="btn btn-primary">Enable location sharing</button>' +
		'</div>';
}

// EasyBearing submits an *absolute* bearing anchored at the tracked chase
// car's position - unlike
// the standalone /bearing page, that position can come from the car's own
// hardware GPS feed, not just this browser's device location, so the gate
// here is "do we know where the car is" rather than my_device_position_active.
// O'Clock submits a *relative* bearing, which the server fuses with the
// SUBMITTING BROWSER's own tracked position (add_manual_bearing in
// horusmapper.py) - that only exists once this browser is itself reporting
// its position, hence the different gate.
function doaTabNeedsLocationWarning(tab){
	if (tab === 'easybearing'){
		return (typeof chase_car_position === 'undefined') || chase_car_position.latest_data.length === 0;
	}
	if (tab === 'oclock'){
		return !((typeof my_device_position_active !== 'undefined') && my_device_position_active);
	}
	return false;
}

function doaFormatBearing(deg){
	var _d = Math.round(((deg % 360) + 360) % 360);
	return ('00' + _d).slice(-3) + '&deg;';
}

function doaFormatAge(timestampMs){
	var _secs = Math.round((Date.now() - timestampMs) / 1000);
	if (_secs < 60) return _secs + 's';
	return Math.round(_secs / 60) + 'm';
}

function updateDoaEbDialUI(){
	var _handle = document.getElementById('doaEbDialHandle');
	var _readout = document.getElementById('doaEbDialReadout');
	if (_handle) _handle.setAttribute('transform', 'rotate(' + doa_eb_bearing + ' 150 150)');
	if (_readout) _readout.innerHTML = doaFormatBearing(doa_eb_bearing);
}

function setDoaEbBearing(value){
	// Whole degrees, so what is sent is exactly what the dial shows.
	doa_eb_bearing = (Math.round(value) % 360 + 360) % 360;
	updateDoaEbDialUI();
}

function doaEbAngleFromPointer(evt, svgEl){
	var _rect = svgEl.getBoundingClientRect();
	var _scale = 300 / _rect.width;
	var _x = (evt.clientX - _rect.left) * _scale;
	var _y = (evt.clientY - _rect.top) * _scale;
	var _deg = Math.atan2(_x - 150, -(_y - 150)) * 180 / Math.PI;
	return ((_deg % 360) + 360) % 360;
}

// Send a bearing from the panel, calling onSent once the server confirms it.
// index.html reports rejections, for this and every other way of sending one.
function sendDoaBearing(fields, onSent){
	emitManualBearing(fields, function(result){
		if (result === 'sent'){
			onSent();
		} else if (result === 'no_reply'){
			showAppToast('No reply from the server. Check the map before resending.', 5000);
		}
	});
}

function sendDoaEasyBearing(){
	var _bearing = doa_eb_bearing;
	sendDoaBearing({
		bearing_type: 'absolute',
		latitude: chase_car_position.latest_data[0],
		longitude: chase_car_position.latest_data[1],
		bearing: _bearing
	}, function(){
		showAppToast('Bearing sent · ' + _bearing + '°');
	});
}

function buildDoaEasyBearingHtml(){
	if (doaTabNeedsLocationWarning('easybearing')){
		return buildDoaLocationWarningHtml('EasyBearing needs a known chase car position before it can record a bearing.');
	}

	var _nudgeDeltas = [-10, -5, -1, 1, 5, 10];
	var _nudgeHtml = '';
	$.each(_nudgeDeltas, function(i, d){
		_nudgeHtml += '<button type="button" class="btn mono doa-eb-nudge-btn" data-delta="' + d + '">' + (d > 0 ? '+' : '−') + Math.abs(d) + '&deg;</button>';
	});

	return '<div class="doa-eb-wrap">' +
		'<div class="doa-eb-dial-wrap" id="doaEbDialWrap">' +
			'<svg id="doaEbDialSvg" class="doa-eb-dial-svg" viewBox="0 0 300 300">' +
				'<g fill="none" stroke="currentColor" stroke-opacity="0.35">' +
					'<circle cx="150" cy="150" r="60"></circle><circle cx="150" cy="150" r="100"></circle><circle cx="150" cy="150" r="135"></circle>' +
					'<path d="M150 15V285M15 150H285"></path>' +
				'</g>' +
				'<g class="mono" fill="currentColor" text-anchor="middle" font-size="18">' +
					'<text x="150" y="41">N</text><text x="150" y="274">S</text><text x="267" y="156">E</text><text x="33" y="156">W</text>' +
				'</g>' +
				'<g id="doaEbDialHandle" transform="rotate(' + doa_eb_bearing + ' 150 150)">' +
					'<line x1="150" y1="150" x2="150" y2="30" stroke="#FFCB05" stroke-width="3"></line>' +
					'<circle cx="150" cy="30" r="12" fill="#FFCB05" stroke="#0a0d16" stroke-width="3"></circle>' +
				'</g>' +
			'</svg>' +
			'<div id="doaEbDialReadout" class="doa-eb-dial-readout mono">' + doaFormatBearing(doa_eb_bearing) + '</div>' +
		'</div>' +
		'<div class="doa-eb-nudge-row">' + _nudgeHtml + '</div>' +
		'<button type="button" id="doaEbSendBtn" class="btn btn-primary">' +
			cdIcon('send', 16) +
			'Send bearing' +
		'</button>' +
		'</div>';
}

function updateDoaOclockLastReadout(){
	if (doa_oclock_last_value === null) return;
	$('#doaOclockLastValue').text(doa_oclock_last_value + '° (' + doa_oclock_last_clock + " o'clock)");
	$('#doaOclockLastAge').text('· ' + doaFormatAge(doa_oclock_last_time) + ' ago');
	$('#doaOclockLast').show();
}

// Refreshes the two bits of the O'Clock tab that change purely with the
// passage of time (the Fox countdown, the "sent Ns ago" age) without
// rebuilding the tab - see the module doc comment on doa_panel_built_tab for
// why a wholesale rebuild is avoided here. Only forces a rebuild on the rare
// edge where the Fox chip itself needs to appear/disappear.
function updateDoaOclockDynamic(){
	var _fox = getActiveFox(chase_config, Date.now());
	var $chip = $('#doaOclockFoxChip');

	if ((_fox !== null) !== ($chip.length > 0)){
		doa_panel_built_tab = null;
		renderDoaPanel();
		return;
	}

	if (_fox){
		$('#doaOclockFoxChipText').text('FOX ' + _fox.index + ' · ' + _fox.remaining.toFixed(1) + 's');
	}

	updateDoaOclockLastReadout();
}

function buildDoaOclockHtml(){
	if (doaTabNeedsLocationWarning('oclock')){
		return buildDoaLocationWarningHtml();
	}

	var _foxHtml = '';
	var _fox = getActiveFox(chase_config, Date.now());
	if (_fox){
		_foxHtml = '<div id="doaOclockFoxChip" class="doa-oclock-fox-chip mono">' +
			cdIcon('clock', 12) +
			'<span id="doaOclockFoxChipText">FOX ' + _fox.index + '</span>' +
			'</div>';
	}

	var _ringButtonsHtml = '';
	for (var i = 1; i <= 12; i++){
		var _bearing = (i % 12) * 30;
		var _rad = _bearing * Math.PI / 180;
		var _left = 50 + 43 * Math.sin(_rad);
		var _top = 50 - 43 * Math.cos(_rad);
		_ringButtonsHtml += '<button type="button" class="doa-oclock-btn mono" style="left:' + _left + '%;top:' + _top + '%" data-bearing="' + _bearing + '" data-clock="' + i + '" aria-label="Signal at ' + i + " o'clock\">" + i + '</button>';
	}

	var _headingVal = (typeof chase_car_position !== 'undefined' && typeof chase_car_position.heading === 'number') ? (Math.round(chase_car_position.heading) + '&deg;') : '&mdash;';

	var _lastHtml = '<div id="doaOclockLast" class="doa-oclock-last"' + (doa_oclock_last_value === null ? ' style="display:none;"' : '') + '>' +
		'<span>Last:</span>' +
		'<span id="doaOclockLastValue" class="doa-oclock-last-value mono">' + (doa_oclock_last_value !== null ? (doa_oclock_last_value + '&deg; (' + doa_oclock_last_clock + " o'clock)") : '') + '</span>' +
		'<span id="doaOclockLastAge" class="doa-oclock-last-age"></span>' +
		'</div>';

	return '<div class="doa-oclock-wrap">' +
		_foxHtml +
		'<div class="doa-oclock-ring">' +
			'<svg class="doa-oclock-ring-svg" viewBox="0 0 400 400">' +
				'<circle cx="200" cy="200" r="172" fill="none" stroke="currentColor" stroke-opacity="0.35"></circle>' +
				'<path class="doa-oclock-ahead" d="M200 74 186 104H214Z"></path>' +
			'</svg>' +
			_ringButtonsHtml +
			'<div class="doa-oclock-heading">' +
				'<div class="telem-readout-label">Heading</div>' +
				'<div id="doaOclockHeadingValue" class="telem-readout-value mono">' + _headingVal + '</div>' +
			'</div>' +
		'</div>' +
		_lastHtml +
		'</div>';
}

function renderDoaPanel(){
	var $panel = $('#doaBearingPanel');
	if ($panel.length === 0) return;

	var _sources = getActiveDoaSources();

	// Keep the mobile collapsed pill's source count fresh regardless of which
	// tab is open, without touching the rest of the panel.
	$panel.find('.doa-panel-collapsed .doa-collapsed-count').text(_sources.length);

	if (doa_panel_built_tab === doa_panel_active_tab && doa_panel_active_tab !== 'readings'){
		// EasyBearing/O'Clock tab content doesn't depend on bearing_store, so
		// skip the wholesale DOM replace a bearing_change would otherwise
		// trigger here - see the doc comment on doa_panel_built_tab. Still
		// need to notice if the location-sharing warning state flips while
		// sitting on one of these tabs.
		var _warningNow = doaTabNeedsLocationWarning(doa_panel_active_tab);
		if (_warningNow === doa_panel_built_warning){
			return;
		}
		doa_panel_built_tab = null;
	}

	var _contentHtml;
	if (doa_panel_active_tab === 'easybearing'){
		_contentHtml = buildDoaEasyBearingHtml();
	} else if (doa_panel_active_tab === 'oclock'){
		_contentHtml = buildDoaOclockHtml();
	} else {
		_contentHtml = buildDoaReadingsHtml(_sources);
	}

	doa_panel_built_tab = doa_panel_active_tab;
	doa_panel_built_warning = doaTabNeedsLocationWarning(doa_panel_active_tab);

	$panel.html(
		'<div class="doa-panel-backdrop"></div>' +
		'<button type="button" class="doa-panel-collapsed" aria-label="Show bearings">' + cdIcon('bearing', 18) +
			'DOA <span class="doa-collapsed-count mono">' + _sources.length + '</span></button>' +
		'<div class="doa-panel-full">' +
			'<div class="doa-panel-header"><span class="doa-panel-title">DOA bearings</span>' +
			'<button type="button" class="icon-btn doa-panel-close" aria-label="Close bearings">' + cdIcon('close', 16) + '</button></div>' +
			buildDoaTabsHtml() + _contentHtml + '</div>');
}

$(document).on('click', '.doa-tab-btn', function(e){
	e.stopPropagation();
	var _tab = $(this).attr('data-doa-tab');
	if (_tab === doa_panel_active_tab) return;
	doa_panel_active_tab = _tab;
	doa_panel_built_tab = null;
	renderDoaPanel();
});

$(document).on('click', '#doaEnableLocationBtn', function(e){
	e.stopPropagation();
	if (typeof startSharingMyLocation === 'function') startSharingMyLocation();
	doa_panel_built_tab = null;
	renderDoaPanel();
});

$(document).on('click', '.doa-eb-nudge-btn', function(e){
	e.stopPropagation();
	setDoaEbBearing(doa_eb_bearing + parseFloat($(this).attr('data-delta')));
});

$(document).on('click', '#doaEbSendBtn', function(e){
	e.stopPropagation();
	sendDoaEasyBearing();
});

// Drag-to-aim on the dial, delegated (rather than bound once at build time)
// so it keeps working across the targeted DOM updates above without needing
// to be re-attached - same reasoning as every other .doa-* handler here.
$(document).on('pointerdown', '#doaEbDialWrap', function(evt){
	doa_eb_dragging = true;
	var _native = evt.originalEvent;
	try { this.setPointerCapture(_native.pointerId); } catch(e){}
	setDoaEbBearing(doaEbAngleFromPointer(_native, document.getElementById('doaEbDialSvg')));
});
$(document).on('pointermove', '#doaEbDialWrap', function(evt){
	if (!doa_eb_dragging) return;
	setDoaEbBearing(doaEbAngleFromPointer(evt.originalEvent, document.getElementById('doaEbDialSvg')));
});
$(document).on('pointerup pointercancel', '#doaEbDialWrap', function(evt){
	if (!doa_eb_dragging) return;
	doa_eb_dragging = false;
	try { this.releasePointerCapture(evt.originalEvent.pointerId); } catch(e){}
});

$(document).on('click', '.doa-oclock-btn', function(e){
	e.stopPropagation();
	var $btn = $(this);
	$btn.addClass('is-flash');
	setTimeout(function(){ $btn.removeClass('is-flash'); }, 200);

	var _bearing = parseInt($btn.attr('data-bearing'), 10);
	var _clockLabel = $btn.attr('data-clock');

	sendDoaBearing({bearing_type: 'relative', bearing: _bearing}, function(){
		doa_oclock_last_value = _bearing;
		doa_oclock_last_clock = _clockLabel;
		doa_oclock_last_time = Date.now();
		updateDoaOclockLastReadout();
	});
});

// Refresh the O'Clock tab's Fox countdown / "sent Ns ago" readout every
// second while it's the active tab, same cadence as the standalone
// /oclock page's own refreshLastBearingAge interval.
setInterval(function(){
	if (doa_panel_active_tab === 'oclock'){
		updateDoaOclockDynamic();
	}
}, 1000);

$(document).on('click', '.doa-panel-collapsed', function(){
	$('#doaBearingPanel').addClass('doa-expanded');
});
$(document).on('click', '.doa-panel-close, .doa-panel-backdrop', function(){
	$('#doaBearingPanel').removeClass('doa-expanded');
});

function clearBearingSource(source){
	// Server-authoritative: wait for the 'bearing_source_removed' broadcast
	// (see the socket.on handler in index.html) to actually drop the lines,
	// rather than deleting client-side here - same pattern as
	// server_bearings_cleared/destroyAllBearings for the full-clear case.
	socket.emit('bearing_source_clear', {source: source});
}

$(document).on('click', '.doa-legend-clear', function(e){
	// Stop propagation - the legend sits inside .doa-panel-full, which on
	// mobile is itself inside the expanded panel; a stray bubble up to
	// .doa-panel-backdrop/.doa-panel-collapsed would collapse the panel.
	e.stopPropagation();
	var _source = $(this).attr('data-source');
	if (!_source) return;

	if (typeof showDestructiveConfirmModal === 'function'){
		showDestructiveConfirmModal(
			'Clear Bearings',
			"Really clear all bearing data from '" + _source + "'?",
			'Clear',
			function(){ clearBearingSource(_source); }
		);
	} else if (confirm("Really clear all bearing data from '" + _source + "'?")){
		clearBearingSource(_source);
	}
});

// Age the panel out to its empty state / refresh "how recent" styling even
// when no new bearings are arriving.
setInterval(function(){ renderDoaPanel(); }, 5000);

function updateTimeSeqClock(){
	var _fox = getActiveFox(chase_config, Date.now());
	$('#timeseq_notice').text(_fox ? 'Fox ' + _fox.index + ': ' + _fox.remaining.toFixed(1) : '');
}
