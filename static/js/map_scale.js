//
//   Project Horus - Browser-Based Chase Mapper - map scale bar
//
//   Shows the approximate ground distance across a bar near the screen centre,
//   in the user's chosen units.
//

var MAP_SCALE_MAX_BAR_PX = 90;
// Largest unit first: the scale uses the first one the bar is at least 1 of.
var MAP_SCALE_UNITS = {
    metric: [{label: 'km', metres: 1000}, {label: 'm', metres: 1}],
    imperial: [{label: 'mi', metres: 1609.344}, {label: 'ft', metres: 0.3048}]
};

// Largest 1/2/3/5-per-decade value <= maxVal, so the bar always names a round
// distance rather than an exact but awkward one ("3.6 km").
function niceScaleValue(maxVal) {
    var pow10 = Math.pow(10, Math.floor(Math.log10(maxVal)));
    var d = maxVal / pow10;
    var step = (d >= 5) ? 5 : (d >= 3) ? 3 : (d >= 2) ? 2 : 1;
    return step * pow10;
}

function mapScaleFor(maxMetres, units) {
    var unit = units.find(function(u){ return maxMetres >= u.metres; }) || units[units.length - 1];
    var maxValue = maxMetres / unit.metres;
    var value = niceScaleValue(maxValue);
    return {
        label: formatNumber(value) + ' ' + unit.label,
        barPx: Math.max(20, Math.round(MAP_SCALE_MAX_BAR_PX * value / maxValue))
    };
}

// Null when the bar's ends don't both land on the globe.
function metresAcrossMapCentre(viewer, px) {
    var camera = viewer.scene.camera;
    var ellipsoid = viewer.scene.globe.ellipsoid;
    var cx = viewer.scene.canvas.clientWidth / 2;
    var cy = viewer.scene.canvas.clientHeight / 2;
    var left = camera.pickEllipsoid(new Cesium.Cartesian2(cx - px / 2, cy), ellipsoid);
    var right = camera.pickEllipsoid(new Cesium.Cartesian2(cx + px / 2, cy), ellipsoid);
    return left && right ? Cesium.Cartesian3.distance(left, right) : null;
}

function updateMapScaleControl() {
    var viewer = window.getCesiumViewer();
    var metres = viewer ? metresAcrossMapCentre(viewer, MAP_SCALE_MAX_BAR_PX) : null;
    var isVisible = metres > 0 && isFinite(metres);

    document.getElementById('mapScaleControl').style.display = isVisible ? '' : 'none';
    if (isVisible) {
        var scale = mapScaleFor(metres, MAP_SCALE_UNITS[isImperial() ? 'imperial' : 'metric']);
        document.getElementById('mapScaleBar').style.width = scale.barPx + 'px';
        document.getElementById('mapScaleLabel').textContent = scale.label;
    }
}
