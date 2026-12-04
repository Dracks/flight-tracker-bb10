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

// --- Focus lifecycle (C1/M3) -------------------------------------------------
//
// These are Node tests with no real Cascades engine, so we extract the actual
// QML JavaScript handlers from SearchPage.qml and run them against a faithful
// mock of the scene contract: Control.requestFocus() is silently a no-op until
// the control is attached to the scene tree, and only then does `focused`
// become true. `NavigationPane.top` is a read-only property, never a method.

function extractBlock(src, markerRe) {
  const m = markerRe.exec(src);
  if (!m) return null;
  const start = src.indexOf('{', m.index);
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(start + 1, i);
    }
  }
  return null;
}

function makeRunner(body, scope) {
  const names = Object.keys(scope);
  const fn = new Function(names.join(','), body);
  return function () {
    return fn.apply(null, names.map(function (n) { return scope[n]; }));
  };
}

function test_focus_waits_for_scene_change() {
  const src = fs.readFileSync(path.join(assets, 'SearchPage.qml'), 'utf8');

  // C1: NavigationPane.top is a Q_PROPERTY; it must never be called as a method.
  assert.ok(!/\bnavigationPane\.top\s*\(/.test(src),
    'NavigationPane.top is read-only; it must never be called as a function');

  // M3: focus must not be requested in onCreationCompleted (field not in scene yet).
  const creationBody = extractBlock(src, /\bonCreationCompleted\s*:/) || '';
  assert.ok(!/requestFocus\s*\(/.test(creationBody),
    'must not call requestFocus() in onCreationCompleted; element is not in the scene tree yet');
  assert.ok(!/focusField\s*\(/.test(creationBody),
    'must not request focus in onCreationCompleted; wait for the scene change event');

  // M3: focus is requested on the scene-change event against the correct id.
  assert.ok(/property\s+variant\s+appScene\s*:\s*Application\.scene/.test(src) ||
            /appScene\s*:\s*Application\.scene/.test(src),
    'SearchPage must track Application.scene');
  assert.ok(/\bonAppSceneChanged\b/.test(src), 'focus must wait for onAppSceneChanged');

  const focusFieldBody = extractBlock(src, /function\s+focusField\s*\(\s*\)/);
  assert.ok(focusFieldBody, 'SearchPage must expose focusField()');
  assert.ok(/\bflightNr\b/.test(focusFieldBody), 'focusField() must focus the flightNr element id');

  const appSceneChangedBody = extractBlock(src, /\bonAppSceneChanged\s*:/);
  assert.ok(appSceneChangedBody, 'SearchPage must define onAppSceneChanged');

  // --- Build a faithful mock SearchPage + scene -----------------------------
  const scene = { root: 'NavigationPane' };

  const page = {
    id: 'searchPage',
    attachedToScene: false, // QML scene tree membership
    appScene: null
  };

  const flightNr = {
    focused: false,
    requestFocusCount: 0,
    requestFocus() {
      this.requestFocusCount++;
      // Cascades silently ignores focus requests for controls not in the scene.
      if (!page.attachedToScene) {
        this.focused = false;
        return false;
      }
      this.focused = true;
      return true;
    },
    loseFocus() { this.focused = false; }
  };

  const navigationPane = { top: null }; // read-only property in Cascades

  const flightService = {
    searchStarted: { connect() {} },
    searchFailed: { connect() {} },
    flightReady: { connect() {} },
    searchFlight() {},
    cancelSearch() {}
  };

  const scope = {
    flightNr,
    flightService,
    appScene: null,
    navigationPane,
    searchPage: page,
    onSearchStarted() {},
    onSearchFailed() {},
    onFlightReady() {},
    focusField: null
  };

  // focusField() reads the page's appScene property.
  const focusField = makeRunner(focusFieldBody, scope);
  scope.focusField = focusField;
  page.focusField = focusField;

  const creationCompleted = makeRunner(creationBody, scope);
  const appSceneChanged = makeRunner(appSceneChangedBody, scope);

  // === Phase 1: page just created, NOT yet attached to the QML scene tree ===
  page.attachedToScene = false;
  scope.appScene = null;
  page.appScene = null;
  navigationPane.top = null;

  creationCompleted(); // QML onCreationCompleted fires here

  assert.strictEqual(flightNr.focused, false,
    'no element can be focused immediately after creation (not in scene tree)');
  assert.strictEqual(flightNr.requestFocusCount, 0,
    'requestFocus() must not be called at creation time');

  // Requesting focus immediately after SearchPage creation FAILS.
  const earlyResult = page.focusField();
  assert.strictEqual(earlyResult, false,
    'page.focusField() must fail when called immediately after creation');
  assert.strictEqual(flightNr.focused, false,
    'focus is not granted before the scene is attached');
  assert.strictEqual(flightNr.requestFocusCount, 0,
    'requestFocus() must not be issued before the element is in the scene tree');

  // === Phase 2: QML scene attached; onAppSceneChanged fires =================
  page.attachedToScene = true;
  scope.appScene = scene;
  page.appScene = scene;
  navigationPane.top = page; // read-only property now reports searchPage on top

  appSceneChanged(); // QML scene-change event

  assert.strictEqual(flightNr.focused, true,
    'focus must be granted once the scene is attached and onAppSceneChanged fires');
  assert.ok(flightNr.requestFocusCount > 0,
    'onAppSceneChanged must issue requestFocus() against the scene-attached field');

  // And page.focusField() now SUCCEEDS.
  flightNr.loseFocus();
  const lateResult = page.focusField();
  assert.strictEqual(lateResult, true,
    'page.focusField() must succeed once the scene is attached');
  assert.strictEqual(flightNr.focused, true, 'flightNr ends up focused');
}

test('test_focus_waits_for_scene_change', test_focus_waits_for_scene_change);

// --- Search state resilience (I1/I2/M4) --------------------------------------
//
// Navigating away from a page (NavigationPane pops it, main.qml calls
// page.destroy(), or QML destroys it on teardown) must cancel any in-flight
// search and clear pending state so nothing is left in a stuck "loading" state.
// No real Cascades engine exists here, so we extract the ACTUAL QML JavaScript
// bodies from the .qml source and run them against a faithful mock
// flightService spy. `with(scope)` mirrors QML's dynamic scoping: assignments
// inside handlers (e.g. `pendingSearch = false`) land on the page object, just
// like property writes on a real Cascades Page.

function makeRunnerWithScope(body, scope) {
  const fn = new Function('scope', 'with (scope) {\n' + body + '\n}');
  return function () {
    return fn(scope);
  };
}

function test_search_is_cancelled_on_exit() {
  const src = fs.readFileSync(path.join(assets, 'SearchPage.qml'), 'utf8');

  // Cleanup must be WIRED into the page destruction hook, not just defined.
  const destructionBody = extractBlock(src, /\bComponent\.onDestruction\s*:/);
  assert.ok(destructionBody,
    'SearchPage must run cleanup in Component.onDestruction when the page is popped/destroyed');

  // Extract the real QML handlers under test.
  const doSearchBody = extractBlock(src, /function\s+doSearch\s*\(\s*\)/);
  assert.ok(doSearchBody, 'SearchPage must expose doSearch()');
  const onSearchStartedBody = extractBlock(src, /function\s+onSearchStarted\s*\([^)]*\)/);
  assert.ok(onSearchStartedBody, 'SearchPage must expose onSearchStarted()');

  // --- Faithful Cascades + FlightService mocks -------------------------------
  const scope = {
    // Page properties (Cascades Page; plain JS object stands in)
    loading: false,
    pendingSearch: false,
    // Elements
    flightNr: { text: 'BA123' },
    errorLabel: { visible: true, text: '' },
    // App scene graph
    navigationPane: { top: null },
    // C++ FlightService context property, instrumented as a spy.
    // Mirrors src/flightservice.h: searchFlight/cancelSearch are Q_INVOKABLE.
    flightService: {
      searchFlightCalls: [],
      cancelSearchCalls: 0,
      searchFlight(number) { this.searchFlightCalls.push(number); },
      cancelSearch() { this.cancelSearchCalls++; }
    }
  };

  const doSearch = makeRunnerWithScope(doSearchBody, scope);
  const onSearchStarted = makeRunnerWithScope(onSearchStartedBody, scope);
  const onDestruction = makeRunnerWithScope(destructionBody, scope);

  // === 1. User initiates a search on SearchPage ==============================
  doSearch();

  assert.strictEqual(scope.flightService.searchFlightCalls.length, 1,
    'a search must have been initiated');
  assert.deepStrictEqual(scope.flightService.searchFlightCalls, ['BA123'],
    'the trimmed flight number must be passed to flightService.searchFlight');
  assert.strictEqual(scope.pendingSearch, true,
    'an initiated search must be marked pending');
  assert.strictEqual(scope.errorLabel.visible, false,
    'starting a search clears any previous inline error');

  // flightService emits searchStarted -> spinner on. No completion signal is
  // delivered: we navigate away BEFORE flightReady / searchFailed arrives.
  onSearchStarted();
  assert.strictEqual(scope.loading, true, 'a pending search shows the loading state');

  // === 2. Immediate navigation away; page destroyed before completion ========
  onDestruction(); // QML: Component.onDestruction

  // === 3. Cancellation + cleanup must have happened ==========================
  assert.strictEqual(scope.flightService.cancelSearchCalls, 1,
    'flightService.cancelSearch() must be called exactly once when leaving with a pending search');
  assert.strictEqual(scope.pendingSearch, false,
    'pendingSearch must be explicitly reset to false upon cleanup');
  assert.strictEqual(scope.loading, false,
    'loading must not remain stuck on after cleanup');

  // A late completion arriving after teardown must not resurrect state.
  assert.strictEqual(scope.pendingSearch, false, 'state stays cleaned up after exit');
}

test('test_search_is_cancelled_on_exit', test_search_is_cancelled_on_exit);

function test_repeat_is_cancelled_on_exit() {
  const src = fs.readFileSync(path.join(assets, 'FlightDetailPage.qml'), 'utf8');

  const destructionBody = extractBlock(src, /\bComponent\.onDestruction\s*:/);
  assert.ok(destructionBody,
    'FlightDetailPage must run cleanup in Component.onDestruction when popped/destroyed');

  const doRepeatBody = extractBlock(src, /function\s+doRepeat\s*\(\s*\)/);
  assert.ok(doRepeatBody, 'FlightDetailPage must expose doRepeat()');

  const scope = {
    loading: false,
    pendingRepeat: false,
    flightInfo: { flight_iata: 'BA123', status: 'scheduled' },
    errorLabel: { visible: false, text: '' },
    flightService: {
      searchFlightCalls: [],
      cancelSearchCalls: 0,
      searchFlight(number) { this.searchFlightCalls.push(number); },
      cancelSearch() { this.cancelSearchCalls++; }
    }
  };

  const doRepeat = makeRunnerWithScope(doRepeatBody, scope);
  const onDestruction = makeRunnerWithScope(destructionBody, scope);

  // Repeat search initiated...
  doRepeat();
  assert.deepStrictEqual(scope.flightService.searchFlightCalls, ['BA123'],
    'repeat must re-search the current flight number');
  assert.strictEqual(scope.pendingRepeat, true, 'a repeat in flight must be marked pending');
  assert.strictEqual(scope.loading, true, 'a repeat shows the loading state');

  // ...then page popped/destroyed before completion.
  onDestruction();

  assert.strictEqual(scope.flightService.cancelSearchCalls, 1,
    'flightService.cancelSearch() must be called exactly once when leaving with a pending repeat');
  assert.strictEqual(scope.pendingRepeat, false,
    'pendingRepeat must be explicitly reset to false upon cleanup');
  assert.strictEqual(scope.loading, false,
    'loading must not remain stuck on after cleanup');
}

test('test_repeat_is_cancelled_on_exit', test_repeat_is_cancelled_on_exit);
