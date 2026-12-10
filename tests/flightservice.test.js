const assert = require('assert');
const fs = require('fs');
const path = require('path');

function test(name, fn) {
  try {
    fn();
    console.log('ok - ' + name);
  } catch (e) {
    console.error('not ok - ' + name);
    console.error(e.stack);
    process.exitCode = 1;
  }
}

const root = path.join(__dirname, '..');
const header = fs.readFileSync(path.join(root, 'src', 'flightservice.h'), 'utf8');
const source = fs.readFileSync(path.join(root, 'src', 'flightservice.cpp'), 'utf8');

test('FlightService exposes cancelSearch to QML', () => {
  assert.ok(/Q_INVOKABLE\s+void\s+cancelSearch\s*\(\s*\)/.test(header),
    'QML must be able to abandon an in-flight request when a page goes away');
});

test('network errors never surface QNetworkReply::errorString()', () => {
  assert.ok(!/->errorString\s*\(\s*\)/.test(source),
    'errorString() embeds the request URL, including api_key, in the visible error label');
});

test('the API key is lower-cased before it is saved', () => {
  const saveBody = source.slice(
    source.indexOf('void FlightService::setApiKey'),
    source.indexOf('void FlightService::searchFlight'));
  const normalizeAt = saveBody.indexOf('toLower');
  const persistAt = saveBody.indexOf('m_settings.setValue');
  assert.ok(normalizeAt >= 0,
    'BlackBerry auto-capitalises the first character typed into the field');
  assert.ok(persistAt > normalizeAt,
    'the key must be lower-cased before it is written to QSettings');
  assert.ok(/m_apiKey\s*=\s*normalized/.test(saveBody),
    'the in-memory key must match the stored key');
});

test('the API key loaded from settings is normalized too', () => {
  const ctorBody = source.slice(
    source.indexOf('FlightService::FlightService'),
    source.indexOf('QString FlightService::apiKey'));
  assert.ok(/toLower\s*\(\s*\)/.test(ctorBody),
    'a key saved by an older build could still have an auto-capitalised first character');
});
