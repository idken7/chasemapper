//
//   Project Horus - Browser-Based Chase Mapper - server connection badge
//
//   Drives the top bar's "Live, N connected" badge from the real Socket.IO
//   connection state. It used to be static text, so it kept saying Live
//   after the server became unreachable - exactly when a chaser needs to
//   know the map has stopped updating.
//

var SERVER_STATUS_TEXT = {
    connecting: 'Connecting',
    live: 'Live',
    offline: 'Offline',
    unauthorized: 'Key needed'
};

// Shown over the map: phones have no top bar to carry the badge.
var CONNECTION_NOTICES = {
    offline: 'Not connected. Positions are not updating.',
    unauthorized: 'This server needs an API key. Add it in Settings.'
};

function updateServerConnectionDisplay(state){
    if (!Object.prototype.hasOwnProperty.call(SERVER_STATUS_TEXT, state)){
        return;
    }
    var label = document.getElementById('serverStatusLabel');
    if (label){
        label.textContent = SERVER_STATUS_TEXT[state];
        for (var s in SERVER_STATUS_TEXT){
            if (Object.prototype.hasOwnProperty.call(SERVER_STATUS_TEXT, s)){
                label.classList.toggle('server-status-' + s, s === state);
            }
        }
    }
    // The connected count only means something while we're connected; the
    // server re-sends it (presence_update) on every connect.
    var count = document.getElementById('chaserCountLabel');
    if (count && state !== 'live'){
        count.textContent = '';
    }
    // The bearing pages show connection state their own way. A retry reports
    // 'connecting', which leaves any notice up until it works.
    var notice = document.getElementById('connectionNotice');
    if (notice && state !== 'connecting'){
        notice.textContent = CONNECTION_NOTICES[state] || '';
        notice.hidden = state === 'live';
    }
}

function registerSocketStatusHandlers(sock){
    if (!sock || typeof sock.on !== 'function'){
        return;
    }
    sock.on('connect', function(){ updateServerConnectionDisplay('live'); });
    sock.on('disconnect', function(){ updateServerConnectionDisplay('offline'); });
    sock.on('connect_error', function(err){
        var msg = (err && err.message) || '';
        updateServerConnectionDisplay(msg.indexOf('unauthorized') !== -1 ? 'unauthorized' : 'offline');
    });
    if (sock.io && typeof sock.io.on === 'function'){
        sock.io.on('reconnect_attempt', function(){ updateServerConnectionDisplay('connecting'); });
    }
    if (sock.connected){
        updateServerConnectionDisplay('live');
    }
}
