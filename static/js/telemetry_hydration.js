//
//   Project Horus - Browser-Based Chase Mapper - telemetry archive hydration
//
//   Fills the map from the server's telemetry archive. Live telemetry that
//   arrives before the first archive has been replayed is queued, then handled
//   once it has.
//

var pending_telemetry_updates = [];
var initial_load_complete = false;

function queuePendingTelemetry(item) {
    if (item) {
        pending_telemetry_updates.push(item);
    }
}

function replayArchiveEntry(callsign, entry) {
    try {
        if (!add_new_balloon(entry)) {
            queuePendingTelemetry(entry && entry.telem);
            return;
        }
        // Read after add_new_balloon(), which normalises entry.telem. Unlike
        // handleTelemetry(), it doesn't choose the followed payload: without
        // this, one already in flight when the page loads gets no telemetry
        // card until its next live update.
        var telem = entry.telem;
        if (balloon_currently_following === 'none') {
            balloon_currently_following = telem.callsign;
        }
        if (balloon_currently_following === telem.callsign) {
            updateTelemReadoutCard(telem);
        }
    } catch (e) {
        console.warn('Archive replay failed for', callsign, e);
        queuePendingTelemetry(entry && entry.telem);
    }
}

function finalizeInitialHydration() {
    if (initial_load_complete) {
        return;
    }
    initial_load_complete = true;

    var queued = pending_telemetry_updates;
    pending_telemetry_updates = [];
    queued.forEach(function(item) { handleTelemetry(item); });
    syncAprsRowsFromBalloons();
}

// Used both on page load and to reconcile after a socket reconnect (e.g. a
// server restart), where the client may otherwise silently diverge from the
// server. add_new_balloon() rebuilds existing balloons from the archived full
// path, so replaying more than once is safe.
function fetchTelemetryArchive() {
    $.ajax({
        url: '/get_telemetry_archive',
        dataType: 'json',
        success: function(data) {
            Object.keys(data).forEach(function(callsign) {
                replayArchiveEntry(callsign, data[callsign]);
            });
        },
        error: function(xhr, status, error) {
            console.warn('Archive request failed, continuing with queued telemetry.', status, error);
        },
        complete: finalizeInitialHydration
    });
}
