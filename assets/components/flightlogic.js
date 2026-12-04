.pragma library

function _pickTs(flight, prefix) {
    var a = flight[prefix + '_actual_ts'];
    var e = flight[prefix + '_estimated_ts'];
    var s = flight[prefix + '_time_ts'];
    if (a) return {kind: 'actual', ts: a};
    if (e) return {kind: 'estimated', ts: e};
    if (s) return {kind: 'scheduled', ts: s};
    return {kind: 'unknown', ts: 0};
}

function timeKind(flight, prefix) { return _pickTs(flight || {}, prefix).kind; }

function timeText(flight, prefix) {
    var p = _pickTs(flight || {}, prefix);
    if (!p.ts) return '';
    var d = new Date(p.ts * 1000);
    var hh = ('0' + d.getHours()).slice(-2);
    var mm = ('0' + d.getMinutes()).slice(-2);
    return hh + ':' + mm;
}

function delayText(flight, prefix) {
    var d = (flight || {})[prefix + '_delayed'];
    if (d) return "Delayed " + d + "'";
    return '';
}

function gateText(flight, prefix) {
    var f = flight || {};
    var gate = f[prefix + '_gate'];
    var terminal = f[prefix + '_terminal'];
    if (gate && terminal) return 'Gate: ' + gate + ' Terminal ' + terminal;
    if (gate) return 'Gate: ' + gate;
    if (terminal) return 'Terminal ' + terminal;
    return '';
}

function updatedText(flight) {
    var u = (flight || {}).updated;
    if (!u) return '';
    var d = new Date(u * 1000);
    var pad = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function statusColor(status) {
    var map = {scheduled: 'blue', 'en-route': 'yellow', landed: 'green'};
    return map[status] || 'grey';
}

var FlightLogic = {
    timeKind: timeKind, timeText: timeText, delayText: delayText,
    gateText: gateText, updatedText: updatedText, statusColor: statusColor
};
if (typeof module !== 'undefined') module.exports = FlightLogic;
