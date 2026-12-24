//
//   Project Horus - Browser-Based Chase Mapper - O'Clock page (/oclock)
//
//   One tap on a clock position sends a bearing relative to the way the car
//   is pointing.
//

// Distance of the buttons from the ring's centre, as a percentage of its width.
var OCLOCK_RADIUS_PCT = 41;

// Time-sequenced transmitter ("fox") settings, from the server config.
var fox_sequence = {time_seq_enabled: false};

function setFoxSequence(config){
    fox_sequence = config;
}

function updateFoxClock(){
    var fox = getActiveFox(fox_sequence, Date.now());
    $('#oclockFox').prop('hidden', fox === null);
    if (fox) $('#oclockFoxText').text('Fox ' + fox.index + ' · ' + fox.remaining.toFixed(1) + ' s');
}

function buildOclockRing(){
    var $ring = $('#bpSendControls');
    for (var hour = 1; hour <= 12; hour++){
        var bearing = (hour % 12) * 30;
        var rad = bearing * Math.PI / 180;
        $('<button type="button" class="oclock-btn mono"></button>')
            .text(hour)
            .attr({'data-bearing': bearing, 'aria-label': 'Signal at ' + hour + " o'clock"})
            .css({
                left: 50 + OCLOCK_RADIUS_PCT * Math.sin(rad) + '%',
                top: 50 - OCLOCK_RADIUS_PCT * Math.cos(rad) + '%'
            })
            .appendTo($ring);
    }
}

function showHeading(data){
    $('#oclockHeading').text(Math.round(data.heading) % 360 + '°');
    $('#oclockHeadingNote').toggleClass('is-hidden', data.heading_valid);
}

$(function(){
    buildOclockRing();

    $('.oclock-btn').on('click', function(){
        $('.oclock-btn').removeClass('is-last');
        $(this).addClass('is-last');
        sendBearing({
            bearing_type: 'relative',
            bearing: Number(this.dataset.bearing)
        }, this.textContent + " o'clock");
    });

    startBearingPage(showHeading);
    $.getJSON('/get_config').done(setFoxSequence);
    socket.on('server_settings_update', setFoxSequence);
    setInterval(updateFoxClock, 500);
});
