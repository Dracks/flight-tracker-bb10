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
