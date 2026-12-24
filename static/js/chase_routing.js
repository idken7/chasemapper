// Chase routing: the Start routing dialog, fetching a driving route to the
// predicted landing, and keeping it current as the car and prediction move.
// route_panel.js draws the result.

window.balloon_currently_chased = 'none'; // only one callsign can be chased at a time
window.start_mode = 'chasecar'; // 'chasecar' | 'gps' | 'manual'
window.manual_start = null; // [lat, lon]
window.gps_start = null; // [lat, lon]
window.route_preference = 'fastest'; // 'fastest' | 'shortest'
window.route_status = 'waiting'; // 'waiting' (no prediction yet) | 'loading' | 'failed' | 'no_road' | 'ready'
window.currentSelectedRoute = null;
window.currentRouteAlternatives = null;
window.currentChaseRouteLatLngs = null; // [[lat, lon], ...]

(function(){
    var RECALC_MOVE_M = 100;
    var RECALC_MIN_INTERVAL_MS = 3000;
    var DESTINATION_MOVED_M = 200;
    var ON_ROUTE_M = 30;
    var OFF_ROUTE_M = 60;
    var ROUTE_TIMEOUT_MS = 8000;

    var lastCalcTime = 0;
    var lastCalcCarPosition = null;
    var failureReported = false;
    var routeTimer = null;
    var latestRouteGeoJSON = null;

    // The server and OSRM can both offer more than one route.
    function selectPreferredRoute(routes){
        var key = (window.route_preference === 'shortest') ? 'distance' : 'duration';
        return routes.reduce(function(best, r){ return (r[key] < best[key]) ? r : best; });
    }

    function predictedLanding(callsign){
        var balloon = window.balloon_positions && window.balloon_positions[callsign];
        var landing = balloon && balloon.pred_marker;
        return (Array.isArray(landing) && landing.length >= 2) ? landing : null;
    }

    function carPosition(){
        var latest = window.chase_car_position && window.chase_car_position.latest_data;
        return (Array.isArray(latest) && latest.length >= 2) ? [latest[0], latest[1]] : null;
    }
    window.getChaseCarLatLon = carPosition;

    // ---- Keeping the route current ----------------------------------------

    window.handleCarMovementForRouting = function(){
        var car = carPosition();
        var landing = predictedLanding(window.balloon_currently_chased);
        if (!car || !landing || Date.now() - lastCalcTime < RECALC_MIN_INTERVAL_MS) return;

        var last = lastCalcCarPosition;
        if (last && haversineMetres(last[0], last[1], car[0], car[1]) <= RECALC_MOVE_M) return;
        lastCalcCarPosition = car;
        if (!last) return;
        lastCalcTime = Date.now();

        var path = window.currentChaseRouteLatLngs;
        var destination = path && path[path.length - 1];
        if (!path || haversineMetres(destination[0], destination[1], landing[0], landing[1]) > DESTINATION_MOVED_M){
            setRouteToPrediction(landing);
            return;
        }
        // Between the two thresholds GPS noise is as likely as a wrong turn,
        // so the drawn route is left alone.
        var nearest = nearestPathVertex(path, car[0], car[1]);
        if (nearest.distance > OFF_ROUTE_M){
            setRouteToPrediction(landing);
        } else if (nearest.distance <= ON_ROUTE_M){
            showRouteLine([car].concat(path.slice(nearest.index + 1)), 'advance');
            window.renderRoutePanel();
        }
    };

    window.updateChaseRouteIfActive = function(callsign, landing){
        if (window.balloon_currently_chased === callsign && landing && landing.length >= 2){
            setRouteToPrediction(landing);
        }
    };

    // Draws the line on the map and shares it with mobile clients.
    function showRouteLine(latlngs, source){
        window.showChaseRouteOnCesium(latlngs);
        latestRouteGeoJSON = {
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: latlngs.map(function(p){ return [p[1], p[0]]; }) },
            properties: { source: source }
        };
        fetch('/api/latest_route', {
            method: 'POST',
            headers: chasemapperAuthHeaders({'Content-Type': 'application/json'}),
            body: JSON.stringify(latestRouteGeoJSON)
        }).then(function(resp){
            if (!resp.ok) console.warn('Failed to push latest route to server', resp.status);
        }).catch(function(e){ console.warn('Push latest route failed', e); });
    }

    // ---- Fetching ----------------------------------------------------------

    function routeStart(){
        if (window.start_mode === 'manual' && window.manual_start) return window.manual_start;
        if (window.start_mode === 'gps' && window.gps_start) return window.gps_start;
        return (window.start_mode === 'chasecar' && carPosition()) || [chase_config.default_lat, chase_config.default_lon];
    }

    function setRouteToPrediction(landing){
        var start = routeStart();
        lastCalcCarPosition = carPosition();
        fetchOsrmRoute(start[0], start[1], landing[0], landing[1]);
    }

    function setRouteStatus(status){
        window.route_status = status;
        window.renderRoutePanel();
        window.renderRoutingActivePill();
    }

    function routeFailed(status){
        clearTimeout(routeTimer);
        // Retries while driving through a dead spot shouldn't repeat the toast.
        if (!failureReported && !window.isRoutePanelOpen()){
            window.showAppToast('Could not get a route. Open Route to try again.');
        }
        failureReported = true;
        setRouteStatus(status);
    }

    // Overlapping calls are possible on a flaky connection. Each request only
    // applies its result while it is still the most recently started one, so a
    // slow older response can't replace a newer route.
    var routeFetchSeq = 0;

    function fetchOsrmRoute(startLat, startLon, endLat, endLon){
        var seq = ++routeFetchSeq;
        function current(){ return seq === routeFetchSeq; }

        setRouteStatus('loading');
        clearTimeout(routeTimer);
        routeTimer = setTimeout(routeFailed, ROUTE_TIMEOUT_MS, 'failed');

        fetch('/api/route', {
            method: 'POST',
            headers: chasemapperAuthHeaders({'Content-Type': 'application/json'}),
            body: JSON.stringify({ start_lat: startLat, start_lon: startLon, end_lat: endLat, end_lon: endLon })
        }).then(function(resp){
            if (!resp.ok) throw Object.assign(new Error('Backend route failed: ' + resp.status), {noRoad: resp.status === 422});
            return resp.json();
        }).then(function(body){
            var routes = (body.alternatives && body.alternatives.length) ? body.alternatives : [body];
            return routes.map(function(r){
                return buildRoute(r.feature.geometry.coordinates, r.distance_m, r.duration_s, r.steps, 'osrm-backend');
            });
        }).catch(function(err){
            if (!current()) return null;
            if (err.noRoad) throw err; // asking OSRM directly gives the same answer
            console.warn('Backend routing failed, trying direct OSRM', err);
            return fetchDirectOsrmRoutes(startLat, startLon, endLat, endLon);
        }).then(function(routes){
            if (!current()) return;
            window.currentRouteAlternatives = routes;
            applyFetchedRoute(selectPreferredRoute(routes));
        }).catch(function(err){
            if (!current()) return;
            console.warn('Routing failed', err);
            routeFailed(err.noRoad ? 'no_road' : 'failed');
        });
    }
    window.fetchOsrmRoute = fetchOsrmRoute;

    function fetchDirectOsrmRoutes(startLat, startLon, endLat, endLon){
        // The server resolves which OSRM server to use and sends it with the
        // config. Without it, fail rather than send coordinates to a server
        // nobody chose.
        var base = chase_config.osrm_base_url;
        if (!base) return Promise.reject(new Error('No OSRM server configured'));
        var url = base + '/route/v1/driving/' + startLon + ',' + startLat + ';' + endLon + ',' + endLat +
            '?overview=full&geometries=geojson&annotations=distance,duration&alternatives=true&steps=true';
        return fetch(url).then(function(resp){ return resp.json(); }).then(function(body){
            if (!body.routes || body.routes.length === 0) throw new Error('No routes');
            return body.routes.map(function(r){
                return buildRoute(r.geometry.coordinates, r.distance, r.duration, normalizeOsrmSteps(r), 'osrm-fallback');
            });
        });
    }

    // Client-side port of horusmapper.py's _normalize_osrm_steps(), for the
    // direct fallback where only the raw OSRM response is available.
    function normalizeOsrmSteps(route){
        var steps = [];
        (route.legs || []).forEach(function(leg){
            (leg.steps || []).forEach(function(step){
                var maneuver = step.maneuver || {};
                steps.push({
                    type: maneuver.type,
                    modifier: maneuver.modifier,
                    name: step.name,
                    distance_m: step.distance,
                    location: maneuver.location
                });
            });
        });
        return steps;
    }

    // `index` is where the manoeuvre sits in latlngs, which is how the panel
    // tells which turns the car has already passed.
    function buildRoute(coordinates, distance, duration, steps, source){
        var latlngs = coordinates.map(function(c){ return [c[1], c[0]]; });
        return {
            latlngs: latlngs,
            distance: distance || 0,
            duration: duration || 0,
            source: source,
            instructions: (steps || []).map(function(step){
                var at = step.location;
                return {
                    type: step.type,
                    modifier: step.modifier,
                    road: step.name,
                    distance: step.distance_m,
                    index: at ? nearestPathVertex(latlngs, at[1], at[0]).index : -1
                };
            })
        };
    }

    function applyFetchedRoute(route){
        clearTimeout(routeTimer);
        failureReported = false;
        window.currentSelectedRoute = route;
        window.currentChaseRouteLatLngs = route.latlngs;
        showRouteLine(route.latlngs, route.source);
        setRouteStatus('ready');
    }

    window.setRoutePreference = function(preference){
        window.route_preference = preference;
        if (window.currentRouteAlternatives) applyFetchedRoute(selectPreferredRoute(window.currentRouteAlternatives));
    };

    // ---- Starting, retrying, stopping ---------------------------------------

    window.requestChaseRoute = function(){
        var landing = predictedLanding(window.balloon_currently_chased);
        if (landing){
            setRouteToPrediction(landing);
        } else {
            setRouteStatus('waiting');
        }
    };

    window.stopRouting = function(){
        routeFetchSeq++; // a response still in flight must not redraw the route
        clearTimeout(routeTimer);
        window.balloon_currently_chased = 'none';
        window.route_status = 'waiting';
        lastCalcCarPosition = null;
        failureReported = false;
        window.currentSelectedRoute = null;
        window.currentRouteAlternatives = null;
        window.currentChaseRouteLatLngs = null;
        latestRouteGeoJSON = null;
        window.clearChaseRouteOnCesium();
        window.closeRoutePanel();
    };

    // Chase another callsign, or 'none'. The old route goes at once, so it is
    // never shown as the way to the new target.
    window.setChaseTarget = function(callsign){
        if (callsign === window.balloon_currently_chased) return;
        window.stopRouting();
        if (callsign !== 'none'){
            window.balloon_currently_chased = callsign;
            window.requestChaseRoute();
        }
    };

    function downloadText(filename, text){
        var url = URL.createObjectURL(new Blob([text], {type: 'application/octet-stream'}));
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    window.exportChaseRoute = function(){
        var name = 'chase_route_' + (new Date()).toISOString().replace(/[:.]/g, '-');
        var coordinates = latestRouteGeoJSON.geometry.coordinates.map(function(c){ return c[0] + ',' + c[1] + ',0'; });
        downloadText(name + '.geojson', JSON.stringify(latestRouteGeoJSON, null, 2));
        downloadText(name + '.kml', '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>Chase Route</name><LineString><tessellate>1</tessellate><coordinates>\n' +
            coordinates.join('\n') + '\n</coordinates></LineString></Placemark></Document></kml>');
        window.showAppToast('Route exported');
    };

    // ---- Start routing dialog -------------------------------------------------

    function selectPill($btn){
        $btn.addClass('is-active').attr('aria-pressed', 'true')
            .siblings().removeClass('is-active').attr('aria-pressed', 'false');
    }

    function requestGpsStart(){
        var $field = $('#startPointField');
        clearFieldError($field);
        if (!navigator.geolocation){
            setFieldError($field, 'This browser can\'t share its location here. Choose another start point.');
            return;
        }
        $('#startPointHint').text('Getting your position…');
        navigator.geolocation.getCurrentPosition(function(pos){
            window.gps_start = [pos.coords.latitude, pos.coords.longitude];
            if (window.start_mode !== 'gps') return;
            clearFieldError($field);
            $('#startPointHint').text('Starts from this device\'s position.');
        }, function(){
            if (window.start_mode !== 'gps') return;
            $('#startPointHint').text('');
            setFieldError($field, 'Couldn\'t get your position. Allow location access and tap My GPS again, or choose another start point.');
        }, {enableHighAccuracy: true, timeout: 10000});
    }

    function showStartMode(mode){
        selectPill($('#startModeGroup [data-start-mode="' + mode + '"]'));
        $('#manualStartDiv').prop('hidden', mode !== 'manual');
        clearFieldError($('#startPointField'));
        if (mode === 'gps'){
            requestGpsStart();
        } else if (mode === 'manual'){
            $('#startPointHint').text('Starts from the coordinates below.');
        } else {
            $('#startPointHint').text(carPosition() ? 'Starts from the chase car\'s live position.' :
                'No chase car position yet, so the route starts from the map\'s home location.');
        }
    }

    window.openChaseRoutingModal = function(){
        var callsigns = Object.keys(window.balloon_positions || {});
        var $calls = $('#chaseCalls');
        var selected = $calls.val();
        $calls.empty().prop('disabled', callsigns.length === 0);
        (callsigns.length ? callsigns : ['No callsigns yet']).forEach(function(cs){
            $calls.append($('<option>').val(callsigns.length ? cs : '').text(cs));
        });
        if (callsigns.indexOf(selected) !== -1) $calls.val(selected);

        selectPill($('#routePreferenceGroup [data-route-preference="' + window.route_preference + '"]'));
        openModal('chaseRoutingModal');
        showStartMode(window.start_mode);
    };

    function startRouting(){
        var callsign = $('#chaseCalls').val();
        if (!callsign){
            setFieldError($('#chaseCallsField'), 'There\'s nothing to chase yet. Add a callsign in the APRS tab first.');
            return;
        }
        if (window.start_mode === 'manual'){
            window.manual_start = parseLatLon($('#manualLat').val() + ',' + $('#manualLon').val());
            if (!window.manual_start){
                setFieldError($('#manualStartDiv'), 'Enter a latitude from -90 to 90 and a longitude from -180 to 180.');
                return;
            }
        }
        if (window.start_mode === 'gps' && !window.gps_start){
            setFieldError($('#startPointField'), 'Your position isn\'t available yet. Wait for it, or choose another start point.');
            return;
        }
        window.balloon_currently_chased = callsign;
        closeModal('chaseRoutingModal');
        window.requestChaseRoute();
        window.openRoutePanel();
    }

    $(document).on('click', '#startModeGroup .pill-toggle-btn', function(){
        window.start_mode = $(this).data('start-mode');
        showStartMode(window.start_mode);
    });
    $(document).on('click', '#routePreferenceGroup .pill-toggle-btn', function(){
        selectPill($(this));
        window.setRoutePreference($(this).data('route-preference'));
    });
    $(document).on('click', '#startChaseBtn', startRouting);
})();
