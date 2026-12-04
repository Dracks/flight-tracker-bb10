.pragma library

// ---------------------------------------------------------------------------
// Data sanitation for FlightTracker BB10.
//
// Every string shown in QML passes through here first. We target BB10's Qt 4.8
// QtScript engine (bb.cascades 1.3), so this file stays ECMAScript-3 safe:
//   * no String.prototype.trim / Array.isArray reliance (use regex + typeof)
//   * `isFinite` / `isNaN` globals instead of Number.isFinite / Number.isNaN
// Times are always device-local: `new Date(ts * 1000)`.
// ---------------------------------------------------------------------------

// User-facing message shown when anything goes wrong. Never a raw HTTP error.
var GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

function _trim(s) {
    return String(s).replace(/^\s+|\s+$/g, '');
}

// Normalize any displayed string: drop control chars, collapse whitespace,
// trim ends. Returns '' for missing/unrenderable values.
function _clean(v) {
    if (v === undefined || v === null) return '';
    if (typeof v === 'object') return '';   // non-scalar payloads are not displayable
    var s = String(v);
    s = s.replace(/[\x00-\x1F\x7F]/g, ' ');   // strip control characters
    s = s.replace(/\s+/g, ' ');                // collapse whitespace runs
    return _trim(s);
}

// Validate a Unix-seconds timestamp. Returns a finite number, or 0 when the
// value is missing/invalid/zero. Accepts numbers and trimmed numeric strings.
function _ts(v) {
    if (v === undefined || v === null || v === '' || typeof v === 'boolean') return 0;
    var n;
    if (typeof v === 'number') {
        n = v;
    } else {
        var s = _trim(String(v));
        if (s === '') return 0;
        n = Number(s);
    }
    if (isNaN(n) || !isFinite(n)) return 0;
    return n;
}

function _pickTs(flight, prefix) {
    var f = flight || {};
    var a = _ts(f[prefix + '_actual_ts']);
    var e = _ts(f[prefix + '_estimated_ts']);
    var s = _ts(f[prefix + '_time_ts']);
    if (a) return {kind: 'actual', ts: a};
    if (e) return {kind: 'estimated', ts: e};
    if (s) return {kind: 'scheduled', ts: s};
    return {kind: 'unknown', ts: 0};
}

function timeKind(flight, prefix) { return _pickTs(flight || {}, prefix).kind; }

function timeText(flight, prefix) {
    var p = _pickTs(flight || {}, prefix);
    if (!p.ts) return '';
    var d = new Date(p.ts * 1000);            // device-local time
    if (isNaN(d.getTime())) return '';        // invalid date -> render nothing
    var hh = ('0' + d.getHours()).slice(-2);
    var mm = ('0' + d.getMinutes()).slice(-2);
    return hh + ':' + mm;
}

function delayText(flight, prefix) {
    var d = _ts((flight || {})[prefix + '_delayed']);
    if (!d) return '';
    return "Delayed " + _clean(String(d)) + "'";
}

function gateText(flight, prefix) {
    var f = flight || {};
    var gate = _clean(f[prefix + '_gate']);         // trim whitespace / junk
    var terminal = _clean(f[prefix + '_terminal']); // never leave "Terminal " dangling
    if (gate && terminal) return 'Gate: ' + gate + ' Terminal ' + terminal;
    if (gate) return 'Gate: ' + gate;
    if (terminal) return 'Terminal ' + terminal;
    return '';
}

// A usable `updated` timestamp exists and renders to a real local date.
function hasUpdatedTimestamp(flight) {
    var u = _ts((flight || {}).updated);
    if (!u) return false;
    var d = new Date(u * 1000);               // device-local time
    if (isNaN(d.getTime())) return false;
    return updatedText(flight) !== '';
}

function updatedText(flight) {
    var u = _ts((flight || {}).updated);
    if (!u) return '';
    var d = new Date(u * 1000);               // device-local time
    if (isNaN(d.getTime())) return '';
    var pad = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
        ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function statusColor(status) {
    var s = _clean(status);
    if (s === 'scheduled') return 'blue';
    if (s === 'en-route') return 'yellow';
    if (s === 'landed') return 'green';
    return 'grey';
}

// Generic, safe text for any displayed scalar. `fallback` defaults to ''.
function safeText(value, fallback) {
    var fb = (fallback === undefined || fallback === null) ? '' : String(fallback);
    if (value === undefined || value === null) return fb;
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'number') {
        if (isNaN(value) || !isFinite(value)) return fb;
        return String(value);
    }
    var s = _clean(value);
    return s === '' ? fb : s;
}

// Patterns that identify raw transport/HTTP error strings. These must NEVER be
// shown verbatim; they are replaced with GENERIC_ERROR_MESSAGE.
var RAW_HTTP_ERROR_PATTERNS = [
    /^\s*\d{3}\b/,                                                  // "500 Internal Server Error"
    /\b\d{3}\s+(?:error|internal server error|not found|forbidden|unauthorized|bad request|server error)\b/i,
    /\berror\s*:?\s*\d{3}\b/i,                                      // "Error 500" / "error: 500"
    /\bhttp\s*status\s*\d{3}\b/i,                                   // "HTTP status 500"
    /\bhttp\s*\/\s*\d(?:\.\d+)?\s+\d{3}\b/i,                        // "HTTP/1.1 500"
    /\bhttp\s+\d{3}\b/i,                                            // "HTTP 500"
    /\bhttp\s*\d{3}\b/i,                                            // "HTTP500"
    /\bhttps?\s*:\s*\/\/\S+/i,                                      // embedded request URL
    /\b(?:GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s+https?:\/\/\S+/i, // raw request line
    /\b(?:internal server error|server error|bad gateway|service unavailable|gateway time-?out|bad request|unauthorized|forbidden|not found|method not allowed|not implemented|request time-?out|timed out)\b/i,
    /\b(?:failed to fetch|network\s*error|connection refused|connection reset(?: by peer)?|host not found|name or service not known|temporary failure in name resolution|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN)\b/i
];

function _looksLikeRawHttpError(s) {
    for (var i = 0; i < RAW_HTTP_ERROR_PATTERNS.length; i++) {
        if (RAW_HTTP_ERROR_PATTERNS[i].test(s)) return true;
    }
    return false;
}

// Sanitize an error for inline display. Accepts strings or structured
// APIError-like objects. Raw HTTP/transport error strings -> generic message.
// Always returns a non-empty, trimmed, control-char-free string.
function errorText(message) {
    var raw = '';
    if (message === undefined || message === null) {
        raw = '';
    } else if (typeof message === 'string') {
        raw = message;
    } else if (typeof message === 'number') {
        raw = isNaN(message) || !isFinite(message) ? '' : String(message);
    } else if (typeof message === 'boolean') {
        raw = '';
    } else if (typeof message === 'object') {
        // Structured APIError: prefer an explicit message field.
        if (typeof message.message === 'string') {
            raw = message.message;
        } else if (message.message !== undefined && message.message !== null) {
            raw = String(message.message);
        } else if (typeof message.error === 'string') {
            raw = message.error;
        } else if (message.error && typeof message.error === 'object' &&
                   typeof message.error.message === 'string') {
            raw = message.error.message;
        } else if (typeof message.text === 'string') {
            raw = message.text;
        } else {
            raw = '';
        }
    } else {
        raw = '';
    }

    var cleaned = _clean(raw);
    if (cleaned === '') return GENERIC_ERROR_MESSAGE;
    if (_looksLikeRawHttpError(cleaned)) return GENERIC_ERROR_MESSAGE;
    return cleaned;
}

var FlightLogic = {
    timeKind: timeKind, timeText: timeText, delayText: delayText,
    gateText: gateText, updatedText: updatedText, hasUpdatedTimestamp: hasUpdatedTimestamp,
    statusColor: statusColor, safeText: safeText,
    errorText: errorText, sanitizeErrorMessage: errorText, safeErrorMessage: errorText,
    GENERIC_ERROR_MESSAGE: GENERIC_ERROR_MESSAGE
};
if (typeof module !== 'undefined') module.exports = FlightLogic;
