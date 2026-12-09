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

function blocks(src, type) {
  const result = [];
  const opener = new RegExp('\\b' + type + '\\s*\\{', 'g');
  let match;
  while ((match = opener.exec(src)) !== null) {
    let depth = 1;
    let index = opener.lastIndex;
    while (index < src.length && depth > 0) {
      if (src[index] === '{') {
        depth += 1;
      } else if (src[index] === '}') {
        depth -= 1;
      }
      index += 1;
    }
    result.push(src.slice(match.index, index));
  }
  return result;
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
  const labels = blocks(flightTime, 'Label');
  assert.strictEqual(labels.length, 5,
    'expected exactly five text labels, found ' + labels.length);
  const centred = labels.filter((block) =>
    /horizontalAlignment:\s*HorizontalAlignment\.Fill/.test(block) &&
    /textStyle\.textAlign:\s*TextAlign\.Center/.test(block));
  assert.strictEqual(centred.length, 5,
    'all five text labels must fill the width and centre, found ' + centred.length);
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
  const labels = blocks(src, 'Label');
  assert.strictEqual(labels.length, 2, 'expected a label and a value label');
  const value = labels.find((block) => block.indexOf('infoRow.value') !== -1);
  assert.ok(value, 'the value label must render infoRow.value');
  assert.ok(/layoutProperties:\s*StackLayoutProperties\s*\{\s*spaceQuota:\s*1\s*\}/.test(value),
    'the value must claim the remaining stack width with spaceQuota');
  assert.ok(/horizontalAlignment:\s*HorizontalAlignment\.Fill/.test(value),
    'the value must fill its allotted width');
  assert.ok(/multiline:\s*true/.test(value),
    'long aircraft values must wrap instead of clipping');
  assert.ok(/textStyle\.textAlign:\s*TextAlign\.Right/.test(value),
    'wrapped values must stay right-aligned');
});

test('FlightDetailPage has a content header instead of a duplicate Status line', () => {
  const src = qml('FlightDetailPage.qml');
  assert.ok(/title:\s*"Flight details"/.test(src),
    'the title bar must not repeat the flight number');
  assert.ok(/text:\s*"Flight "\s*\+\s*detailPage\.field\("flight_iata"\)/.test(src),
    'the content header must show the flight number');
  assert.ok(/text:\s*detailPage\.field\("status"\)/.test(src),
    'the content header must show the status word');
  assert.ok(/textStyle\.color:\s*detailPage\.statusColor\(\)/.test(src),
    'the status word must use the status colour');
  assert.ok(!/Status:\s*/.test(src),
    'the duplicate "Status:" line must be removed');
});

test('FlightDetailPage separates the three groups with two dividers', () => {
  const src = qml('FlightDetailPage.qml');
  const dividers = blocks(src, 'Divider');
  assert.strictEqual(dividers.length, 2,
    'expected departure/arrival and arrival/aircraft dividers, found ' + dividers.length);
  const conditional = dividers.filter((block) =>
    /visible:\s*!!\(detailPage\.flightInfo && detailPage\.flightInfo\.aircraft_icao\)/.test(block));
  assert.strictEqual(conditional.length, 1,
    'the second divider must hide together with the aircraft block');
});

test('the updated footer is centred, muted, and hidden without a timestamp', () => {
  const src = qml('FlightDetailPage.qml');
  const footers = blocks(src, 'Label').filter((block) => block.indexOf('Updated on:') !== -1);
  assert.strictEqual(footers.length, 1, 'expected exactly one updated footer label');
  const footer = footers[0];
  assert.ok(/horizontalAlignment:\s*HorizontalAlignment\.Fill/.test(footer),
    'the footer must span the page width so its text can centre');
  assert.ok(/textStyle\.textAlign:\s*TextAlign\.Center/.test(footer),
    'the footer must be centred');
  assert.ok(/visible:\s*detailPage\.updatedLabel\s*!==\s*""/.test(footer),
    'the footer must not render "Updated on: " with an empty value');
  assert.ok(/hasUpdatedTimestamp/.test(footer),
    'visibility must consider whether a timestamp is present');
});
