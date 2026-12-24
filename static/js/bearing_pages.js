//
//   Project Horus - Browser-Based Chase Mapper - standalone bearing pages
//
//   Shared by /bearing (bearing_entry.js) and /oclock (oclock.js): the server
//   connection, this browser's own position, whether a bearing can be sent
//   right now, and what happened to the last one.
//

// Globals that car.js expects its host page to provide.
var socket;
var chase_car_position = {latest_data: [0.0, 0.0, 0.0], heading: 0};

var BEARING_BLOCKERS = {
    offline: {
        title: 'No connection to the server',
        detail: 'You can send bearings again once it reconnects.'
    },
    insecure: {
        title: 'Location needs a secure page',
        detail: 'Open this page over HTTPS to share your position.'
    },
    off: {
        title: 'Location sharing is off',
        detail: 'Bearings are recorded from your position. If your browser blocked it, allow location for this site first.',
        canShare: true
    },
    waiting: {
        title: 'Finding your position',
        detail: 'Bearings are recorded from your position. This can take a moment.'
    }
};

// True once the server has echoed a position from this browser back, so it
// knows where to record our bearings from.
var own_position_known = false;

// Why a bearing can't be sent right now (a BEARING_BLOCKERS key), or null.
function getBearingBlocker(){
    if (!socket.connected) return 'offline';
    if (!window.isSecureContext) return 'insecure';
    if (my_device_watch_id === null) return 'off';
    if (!my_device_position_active || !own_position_known) return 'waiting';
    return null;
}

function updateBearingBlocker(){
    var blocker = getBearingBlocker();
    $('#bpSendControls').prop('disabled', blocker !== null);
    $('#bpNotice').toggleClass('is-visible', blocker !== null);
    if (blocker !== null){
        var notice = BEARING_BLOCKERS[blocker];
        $('#bpNoticeTitle').text(notice.title);
        $('#bpNoticeDetail').text(notice.detail);
        $('#bpShareBtn').prop('hidden', !notice.canShare);
    }
}

// The most recent send. Replies to earlier ones no longer matter to the user.
var last_send = null;

function setSendStatus(state, text){
    last_send.state = state;
    last_send.time = Date.now();
    $('#bpStatus').attr('data-state', state);
    $('#bpStatusText').text(text);
    updateSendAge();
}

function updateSendAge(){
    var age = '';
    if (last_send && last_send.state === 'sent'){
        var secs = Math.round((Date.now() - last_send.time) / 1000);
        age = secs < 60 ? secs + ' s ago' : Math.round(secs / 60) + ' min ago';
    }
    $('#bpStatusAge').text(age);
}

// Send a bearing and show what becomes of it. `label` names it in the status line.
function sendBearing(fields, label){
    var send = {};
    last_send = send;
    setSendStatus('sending', 'Sending ' + label + '…');

    emitManualBearing(fields, function(result, reason){
        if (send !== last_send) return;
        if (result === 'sent'){
            setSendStatus('sent', 'Sent ' + label);
        } else if (result === 'no_reply'){
            setSendStatus('failed', 'No reply for ' + label + '. Check the map before resending.');
        } else {
            setSendStatus('rejected', reason === 'no_known_position'
                ? 'Not recorded: the server has no position for you yet'
                : 'Not recorded by the server');
        }
    });
}

// Connect and start reporting our position. `onCarUpdate(data)` is called with
// each telemetry event for this browser's own car.
function startBearingPage(onCarUpdate){
    socket = io.connect(location.origin + '/chasemapper', chasemapperSocketOptions());
    registerSocketAuthHandler(socket);

    socket.on('connect', function(){
        socket.emit('client_connected', {data: 'I\'m connected!'});
        updateBearingBlocker();
    });
    socket.on('disconnect', updateBearingBlocker);

    // Other chasers' cars are ignored: these pages only need our own position.
    socket.on('telemetry_event', function(data){
        if (data.callsign !== 'CAR' || !isMyOwnCarTelemetry(data)) return;
        chase_car_position.latest_data = data.position;
        chase_car_position.heading = data.heading; // degrees true
        own_position_known = data.car_id === my_car_client_id;
        updateBearingBlocker();
        onCarUpdate(data);
    });

    $('#bpShareBtn').on('click', function(){
        startSharingMyLocation();
        updateBearingBlocker();
    });

    startSharingMyLocation();
    setInterval(function(){
        updateBearingBlocker();
        updateSendAge();
    }, 1000);
}
