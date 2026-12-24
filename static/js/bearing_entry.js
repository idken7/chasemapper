//
//   Project Horus - Browser-Based Chase Mapper - EasyBearing page (/bearing)
//
//   Aim the dial at the signal and send it as an absolute bearing from this
//   browser's own position.
//

var BEARING_LINE_LENGTH_M = 20000;
// Around the dial's centre a tiny movement swings the angle wildly, so presses
// there are ignored. In dial SVG units (the dial is 300 across).
var DIAL_DEAD_ZONE = 40;

var DIAL_KEY_STEPS = {
    ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10
};

var current_bearing = 0;

function formatBearing(degrees){
    return String(degrees).padStart(3, '0') + '°';
}

// Pointer position on the dial as {angle, radius}, in SVG units from its centre.
function dialPolar(evt, svg){
    var rect = svg.getBoundingClientRect();
    var scale = 300 / rect.width;
    var x = (evt.clientX - rect.left) * scale - 150;
    var y = (evt.clientY - rect.top) * scale - 150;
    return {angle: Math.atan2(x, -y) * 180 / Math.PI, radius: Math.hypot(x, y)};
}

function createBearingMap(){
    var map = L.map('bearingMap', {zoomControl: false})
        .setView([chase_config.default_lat, chase_config.default_lon], 12);

    var osm_url = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    var osm_credit = '&copy; OpenStreetMap contributors';
    var layers = {
        'Dark': L.tileLayer(osm_url, {attribution: osm_credit, className: 'bp-dark-tiles'}).addTo(map),
        'OSM': L.tileLayer(osm_url, {attribution: osm_credit}),
        'OpenTopo': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
            attribution: osm_credit + ', &copy; OpenTopoMap'
        }),
        'ESRI Satellite': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            attribution: '&copy; Esri',
            maxZoom: 18
        })
    };
    if ((chase_config.thunderforest_api_key || 'none') !== 'none'){
        layers['Outdoors (Terrain)'] = L.tileLayer('https://tile.thunderforest.com/outdoors/{z}/{x}/{y}.png?apikey=' + chase_config.thunderforest_api_key, {
            attribution: osm_credit + ', &copy; Thunderforest'
        });
    }
    if ((chase_config.stadia_api_key || 'none') !== 'none'){
        layers['Alidade Smooth Dark'] = L.tileLayer('https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png?apikey=' + chase_config.stadia_api_key, {
            attribution: osm_credit + ', &copy; Stadia Maps'
        });
    }
    chase_config.offline_tile_layers.forEach(function(name){
        layers['Offline - ' + name] = L.tileLayer('/tiles/' + name + '/{z}/{x}/{y}.png');
    });

    L.control.layers(layers).addTo(map);
    L.control.zoom({position: 'topright', zoomInText: cdIcon('plus', 22), zoomOutText: cdIcon('minus', 22)}).addTo(map);
    L.easyButton(cdIcon('car', 22), function(){
        map.panTo(chase_car_position.latest_data);
    }, 'Centre on my car', 'followCarButton', {position: 'topright'}).addTo(map);

    return map;
}

function startBearingEntry(){
    var map = createBearingMap();
    var car_marker = L.marker(chase_car_position.latest_data, {
        title: 'Chase car',
        icon: L.icon({iconUrl: '/static/img/car-blue.png', iconSize: [56, 37], iconAnchor: [28, 18]})
    });
    var bearing_line = L.polyline([], {color: '#FFCB05', weight: 3, dashArray: '6 6', opacity: 0.8});

    var dial = document.getElementById('bpDial');
    var dial_svg = document.getElementById('bpDialSvg');
    var dial_handle = document.getElementById('bpDialHandle');
    var dial_readout = document.getElementById('bpDialReadout');

    function drawBearingLine(){
        var start = chase_car_position.latest_data;
        bearing_line.setLatLngs([start, calculateDestination(start, current_bearing, BEARING_LINE_LENGTH_M)]);
    }

    // Whole degrees, so what is sent is exactly what the dial shows.
    function setBearing(degrees){
        current_bearing = (Math.round(degrees) % 360 + 360) % 360;
        dial_handle.setAttribute('transform', 'rotate(' + current_bearing + ' 150 150)');
        dial_readout.textContent = formatBearing(current_bearing);
        dial.setAttribute('aria-valuenow', current_bearing);
        drawBearingLine();
    }

    $('.bp-nudge-btn').on('click', function(){
        setBearing(current_bearing + Number(this.dataset.delta));
    });

    // The whole dial face is the drag target, not just the knob: this is used
    // one-handed in a moving car.
    dial.addEventListener('pointerdown', function(evt){
        var press = dialPolar(evt, dial_svg);
        if (press.radius < DIAL_DEAD_ZONE) return;
        dial.setPointerCapture(evt.pointerId);
        setBearing(press.angle);
    });
    dial.addEventListener('pointermove', function(evt){
        if (dial.hasPointerCapture(evt.pointerId)) setBearing(dialPolar(evt, dial_svg).angle);
    });
    dial.addEventListener('keydown', function(evt){
        var step = DIAL_KEY_STEPS[evt.key];
        if (!step) return;
        evt.preventDefault();
        setBearing(current_bearing + step);
    });

    $('#bpSendBtn').on('click', function(){
        sendBearing({
            bearing_type: 'absolute',
            latitude: chase_car_position.latest_data[0],
            longitude: chase_car_position.latest_data[1],
            bearing: current_bearing
        }, formatBearing(current_bearing));
    });

    startBearingPage(function(){
        car_marker.setLatLng(chase_car_position.latest_data).addTo(map);
        bearing_line.addTo(map);
        map.panTo(chase_car_position.latest_data, {animate: false});
        drawBearingLine();
    });
}

$(function(){
    // Start even if the config can't be loaded: the default one still works.
    $.getJSON('/get_config').done(serverSettingsUpdate).always(startBearingEntry);
});
