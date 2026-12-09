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

const assets = path.join(__dirname, '..', 'assets');

function qml(relativePath) {
  return fs.readFileSync(path.join(assets, relativePath), 'utf8');
}

const flightTime = qml('components/FlightTime.qml');

test('FlightTime groups its fields under a plain section header', () => {
  assert.ok(/Header\s*\{/.test(flightTime), 'FlightTime must use a Header');
  assert.ok(/title:\s*flightTime\.sectionTitle/.test(flightTime),
    'the header must show sectionTitle');
  assert.ok(/mode:\s*HeaderMode\.Plain/.test(flightTime),
    'the section header must use HeaderMode.Plain');
});

test('FlightTime centres city, time, kind, delay, and gate', () => {
  const centred = flightTime.match(/textStyle\.textAlign:\s*TextAlign\.Center/g) || [];
  assert.ok(centred.length >= 5,
    'all five text labels must be centred, found ' + centred.length);
  const filled = flightTime.match(/horizontalAlignment:\s*HorizontalAlignment\.Fill/g) || [];
  assert.ok(filled.length >= 5,
    'centred labels must fill the width, found ' + filled.length);
});

test('FlightTime collapses empty delay and gate but keeps the delay red', () => {
  const hidden = flightTime.match(/visible:\s*text\s*!==\s*""/g) || [];
  assert.ok(hidden.length >= 2, 'delay and gate must hide when their text is empty');
  assert.ok(/textStyle\.color:\s*Color\.create\("#c0392b"\)/.test(flightTime),
    'the delay must keep its red colour');
});

test('AircraftInfo groups its fields under a plain section header', () => {
  const src = qml('components/AircraftInfo.qml');
  assert.ok(/Header\s*\{/.test(src), 'AircraftInfo must use a Header');
  assert.ok(/title:\s*"Airplane info"/.test(src));
  assert.ok(/mode:\s*HeaderMode\.Plain/.test(src));
  assert.ok(/visible:\s*!!\(flightInfo && flightInfo\.aircraft_icao\)/.test(src),
    'aircraft rows stay hidden when the API returns no aircraft');
});

test('AircraftInfo renders one labelled row per aircraft field', () => {
  const src = qml('components/AircraftInfo.qml');
  const rows = src.match(/\bInfoRow\s*\{/g) || [];
  assert.strictEqual(rows.length, 5, 'expected five aircraft rows, found ' + rows.length);
  for (const field of ['aircraft_icao', 'model', 'type', 'engine', 'age']) {
    assert.ok(new RegExp('value:\\s*aircraftInfo\\.field\\("' + field + '"\\)').test(src),
      'missing row value for ' + field);
  }
  assert.ok(/label:\s*"Aircraft age"/.test(src));
  assert.ok(!/text:\s*"Code: "/.test(src),
    'aircraft fields must not use the old run-on "Code: ..." labels');
});

test('InfoRow puts the label left and a wrapping value right', () => {
  const src = qml('components/InfoRow.qml');
  assert.ok(/layout:\s*StackLayout\s*\{\s*orientation:\s*LayoutOrientation\.LeftToRight\s*\}/.test(src),
    'InfoRow must lay the label and value out side by side');
  assert.ok(/text:\s*infoRow\.label/.test(src));
  assert.ok(/text:\s*infoRow\.value/.test(src));
  assert.ok(/horizontalAlignment:\s*HorizontalAlignment\.Fill/.test(src),
    'the value must take the remaining width');
  assert.ok(/multiline:\s*true/.test(src),
    'long aircraft values must wrap instead of clipping');
  assert.ok(/textStyle\.textAlign:\s*TextAlign\.Right/.test(src),
    'wrapped values must stay right-aligned');
});
