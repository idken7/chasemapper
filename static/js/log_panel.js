//
//   Project Horus - Browser-Based Chase Mapper - log panel
//
//   Keeps the recent server log, filtered by level. New lines scroll into view
//   only while the reader is already at the bottom.
//

var LOG_MAX_ENTRIES = 1000;
var LOG_LEVEL_LABELS = {debug: 'DEBUG', info: 'INFO', warn: 'WARN', error: 'ERROR'};
var logEntries = [];

function normalizeLogLevel(level) {
    var name = (level || '').toUpperCase();
    if (name.indexOf('ERR') !== -1 || name === 'CRITICAL') return 'error';
    if (name.indexOf('WARN') !== -1) return 'warn';
    if (name === 'DEBUG') return 'debug';
    return 'info';
}

// "2026-12-24T14:03:22Z" -> "14:03:22Z"; the full stamp is kept as a tooltip.
function buildLogLine(entry) {
    return $('<div>').addClass('log-line log-level-' + entry.level).append(
        $('<time>').attr('title', entry.timestamp).text(entry.timestamp.split('T').pop()),
        $('<span>').addClass('log-line-level').text(LOG_LEVEL_LABELS[entry.level]),
        $('<span>').addClass('log-line-msg').text(entry.msg)
    );
}

function isLogLevelShown(level) {
    return $('#logLevelFilter [data-log-level="' + level + '"]').attr('aria-pressed') === 'true';
}

function isLogAtLatest() {
    var body = $('#logPanelBody')[0];
    return body.scrollHeight - body.scrollTop - body.clientHeight < 24;
}

function scrollLogToLatest() {
    var body = $('#logPanelBody')[0];
    body.scrollTop = body.scrollHeight;
}

// Change the lines shown, holding the reader's place unless they are at the end.
function updateLogBody(change) {
    var $body = $('#logPanelBody');
    var wasAtLatest = isLogAtLatest();
    change($body);
    if (wasAtLatest) {
        scrollLogToLatest();
    }
    $('#logPanelEmpty')
        .prop('hidden', $body[0].hasChildNodes())
        .text(logEntries.length ? 'No messages at the selected levels.' : 'No log messages yet.');
    $('#logJumpLatest').prop('hidden', isLogAtLatest());
}

function renderLogEntries() {
    var shown = logEntries.filter(function(entry) { return isLogLevelShown(entry.level); });
    updateLogBody(function($body) { $body.empty().append(shown.map(buildLogLine)); });
}

function appendLogEntry(data) {
    var entry = {
        level: normalizeLogLevel(data.level),
        timestamp: data.timestamp || '',
        msg: data.msg || ''
    };
    logEntries.push(entry);
    // Trim in batches so a busy log isn't rebuilt on every line.
    if (logEntries.length > LOG_MAX_ENTRIES * 1.2) {
        logEntries = logEntries.slice(-LOG_MAX_ENTRIES);
        renderLogEntries();
    } else if (isLogLevelShown(entry.level)) {
        updateLogBody(function($body) { $body.append(buildLogLine(entry)); });
    }
}

$(document).on('click', '#logLevelFilter .log-filter-btn', function() {
    $(this).attr('aria-pressed', String(!isLogLevelShown($(this).data('log-level'))));
    renderLogEntries();
});

$(document).on('click', '#logJumpLatest', scrollLogToLatest);

// Scroll events don't bubble, so this one is bound directly.
$(function() {
    $('#logPanelBody').on('scroll', function() {
        $('#logJumpLatest').prop('hidden', isLogAtLatest());
    });
});
