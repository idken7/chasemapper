//
//   Project Horus - Browser-Based Chase Mapper - Table Handlers
//
//   Copyright (C) 2019  Mark Jessop <vk5qi@rfhead.net>
//   Released under GNU GPL v3 or later
//

var recovery_modal_state = null;

function markPayloadRecovered(callsign){
    // Grab the most recent telemetry, along with a few other parameters.
    // Telemetry for a balloon payload lives in balloon_positions; an APRS-tracked
    // callsign (chaser or payload followed via APRS) instead has its last position
    // in aprs_telemetry_cache, so fall back to that when the payload table has
    // no entry for this callsign.
    // A balloon known only from its prediction has no telemetry at all.
    var telem = (balloon_positions[callsign] && balloon_positions[callsign].latest_data) || aprs_telemetry_cache[callsign];
    var last_pos = telem && telem.position;

    if (!last_pos) {
        window.showAppToast('No position received from ' + callsign + ' yet.');
        return;
    }

    var _recovery_data = {
        my_call: chase_config.habitat_call,
        payload_call: callsign,
        recovery_title: callsign,
        last_pos: last_pos
    };

    // Populate fields in the dialog window.
    $('#customRecoveryTitle').val(_recovery_data.recovery_title);
    $('#recoveryPosition').val(_recovery_data.last_pos[0].toFixed(5) + ", " + _recovery_data.last_pos[1].toFixed(5));

    // Only allow the serial number for sondehub uploads
    $('#customRecoveryTitle').prop('disabled', recoveryUsesSondehub());

    // Notes survive reopening the dialog for one payload, but never carry over to another.
    if (!recovery_modal_state || recovery_modal_state.payload_call !== callsign) {
        $('#customRecoveryMessage').val('');
    }

    $('#recoveryModalTitle').text('Mark ' + callsign + ' recovered');
    recovery_modal_state = _recovery_data;
    openModal('recoveryModal');
}


function recoveryUsesSondehub(){
    return chase_config.profiles[chase_config.selected_profile].online_tracker === 'sondehub';
}

function setRecoveryCarPosition(){
    // Set recovery position to the chase car position.
    var car = window.getChaseCarLatLon();
    if (!car) {
        setFieldError($('#recoveryPositionField'), 'The chase car has no position yet. Enter the position by hand.');
        return;
    }
    clearFieldError($('#recoveryPositionField'));
    $('#recoveryPosition').val(car[0].toFixed(5) + ', ' + car[1].toFixed(5));
}

function submitRecoveryModal() {
    if (isModalBusy('recoveryModal')) {
        return;
    }

    var position = parseLatLon($('#recoveryPosition').val());
    if (!position) {
        setFieldError($('#recoveryPositionField'), 'Enter the position as latitude, longitude. For example 42.30120, -83.71000.');
        return;
    }

    var report = recovery_modal_state;
    report.message = $('#customRecoveryMessage').val();
    report.recovery_title = $('#customRecoveryTitle').val();
    report.recovered = $('#recoverySuccessful').is(':checked');
    // The field only edits lat/lon, so the original altitude is kept.
    report.last_pos = [position[0], position[1], report.last_pos[2] || 0];

    var $footer = $('#recoveryModal .recovery-modal-footer');
    clearFieldError($footer);

    if (!recoveryUsesSondehub()) {
        // Habitat 'recoveries' are a bit more involved, so do these in the backend.
        if (!socket.connected) {
            setFieldError($footer, 'Not connected to the server. Try again once it reconnects.');
            return;
        }
        socket.emit('mark_recovered', report);
        closeModal('recoveryModal');
        window.showAppToast('Recovery report sent');
        return;
    }

    // For sondehub recoveries, do the request in-browser.
    setModalBusy('recoveryModal', true);
    ChaseCar.markRecovered(
        report.payload_call, report.last_pos[0], report.last_pos[1], report.recovered, report.my_call, report.message
    ).done(function(){
        window.showAppToast('Recovery reported');
        // The dialog may have been reopened for another payload meanwhile.
        if (recovery_modal_state === report) {
            closeModal('recoveryModal');
        }
    }).fail(function(jqXHR){
        var reason = jqXHR.responseJSON && jqXHR.responseJSON.message;
        var message = 'SondeHub didn\'t accept the report' + (reason ? ': ' + reason : '. Check the connection and try again.');
        if (recovery_modal_state === report && $('#recoveryModal').hasClass('is-open')) {
            setModalBusy('recoveryModal', false);
            setFieldError($footer, message);
        } else {
            window.showAppToast(message);
        }
    });
}

$(document).on('click', '#recoveryUseCarPositionBtn', setRecoveryCarPosition);
$(document).on('click', '#recoveryModalSubmitBtn', submitRecoveryModal);
