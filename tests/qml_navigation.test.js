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

function qmlFiles(dir) {
  let found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found = found.concat(qmlFiles(full));
    } else if (entry.name.endsWith('.qml')) {
      found.push(full);
    }
  }
  return found;
}

const assets = path.join(__dirname, '..', 'assets');
const mainQml = fs.readFileSync(path.join(assets, 'main.qml'), 'utf8');

test('main.qml declares the navigationPane id used by every pushed page', () => {
  assert.ok(/\bid\s*:\s*navigationPane\b/.test(mainQml),
    'assets/main.qml must declare id: navigationPane; page files call navigationPane.push/pop/top');
});

test('page files that use navigationPane expect the main id', () => {
  const users = qmlFiles(assets)
    .filter((file) => /\bnavigationPane\s*[.(]/.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(assets, file));
  assert.ok(users.length > 0, 'expected at least one page to use navigationPane');
});

test('navigationPane.top is read as a property, never called as a function', () => {
  const offenders = qmlFiles(assets)
    .filter((file) => /\bnavigationPane\.top\s*\(/.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(assets, file));
  assert.deepStrictEqual(offenders, [],
    'NavigationPane.top is a Q_PROPERTY; calling it throws and aborts the handler');
});

test('SearchPage owns its search and cancels it before opening Settings', () => {
  const src = fs.readFileSync(path.join(assets, 'SearchPage.qml'), 'utf8');
  assert.ok(/property bool pendingSearch/.test(src), 'SearchPage needs a pendingSearch flag');
  assert.ok(/flightService\.cancelSearch\(\)/.test(src), 'Settings must cancel an in-flight search');
  assert.ok(/function openSettings/.test(src), 'Settings opening must be cancellable');
});

test('FlightDetailPage owns a repeat and cancels it when destroyed', () => {
  const src = fs.readFileSync(path.join(assets, 'FlightDetailPage.qml'), 'utf8');
  assert.ok(/property bool pendingRepeat/.test(src), 'FlightDetailPage needs a pendingRepeat flag');
  assert.ok(/Component\.onDestruction/.test(src), 'a popped Detail page must clean up its repeat');
  assert.ok(/flightService\.cancelSearch\(\)/.test(src), 'destruction must cancel the repeat');
});

test('SearchPage focuses the flight field once the scene is ready', () => {
  const src = fs.readFileSync(path.join(assets, 'SearchPage.qml'), 'utf8');
  assert.ok(/Application\.scene/.test(src), 'requestFocus() in creationCompleted runs before the field is in the UI tree');
  assert.ok(/onAppSceneChanged/.test(src), 'focus must wait for the scene to be attached');
});

test('FlightDetailPage hides the updated label when there is no timestamp', () => {
  const src = fs.readFileSync(path.join(assets, 'FlightDetailPage.qml'), 'utf8');
  assert.ok(/visible:\s*detailPage\.updatedLabel\s*!==\s*""/.test(src),
    'the footer must not render "Updated on: " with an empty value');
});
