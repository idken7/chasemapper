// Route panel (turn-by-turn) and the routing-active pill shown while it's
// closed. Draws the state chase_routing.js keeps in window.currentSelectedRoute,
// window.currentRouteAlternatives and window.route_status.
(function(){
    var ARRIVED_WITHIN_M = 75;
    var ON_ROUTE_WITHIN_M = 500;

    var TURN_ICONS = {arrive: 'flag', left: 'turnLeft', right: 'turnRight', straight: 'straight'};

    var ACTIONS_HTML =
        '<div class="route-actions">' +
            '<button type="button" class="btn" data-route-action="show-car">Show my car</button>' +
            '<button type="button" class="btn" data-route-action="export">Export</button>' +
            '<button type="button" class="btn btn-danger" data-route-action="stop">Stop</button>' +
        '</div>';
    var FOOTER_HTML = '<div class="route-panel-footer"><div class="route-stats" data-slot="stats"></div>' + ACTIONS_HTML + '</div>';
    var PANEL_HTML =
        '<div class="route-card">' +
            '<div class="route-target-row">' +
                '<div class="route-target" data-slot="target"></div>' +
                '<button type="button" class="icon-btn route-panel-collapse-btn">' + cdIcon('chevronUp', 20) + '</button>' +
            '</div>' +
            '<div data-slot="alternatives"></div>' +
            '<div data-slot="hero"></div>' +
        '</div>' +
        '<div class="route-card route-itinerary">' +
            '<div class="route-turns" data-slot="turns"></div>' + FOOTER_HTML +
        '</div>';

    var isOpen = false;
    var isCollapsed = false;
    var showPassed = false;

    window.isRoutePanelOpen = function(){ return isOpen; };

    function isRouting(){
        return !!window.balloon_currently_chased && window.balloon_currently_chased !== 'none';
    }

    // ---- Formatting ----------------------------------------------------------

    function formatDriveTime(sec){
        var minutes = Math.max(1, Math.round(sec / 60));
        var hours = Math.floor(minutes / 60);
        return hours ? (hours + ' h ' + (minutes % 60) + ' min') : (minutes + ' min');
    }

    function turnDirection(instr){
        if (instr.type === 'arrive') return 'arrive';
        if (/left/i.test(instr.modifier)) return 'left';
        if (/right/i.test(instr.modifier)) return 'right';
        return 'straight';
    }

    // Same wording as mobile's stepHeadline() (mobile/src/screens/route/RouteScreen.tsx).
    function turnText(instr){
        var direction = turnDirection(instr);
        if (direction === 'arrive') return 'Arrive near balloon (est.)';
        if (direction !== 'straight') return 'Turn ' + direction + (instr.road ? ' onto ' + instr.road : '');
        if (instr.type === 'depart') return instr.road ? 'Head out on ' + instr.road : 'Head out';
        return instr.road ? 'Continue on ' + instr.road : 'Continue straight';
    }

    // ---- Progress along the route ----------------------------------------------

    function pathLength(path, from, to){
        var total = 0;
        for (var i = from; i < to; i++){
            total += haversineMetres(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]);
        }
        return total;
    }

    // Where the car is on the route: the next turn, how far it is, and what's
    // left of the drive. Without a car position this is the start of the route.
    function routeProgress(route){
        var path = window.currentChaseRouteLatLngs || [];
        var car = window.getChaseCarLatLon();
        var end = path[path.length - 1];
        // A manual or GPS start can be nowhere near the chase car.
        var nearest = (car && end) ? nearestPathVertex(path, car[0], car[1]) : null;
        var carIndex = (nearest && nearest.distance <= ON_ROUTE_WITHIN_M) ? nearest.index : -1;
        var from = Math.max(carIndex, 0);
        var instructions = route.instructions;
        var nextIndex = instructions.findIndex(function(instr, i){
            return i === instructions.length - 1 || !(instr.index <= carIndex);
        });
        var next = instructions[nextIndex];
        var total = pathLength(path, 0, path.length - 1);
        var remaining = total ? pathLength(path, from, path.length - 1) / total : 1;
        return {
            nextIndex: nextIndex,
            distanceToNext: next && next.index > from ? pathLength(path, from, next.index) : 0,
            distance: route.distance * remaining,
            duration: route.duration * remaining,
            arrived: !!car && !!end && haversineMetres(car[0], car[1], end[0], end[1]) <= ARRIVED_WITHIN_M
        };
    }

    // ---- Panel content -----------------------------------------------------------

    function targetHtml(balloon){
        var html = '<span class="route-target-callsign mono">' + escapeHtml(window.balloon_currently_chased) + '</span>';
        var position = balloon && balloon.position;
        if (!position) return html;
        html += '<span class="mono">' + quantityHtml(formatAltitude(position[2])) + '</span>';
        if (isFinite(balloon.vel_v)){
            html += '<span class="mono">' + (balloon.vel_v < 0 ? 'Down ' : 'Up ') +
                quantityHtml(formatVerticalRate(Math.abs(balloon.vel_v))) + '</span>';
        }
        return html;
    }

    function alternativesHtml(){
        var routes = window.currentRouteAlternatives || [];
        function best(key){ return routes.reduce(function(a, b){ return b[key] < a[key] ? b : a; }); }
        if (!routes.length || best('duration').distance === best('distance').distance) return '';

        function pill(preference, label, route){
            var active = window.route_preference === preference;
            return '<button type="button" class="pill-toggle-btn' + (active ? ' is-active' : '') + '" aria-pressed="' + active +
                '" data-route-preference="' + preference + '">' + label + ' <span class="mono">' + formatDriveTime(route.duration) + '</span></button>';
        }
        return '<div class="pill-toggle-group" role="group" aria-label="Route preference">' +
            pill('fastest', 'Fastest', best('duration')) + pill('shortest', 'Shortest', best('distance')) + '</div>';
    }

    function noticeHtml(title, detail, canRetry){
        return '<div class="route-notice" role="status"><div><strong>' + title + '</strong><p>' + detail + '</p></div>' +
            (canRetry ? '<button type="button" class="btn" data-route-action="retry">Try again</button>' : '') + '</div>';
    }

    var STATUS_NOTICES = {
        waiting: noticeHtml('Waiting for a landing prediction', 'The route appears as soon as one arrives.'),
        loading: noticeHtml('Finding a route…', 'To the predicted landing.'),
        failed: noticeHtml('Couldn\'t get a route', 'Check the connection to the routing server.', true),
        no_road: noticeHtml('No road leads there', 'The predicted landing may be over water. The route updates when the prediction moves.')
    };
    var STALE_NOTICE = noticeHtml('Couldn\'t update the route', 'Showing the last one found.', true);

    function heroHtml(route, progress){
        if (!route) return STATUS_NOTICES[window.route_status] || '';
        var stale = window.route_status === 'failed' || window.route_status === 'no_road' ? STALE_NOTICE : '';
        var next = route.instructions[progress.nextIndex];
        var after = route.instructions[progress.nextIndex + 1];
        if (!next) return stale;

        var icon = progress.arrived ? 'flag' : TURN_ICONS[turnDirection(next)];
        var title = progress.arrived ? 'You\'ve arrived' : turnText(next);
        var detail = progress.arrived ? 'This is the predicted landing point.' : (after ? 'Then ' + lowerFirst(turnText(after)) : '');
        return '<div class="route-hero-card">' +
            '<div class="route-hero-icon">' + cdIcon(icon, 40) + '</div>' +
            '<div class="route-hero-text">' +
                (progress.arrived || !progress.distanceToNext ? '' : '<div class="route-hero-distance mono">' + quantityHtml(formatDistance(progress.distanceToNext)) + '</div>') +
                '<div class="route-hero-title">' + escapeHtml(title) + '</div>' +
                (detail ? '<div class="route-hero-then">' + escapeHtml(detail) + '</div>' : '') +
            '</div>' +
        '</div>' + stale;
    }

    // Lower only the first letter, so road names keep their capitals.
    function lowerFirst(text){ return text.charAt(0).toLowerCase() + text.slice(1); }

    // Each row's distance is the drive leading up to that turn, matching the
    // countdown in the hero card. The next turn itself is only in the hero.
    function turnsHtml(route, progress){
        if (!route) return '';
        var passed = progress.nextIndex;
        var rows = route.instructions.map(function(instr, i){
            if (i === progress.nextIndex || (i < passed && !showPassed)) return '';
            var leg = i > 0 ? route.instructions[i - 1].distance : 0;
            return '<li class="route-turn-row' + (i < passed ? ' is-passed' : '') + '">' +
                cdIcon(TURN_ICONS[turnDirection(instr)], 20) +
                '<span class="route-turn-text">' + escapeHtml(turnText(instr)) + '</span>' +
                '<span class="route-turn-dist mono">' + quantityHtml(formatDistance(leg)) + '</span>' +
            '</li>';
        });
        var passedToggle = passed > 0 ?
            '<button type="button" class="route-passed-toggle" data-route-action="toggle-passed" aria-expanded="' + showPassed + '">' +
                passed + (passed === 1 ? ' turn' : ' turns') + ' passed' + cdIcon('chevronRight', 16) + '</button>' : '';
        return passedToggle + '<ol class="route-turn-list">' + rows.join('') + '</ol>';
    }

    function statsHtml(progress, balloon){
        function stat(label, value){
            return '<div class="route-stat"><div class="route-stat-label">' + label + '</div><div class="route-stat-value mono">' + value + '</div></div>';
        }
        return stat('Drive time', progress ? quantityHtml(formatDriveTime(progress.duration)) : '—') +
            stat('Balloon lands in', escapeHtml((balloon && balloon.time_to_landing) || '—')) +
            stat('Distance', progress ? quantityHtml(formatDistance(progress.distance)) : '—');
    }

    // Rewrites a slot only when its content changed, so the once-a-second
    // refresh keeps scroll position, focus and text selection.
    function fillSlot(name, html){
        $('#routePanel, #routePanelFooter').find('[data-slot="' + name + '"]').each(function(){
            if ($.data(this, 'html') === html) return;
            $.data(this, 'html', html);
            this.innerHTML = html;
        });
    }

    function renderRoutePanel(){
        var $panel = $('#routePanel');
        if (!$panel.children().length){
            $panel.html(PANEL_HTML);
            $('#routePanelFooter').html(FOOTER_HTML);
        }
        $panel.toggleClass('is-collapsed', isCollapsed)
            .find('.route-panel-collapse-btn')
            .attr({'aria-expanded': !isCollapsed, 'aria-label': isCollapsed ? 'Show all turns' : 'Show only the next turn'});
        $('#routePanelFooter').prop('hidden', !(isOpen && isCollapsed));
        if (!isRouting()) return;

        var route = window.currentSelectedRoute;
        var progress = route && routeProgress(route);
        var tracked = window.balloon_positions && window.balloon_positions[window.balloon_currently_chased];
        var balloon = tracked && tracked.latest_data;
        fillSlot('target', targetHtml(balloon));
        fillSlot('alternatives', alternativesHtml());
        fillSlot('hero', heroHtml(route, progress));
        fillSlot('turns', turnsHtml(route, progress));
        fillSlot('stats', statsHtml(progress, balloon));
        $('[data-route-action="export"]').prop('disabled', !route);
    }
    window.renderRoutePanel = renderRoutePanel;

    // ---- Open / close ---------------------------------------------------------------

    window.openRoutePanel = function(){
        isOpen = true;
        isCollapsed = false;
        renderRoutePanel();
        renderRoutingActivePill();
        openPanel($('#routePanel'));
    };

    window.closeRoutePanel = function(){
        isOpen = false;
        closePanel($('#routePanel'));
        renderRoutePanel();
        renderRoutingActivePill();
    };

    function setCollapsed(collapsed){
        isCollapsed = collapsed;
        renderRoutePanel();
    }

    var ACTIONS = {
        'show-car': function(){
            // The open panel covers the map on a phone.
            if (window.matchMedia('(max-width: 720px)').matches) setCollapsed(true);
            panMapToVisibleCenter(window.getChaseCarLatLon());
        },
        'export': function(){ window.exportChaseRoute(); },
        'stop': function(){ window.stopRouting(); },
        'retry': function(){ window.requestChaseRoute(); },
        'open': function(){ window.openRoutePanel(); },
        'toggle-passed': function(){
            showPassed = !showPassed;
            renderRoutePanel();
            $('#routePanel .route-passed-toggle').trigger('focus');
        }
    };
    $(document).on('click', '[data-route-action]', function(){ ACTIONS[$(this).data('route-action')](); });
    $(document).on('click', '#routePanel .route-panel-collapse-btn', function(){ setCollapsed(!isCollapsed); });
    $(document).on('click', '#routePanel [data-route-preference]', function(){
        window.setRoutePreference($(this).data('route-preference'));
    });

    // ---- Routing-active pill -----------------------------------------------------------

    function pillStatusText(){
        var route = window.currentSelectedRoute;
        if (route){
            var progress = routeProgress(route);
            return progress.arrived ? 'Arrived' : formatDriveTime(progress.duration) + ' · ' + formatDistance(progress.distance);
        }
        return {waiting: 'Waiting for prediction', loading: 'Finding a route…', failed: 'No route yet', no_road: 'No road to the landing'}[window.route_status];
    }

    function renderRoutingActivePill(){
        var $pill = $('#routingActivePill');
        var visible = isRouting() && !isOpen;
        $pill.prop('hidden', !visible);
        if (!visible) return;
        if (!$pill.children().length){
            $pill.html(
                '<button type="button" class="routing-active-open" data-route-action="open">' + cdIcon('route', 20) +
                    '<span class="routing-active-text"><span class="routing-active-title"></span><span class="routing-active-sub mono"></span></span></button>' +
                '<button type="button" class="btn btn-danger" data-route-action="stop">Stop</button>'
            );
        }
        $pill.find('.routing-active-title').text('Routing to ' + window.balloon_currently_chased);
        $pill.find('.routing-active-sub').text(pillStatusText());
        keepRoutingPillClearOfTelemCard();
    }
    window.renderRoutingActivePill = renderRoutingActivePill;

    // The pill and the telemetry card both sit bottom-left, and the card's
    // height varies with its content, so a fixed CSS gap can't clear it.
    // Only ever pushes the pill up from its CSS position, never down.
    function keepRoutingPillClearOfTelemCard(){
        var pill = document.getElementById('routingActivePill');
        var card = document.getElementById('telemReadoutCard');
        pill.style.bottom = '';
        if (!card || getComputedStyle(card).display === 'none') return;
        var overlap = pill.getBoundingClientRect().bottom - card.getBoundingClientRect().top;
        if (overlap > 0){
            pill.style.bottom = (parseFloat(getComputedStyle(pill).bottom) + overlap + 12) + 'px';
        }
    }

    // Altitude, time to landing and the telemetry card's height all change
    // between route updates.
    setInterval(function(){
        if (!isRouting()) return;
        if (isOpen){
            renderRoutePanel();
        } else {
            renderRoutingActivePill();
        }
    }, 1000);
})();
