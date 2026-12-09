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
