//
//   Project Horus - Browser-Based Chase Mapper - app shell
//
//   Navigation between Track, Route, APRS, Log and Settings, plus the theme
//   and top-bar measurements the panels are laid out against.
//
//   Each destination is a separate screen, so at most one panel is open at a
//   time. Whether a panel is open is held only in its .panel-open class; the
//   selected tab and the body classes that hide map chrome are derived from it
//   by syncNavigation(), so no caller has to keep them in step.
//

var NAV_PANELS = '#routePanel, #settingsPanel, #logPanel';

function currentDestination() {
    // The Start routing dialog is the Route screen until a chase is running.
    if ($('#routePanel').hasClass('panel-open') || $('#chaseRoutingModal').hasClass('is-open')) {
        return 'route';
    }
    if ($('#logPanel').hasClass('panel-open')) {
        return 'log';
    }
    if ($('#settingsPanel').hasClass('panel-open')) {
        return $('#settingsPanel').attr('data-panel-mode');
    }
    return 'track';
}

function syncNavigation() {
    var destination = currentDestination();
    $('.nav-pill').each(function(){
        var isCurrent = $(this).data('target') === destination;
        $(this).toggleClass('is-selected', isCurrent).attr('aria-current', isCurrent ? 'page' : null);
    });
    $('body')
        .toggleClass('side-panel-open', $('#settingsPanel, #logPanel').is('.panel-open'))
        .toggleClass('route-panel-active', $('#routePanel').hasClass('panel-open'));
}

// The panel covering part of the map, if any. cesium-map.js reads this to centre
// the followed target in what's left.
function getOpenDockPanel() {
    return document.querySelector('.panel-open');
}

function panMapToVisibleCenter(latlng, panOptions) {
    if (!latlng || typeof flyCesiumToPosition !== 'function') {
        return;
    }
    flyCesiumToPosition(latlng, Object.assign({alignToFollowViewport: true}, panOptions));
}

// Opening over the map animates (see "Motion" in chasemapper.css). Going from
// one panel straight to another is a cut, so the two are never drawn together.
function openPanel($panel) {
    var $previous = $(NAV_PANELS).filter('.panel-open').not($panel);
    var $swapped = $previous.length ? $previous.add($panel) : $previous;

    $swapped.addClass('no-transitions');
    closePanel($previous);
    $panel.addClass('panel-open');
    $swapped.each(function(){ this.getBoundingClientRect(); }); // commit before transitions return
    $swapped.removeClass('no-transitions');
}

function closePanel($panel) {
    $panel.removeClass('panel-open');
}

// The Route panel keeps state of its own (collapsed, floating footer), so it
// is always closed through route_panel.js's closeRoutePanel().
function leaveRoutePanel() {
    if (window.isRoutePanelOpen()) {
        window.closeRoutePanel();
    }
}

function refreshSettingsReadouts() {
    setButtonGroupValue('#cameraAngleGroup', get2DMode() ? '2d' : '3d');
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(function(pos){
            $('#currentLocationDisplay').text(pos.coords.latitude.toFixed(5) + ', ' + pos.coords.longitude.toFixed(5));
        }, function(){}, {timeout: 5000});
    }
    updateChaserRosterDisplay();
}

// APRS and Settings share one element; data-panel-mode says which is showing.
function showSettingsPanel(mode) {
    var isAprs = mode === 'aprs';
    $('#settingsPanel').attr('data-panel-mode', mode);
    $('#aprsSection').toggle(isAprs);
    $('#otherSection').toggle(!isAprs);

    leaveRoutePanel();
    openPanel($('#settingsPanel'));

    if (isAprs) {
        $('#aprsList').scrollTop(0);
    } else {
        refreshSettingsReadouts();
    }
}

function toggleSettingsPanel(mode) {
    if (currentDestination() === mode) {
        closePanel($('#settingsPanel'));
    } else {
        showSettingsPanel(mode);
    }
}

function toggleLogPanel() {
    if (currentDestination() === 'log') {
        closePanel($('#logPanel'));
        return;
    }
    leaveRoutePanel();
    window.renderLogEntries();
    openPanel($('#logPanel'));
}

// While a chase is running, Route toggles the turn-by-turn panel; otherwise it
// opens the Start routing dialog.
function toggleRoute() {
    var chased = window.balloon_currently_chased;
    if (!chased || chased === 'none') {
        window.openChaseRoutingModal();
    } else if (window.isRoutePanelOpen()) {
        window.closeRoutePanel();
    } else {
        window.openRoutePanel();
    }
}

var NAV_ACTIONS = {
    track: function(){
        leaveRoutePanel();
        closePanel($(NAV_PANELS));
    },
    route: toggleRoute,
    aprs: function(){ toggleSettingsPanel('aprs'); },
    log: toggleLogPanel,
    settings: function(){ toggleSettingsPanel('settings'); }
};

$(document).on('click', '.nav-pill', function(){
    closeModal();
    NAV_ACTIONS[$(this).data('target')]();
});

$(document).on('click', '.log-panel .log-panel-header', function(e){
    if ($(e.target).closest('#logLevelFilter, button').length === 0) {
        closePanel($('#logPanel'));
    }
});

$(document).on('click', '#cesiumMeasureCloseBtn, #cesiumMeasureClearBtn', function(){
    window.clearCesiumMeasureLine();
});

$(document).on('click', '#cesiumMeasureToggleBtn', function(){
    window.toggleCesiumMeasureMode();
});

function applyTheme(isDark) {
    $('body').toggleClass('dark-theme', isDark);
}

// --topbar-height is the distance from the viewport top to the *bottom* of the
// top bar (which floats below the edge), so panels and map controls can hang
// from it. Measured, since the bar's height varies with width and web fonts,
// and it is hidden (0) on phones.
function syncTopbarHeightVar() {
    var bottom = document.getElementById('topbar').getBoundingClientRect().bottom;
    document.documentElement.style.setProperty('--topbar-height', bottom + 'px');
}

$(function(){
    applyTheme((localStorage.getItem('chasemapper_theme') || 'dark') === 'dark');

    var navObserver = new MutationObserver(syncNavigation);
    $(NAV_PANELS + ', #chaseRoutingModal').each(function(){
        navObserver.observe(this, {attributes: true, attributeFilter: ['class', 'data-panel-mode']});
    });
    syncNavigation();

    new ResizeObserver(syncTopbarHeightVar).observe(document.getElementById('topbar'));
    syncTopbarHeightVar();
});
