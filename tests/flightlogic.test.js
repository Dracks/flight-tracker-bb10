const assert = require('assert');
const fs = require('fs');
const path = require('path');

// QML `.pragma library` is not valid Node syntax; strip it and evaluate the
// same source so QML and the host tests exercise one file (see plan ruling).
const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'components', 'flightlogic.js'), 'utf8')
  .replace(/^\s*\.pragma library\s*/, '');
const mod = { exports: {} };
new Function('module', 'exports', src)(mod, mod.exports);
const FlightLogic = mod.exports;

function test(name, fn) { try { fn(); console.log('ok - ' + name); } catch (e) { console.error('not ok - ' + name); console.error(e.stack); process.exitCode = 1; } }

test('timeKind picks actual over estimated/scheduled', () => {
  assert.strictEqual(FlightLogic.timeKind({dep_actual_ts:1, dep_estimated_ts:2, dep_time_ts:3}, 'dep'), 'actual');
});
test('timeKind picks estimated over scheduled', () => {
  assert.strictEqual(FlightLogic.timeKind({dep_estimated_ts:2, dep_time_ts:3}, 'dep'), 'estimated');
});
test('timeKind picks scheduled', () => {
  assert.strictEqual(FlightLogic.timeKind({dep_time_ts:3}, 'dep'), 'scheduled');
});
test('timeKind unknown when missing', () => {
  assert.strictEqual(FlightLogic.timeKind({}, 'dep'), 'unknown');
});
test('timeText formats device-local HH:mm zero-padded', () => {
  const ts = 1681155120; // 2023-04-10T19:32:00Z
  const d = new Date(ts * 1000);
  const hh = ('0' + d.getHours()).slice(-2);
  const mm = ('0' + d.getMinutes()).slice(-2);
  assert.strictEqual(FlightLogic.timeText({dep_estimated_ts: ts, dep_time_ts: 1}, 'dep'), hh + ':' + mm);
});
test('timeText empty when unknown', () => {
  assert.strictEqual(FlightLogic.timeText({}, 'arr'), '');
});
test('delayText shows minutes only when delayed', () => {
  assert.strictEqual(FlightLogic.delayText({dep_delayed: 32}, 'dep'), "Delayed 32'");
  assert.strictEqual(FlightLogic.delayText({dep_delayed: 0}, 'dep'), '');
  assert.strictEqual(FlightLogic.delayText({}, 'arr'), '');
});
test('gateText handles gate+terminal, terminal only, missing', () => {
  assert.strictEqual(FlightLogic.gateText({dep_gate:'D6', dep_terminal:'1'}, 'dep'), 'Gate: D6 Terminal 1');
  assert.strictEqual(FlightLogic.gateText({dep_terminal:'1'}, 'dep'), 'Terminal 1');
  assert.strictEqual(FlightLogic.gateText({}, 'dep'), '');
});
test('gateText omits the terminal word when only a gate is present', () => {
  assert.strictEqual(FlightLogic.gateText({dep_gate:'D6'}, 'dep'), 'Gate: D6');
});
test('statusColor maps known states and defaults grey', () => {
  assert.strictEqual(FlightLogic.statusColor('scheduled'), 'blue');
  assert.strictEqual(FlightLogic.statusColor('en-route'), 'yellow');
  assert.strictEqual(FlightLogic.statusColor('landed'), 'green');
  assert.strictEqual(FlightLogic.statusColor('cancelled'), 'grey');
  assert.strictEqual(FlightLogic.statusColor(undefined), 'grey');
});
test('updatedText is non-empty for epoch and empty for missing', () => {
  assert.notStrictEqual(FlightLogic.updatedText({updated: 1681146604}), '');
  assert.strictEqual(FlightLogic.updatedText({}), '');
});
