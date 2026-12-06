# Recent Searches and About Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a SQLite-backed Recent searches page and an About page to the BB10 Flight Tracker, both reachable from the Search page.

**Architecture:** A C++ `RecentStore` QObject owns a raw `sqlite3` connection in the app's settings directory and exposes `recents`, `record()`, and `clear()` to QML. `FlightService` records only completed searches into it. Two new Cascades pages consume the store: `RecentPage.qml` and `AboutPage.qml`, opened from new Search-page actions.

**Tech Stack:** Qt 4.8 / Cascades 1.3 (`bb.cascades`, QtQuick 1), C++ with the raw `sqlite3` C API (3.7.14.1), CMake/BB10 toolchain, Node-based static tests.

**Spec:** `docs/superpowers/specs/2026-12-06-recent-searches-and-about-design.md`

## Global Constraints

- Target Qt 4.8 / `import bb.cascades 1.3`; no `WorkerScript`, no `QtQuick.LocalStorage`.
- Use the raw `sqlite3` C API. Do **not** use `QSqlDatabase`: the QSQLITE driver plugin is absent on toolchain and device.
- Keep exactly **10** rows, newest first.
- Record **successful** searches only.
- Normalize stored flight numbers with `trimmed().toUpper()`.
- DB file: `recent_flights.db` in the same directory as the `QSettings` file (`QSettings("org.dracks", "FlightTracker")`).
- App id: `es.jaumesingla.flighttracker`; version shown on About: `0.1.0`.
- Any DB failure must log once and behave as an empty store; never crash.
- No new third-party dependencies or permissions.
- Existing phase-1 bugfix work is currently uncommitted in the working tree; commit it before Task 1 so these commits stay focused.

## Review Focus

- A recent-search tap starts a search while the navigation stack is still transitioning; if the reply arrives before `SearchPage` is top, the detail page is silently dropped. The `RecentPage` trigger and `SearchPage.searchNumber` must make this order safe, and the device check must open a detail page from a recent.
- The DB cannot be opened or the directory is not writable (fresh install/sandbox): the app must still launch and show an empty recents list rather than crash.
- A successful Airlabs response without a `flight_iata` field must fall back to the requested number, not record an empty key.
- Searching the same flight repeatedly must update one row and bump its count, never duplicate, and the list must stay capped at 10.
- Odd input (lowercase, surrounding spaces, very long value) must neither corrupt SQL (all values bound) nor create duplicate rows (normalized key).

---

### Task 1: `RecentStore` SQLite storage class

**Files:**
- Create: `src/recentstore.h`
- Create: `src/recentstore.cpp`
- Modify: `CMakeLists.txt`
- Test: `tests/recents.test.js`

**Interfaces:**
- Produces: `class RecentStore : public QObject`
  - `explicit RecentStore(QObject *parent = 0);`
  - `QVariantList recents() const;`
  - `Q_INVOKABLE void record(const QString &flightIata);`
  - `Q_INVOKABLE void clear();`
  - signal `void recentsChanged();`
  - `Q_PROPERTY(QVariantList recents READ recents NOTIFY recentsChanged)`
  - Each `recents` entry: `{ flight_iata: string, last_searched: number(ms), search_count: number }`

- [ ] **Step 1: Write the failing test**

Create `tests/recents.test.js`:

```js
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
const header = fs.readFileSync(path.join(root, 'src', 'recentstore.h'), 'utf8');
const source = fs.readFileSync(path.join(root, 'src', 'recentstore.cpp'), 'utf8');
const mainSrc = fs.readFileSync(path.join(root, 'src', 'main.cpp'), 'utf8');
const cmake = fs.readFileSync(path.join(root, 'CMakeLists.txt'), 'utf8');

test('RecentStore exposes recents, record, clear to QML', () => {
  assert.ok(/class\s+RecentStore\s*:\s*public\s+QObject/.test(header));
  assert.ok(/Q_PROPERTY\s*\(\s*QVariantList\s+recents\s+READ\s+recents\s+NOTIFY\s+recentsChanged\s*\)/.test(header));
  assert.ok(/Q_INVOKABLE\s+void\s+record\s*\(\s*const\s+QString\s*&/.test(header));
  assert.ok(/Q_INVOKABLE\s+void\s+clear\s*\(\s*\)/.test(header));
});

test('RecentStore schema and 10-row cap', () => {
  assert.ok(/CREATE TABLE IF NOT EXISTS recent_flights/.test(source));
  assert.ok(/flight_iata\s+TEXT\s+PRIMARY KEY/.test(source));
  assert.ok(/last_searched\s+INTEGER\s+NOT NULL/.test(source));
  assert.ok(/search_count\s+INTEGER\s+NOT NULL/.test(source));
  assert.ok(/ORDER BY\s+last_searched\s+DESC\s+LIMIT\s+10/.test(source));
});

test('RecentStore binds values and normalizes the key', () => {
  assert.ok(/sqlite3_bind_text/.test(source), 'user values must be bound, not concatenated');
  assert.ok(/sqlite3_bind_int64/.test(source), 'timestamps must be bound as int64');
  assert.ok(/toUpper\s*\(\s*\)/.test(source), 'flight numbers must be normalized before storage');
  assert.ok(/trimmed\s*\(\s*\)/.test(source));
});

test('RecentStore survives a failed open', () => {
  assert.ok(/if\s*\(\s*!m_db\s*\)/.test(source),
    'every DB operation must guard a failed open instead of crashing');
});

test('build includes the new sources and runs moc over the header', () => {
  assert.ok(/src\/recentstore\.cpp/.test(cmake));
  assert.ok(/src\/recentstore\.h/.test(cmake));
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/recents.test.js`
Expected: FAIL (cannot read `src/recentstore.h`).

- [ ] **Step 3: Implement the header and source**

Create `src/recentstore.h` with the interface above, forward-declaring `struct sqlite3;` and holding `sqlite3 *m_db; QString m_path;`.

In `src/recentstore.cpp`:
- Compute `m_path` from `QFileInfo(QSettings("org.dracks", "FlightTracker").fileName()).absoluteDir()`, creating the directory if needed, then `filePath("recent_flights.db")`.
- Open with `sqlite3_open_v2(..., SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE, 0)`. On failure set `m_db = 0` and `qWarning()` once.
- Create the table with the exact schema from the spec.
- `recents()` returns up to 10 rows ordered by `last_searched DESC`, building `QVariantMap` rows.
- `record()` normalizes, runs `UPDATE ... SET last_searched = ?, search_count = search_count + 1 WHERE flight_iata = ?`, inserts when `sqlite3_changes(m_db) == 0`, then prunes with the spec's `NOT IN (... LIMIT 10)` statement, and emits `recentsChanged()`.
- `clear()` deletes all rows and emits `recentsChanged()`.
- Guard every method with `if (!m_db) return;` (except the constructor). Close the DB in the destructor.

Modify `CMakeLists.txt`: add `src/recentstore.cpp` to `add_executable`, and add `src/recentstore.h` to `qt4_wrap_cpp(MOC_SOURCES ...)`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node tests/recents.test.js`
Expected: all tests `ok`.

- [ ] **Step 5: Compile**

Run: `./build.sh compile`
Expected: builds `src/recentstore.cpp` and links with no errors.

- [ ] **Step 6: Commit**

```bash
git add src/recentstore.h src/recentstore.cpp CMakeLists.txt tests/recents.test.js
git commit -m "feat: add SQLite-backed recent flight store"
```

---

### Task 2: Record successful searches from `FlightService`

**Files:**
- Modify: `src/flightservice.h`
- Modify: `src/flightservice.cpp`
- Modify: `src/main.cpp`
- Test: `tests/recents.test.js` (append tests)

**Interfaces:**
- Consumes: `RecentStore::record(const QString &)`.
- Produces: `explicit FlightService(RecentStore *recentStore, QObject *parent = 0);`
- Produces: QML context property `recentStore` in `main.cpp`.

- [ ] **Step 1: Write the failing tests**

Append to `tests/recents.test.js`:

```js
const flightSource = fs.readFileSync(path.join(root, 'src', 'flightservice.cpp'), 'utf8');

test('FlightService records only successful searches', () => {
  const success = flightSource.slice(flightSource.indexOf('const QVariantMap response'));
  assert.ok(/m_recentStore->record\s*\(/.test(success),
    'a ready flight must be recorded');
  assert.ok(success.indexOf('m_recentStore->record') < success.indexOf('emit flightReady'),
    'record before emitting so the list is fresh when the detail page opens');
  const searchBody = flightSource.slice(
    flightSource.indexOf('void FlightService::searchFlight'),
    flightSource.indexOf('void FlightService::onTimeout'));
  assert.ok(!/m_recentStore->record/.test(searchBody),
    'failed or in-flight searches must not be recorded');
});

test('a missing flight_iata falls back to the requested number', () => {
  assert.ok(/value\s*\(\s*"flight_iata"\s*\)/.test(flightSource));
  assert.ok(/m_pendingFlightNr/.test(flightSource),
    'the requested number must be kept as the fallback key');
});

test('main.cpp exposes recentStore and injects it into FlightService', () => {
  assert.ok(/RecentStore\s+recentStore/.test(mainSrc));
  assert.ok(/setContextProperty\s*\(\s*"recentStore"/.test(mainSrc));
  assert.ok(/FlightService\s+flightService\s*\(\s*&recentStore/.test(mainSrc));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node tests/recents.test.js`
Expected: the three new tests FAIL.

- [ ] **Step 3: Implement**

- `src/flightservice.h`: forward-declare `class RecentStore;`, change the constructor to `explicit FlightService(RecentStore *recentStore, QObject *parent = 0);`, add `RecentStore *m_recentStore;` and `QString m_pendingFlightNr;`.
- `src/flightservice.cpp`: initialize `m_recentStore(recentStore)`, `m_pendingFlightNr()`. In `searchFlight`, after the API-key check, set `m_pendingFlightNr = flightNr.toUpper();`. In the success path, after the `response.isEmpty()` guard and before `emit flightReady(...)`:
  ```cpp
  QString recorded = response.value("flight_iata").toString().trimmed();
  if (recorded.isEmpty()) {
      recorded = m_pendingFlightNr;
  }
  if (m_recentStore) {
      m_recentStore->record(recorded);
  }
  ```
- `src/main.cpp`: include `"recentstore.h"`, construct `RecentStore recentStore(&app);` before the service, pass it to `FlightService flightService(&recentStore, &app);`, and add `document->documentContext()->setContextProperty("recentStore", &recentStore);`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node tests/recents.test.js`
Expected: all tests `ok`.

- [ ] **Step 5: Compile**

Run: `./build.sh compile`
Expected: builds and links with no errors.

- [ ] **Step 6: Commit**

```bash
git add src/flightservice.h src/flightservice.cpp src/main.cpp tests/recents.test.js
git commit -m "feat: record successful searches in recent store"
```

---

### Task 3: Recent searches page

**Files:**
- Create: `assets/RecentPage.qml`
- Modify: `assets/SearchPage.qml`
- Test: `tests/recents.test.js` (append page tests)

**Interfaces:**
- Consumes: `recentStore.recents`, `recentStore.clear()`, `SearchPage.searchNumber(number)`.
- Produces: `SearchPage.searchNumber(number)` and `SearchPage.openRecent()`; the destination page `RecentPage.qml`.

- [ ] **Step 1: Write the failing tests**

Append to `tests/recents.test.js`:

```js
const assets = path.join(root, 'assets');
const recentQml = fs.readFileSync(path.join(assets, 'RecentPage.qml'), 'utf8');
const searchQml = fs.readFileSync(path.join(assets, 'SearchPage.qml'), 'utf8');

test('RecentPage lists and clears the store', () => {
  assert.ok(/recentStore\.recents/.test(recentQml));
  assert.ok(/recentStore\.clear\s*\(/.test(recentQml));
  assert.ok(/ListView/.test(recentQml));
  assert.ok(/ArrayDataModel/.test(recentQml));
  assert.ok(/ListItemData\.flight_iata/.test(recentQml));
});

test('RecentPage re-runs a search through the root page', () => {
  assert.ok(/navigationPane\.at\s*\(\s*0\s*\)/.test(recentQml),
    'resolve the SearchPage from the stack, not a cross-file id');
  assert.ok(/searchNumber\s*\(/.test(recentQml));
});

test('SearchPage opens Recent and can run a search by number', () => {
  assert.ok(/function\s+searchNumber\s*\(/.test(searchQml));
  assert.ok(/function\s+openRecent\s*\(/.test(searchQml));
  assert.ok(/source:\s*"RecentPage\.qml"/.test(searchQml));
  assert.ok(/title:\s*"Recent searches"/.test(searchQml));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node tests/recents.test.js`
Expected: the page tests FAIL.

- [ ] **Step 3: Implement `assets/RecentPage.qml`**

Cascades page with:
- `titleBar: TitleBar { title: "Recent searches" }`
- `property bool hasRecents: false`
- A `ListView` over `ArrayDataModel { id: recentModel }`, `listItemComponents` containing a `ListItemComponent` with `StandardListItem { title: ListItemData.flight_iata; description: "Searched " + ListItemData.search_count + " time(s)" }`.
- `onTriggered`: `var item = recentModel.data(indexPath); if (item && item.flight_iata) triggerSearch(item.flight_iata);`
- `function refresh()`: clear the model, then append each entry of `recentStore.recents`, and set `hasRecents`.
- `function triggerSearch(number)`: `var root = navigationPane.at(0); navigationPane.pop(); if (root && typeof root.searchNumber === "function") root.searchNumber(number);`
- `onCreationCompleted: refresh()`
- Empty-state `Label { text: "No recent searches yet"; visible: !recentPage.hasRecents }` centered over the list.
- `actions`: `ActionItem { title: "Clear"; shortcuts: [ Shortcut { key: "c" } ]; onTriggered: { recentStore.clear(); refresh(); } }`.

- [ ] **Step 4: Implement the SearchPage hook**

In `assets/SearchPage.qml`:
- Add `function searchNumber(number)` that trims, sets `flightNr.text`, and calls `doSearch()`.
- Add `function cancelPendingSearch()` that mirrors the cancel logic in `openSettings`, and call it from `openSettings` and `openRecent`.
- Add `function openRecent()` that cancels any search and pushes `recentDef.createObject()` **only if it is non-null** (a failed QML document loads as null, as the detail page once did).
- Add `ActionItem { title: "Recent searches"; shortcuts: [ Shortcut { key: "r" } ]; onTriggered: searchPage.openRecent() }`.
- Add `ComponentDefinition { id: recentDef; source: "RecentPage.qml" }` to `attachedObjects`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `node tests/recents.test.js && node tests/qml_navigation.test.js`
Expected: all tests `ok`.

- [ ] **Step 6: Build the package**

Run: `./build.sh`
Expected: `build/es.jaumesingla.flighttracker.bar` is produced.

- [ ] **Step 7: Commit**

```bash
git add assets/RecentPage.qml assets/SearchPage.qml tests/recents.test.js
git commit -m "feat: add recent searches page"
```

---

### Task 4: About page

**Files:**
- Create: `assets/AboutPage.qml`
- Test: `tests/recents.test.js` (append about test)

**Interfaces:**
- Consumes: nothing.
- Produces: the destination page `AboutPage.qml`, plus `SearchPage.openAbout()` and `aboutDef`.

- [ ] **Step 1: Write the failing test**

Append to `tests/recents.test.js`:

```js
const aboutQml = fs.readFileSync(path.join(assets, 'AboutPage.qml'), 'utf8');

test('AboutPage shows the app, version, source, and credits', () => {
  assert.ok(/Flight Tracker/.test(aboutQml));
  assert.ok(/0\.1\.0/.test(aboutQml));
  assert.ok(/gitlab\.com\/dracks\/flight-tracker-slx/.test(aboutQml));
  assert.ok(/Airlabs/.test(aboutQml));
  assert.ok(!/QuickLaunch/.test(aboutQml),
    'do not copy the Sailfish About page\'s stray QuickLaunch line');
});

test('SearchPage opens About', () => {
  assert.ok(/function\s+openAbout\s*\(/.test(searchQml));
  assert.ok(/source:\s*"AboutPage\.qml"/.test(searchQml));
  assert.ok(/title:\s*"About"/.test(searchQml));
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tests/recents.test.js`
Expected: the About test FAILS.

- [ ] **Step 3: Implement `assets/AboutPage.qml`**

Cascades page with:
- `titleBar: TitleBar { title: "About" }`
- `content: ScrollView { Container { ... } }`
- Logo: `Image { imageSource: "asset:///icon.png"; horizontalAlignment: HorizontalAlignment.Center; preferredWidth: ui.du(20); preferredHeight: ui.du(20); scalingMethod: ScalingMethod.AspectFit }`
- `Label { "Flight Tracker"; textStyle.fontSize: FontSize.XLarge; horizontalAlignment: Center }`
- `Label { "Version 0.1.0"; horizontalAlignment: Center }`
- A section label "Flight data by Airlabs" and the URL `https://gitlab.com/dracks/flight-tracker-slx` as multiline text.
- `Label { "Thanks: Poetaster" }`.

Then wire it in `assets/SearchPage.qml`: add `function openAbout()` (cancel any pending search, then push `aboutDef.createObject()` only if non-null), an `ActionItem { title: "About"; shortcuts: [ Shortcut { key: "a" } ]; onTriggered: searchPage.openAbout() }`, and `ComponentDefinition { id: aboutDef; source: "AboutPage.qml" }` in `attachedObjects`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node tests/recents.test.js`
Expected: all tests `ok`.

- [ ] **Step 5: Build the package**

Run: `./build.sh`
Expected: BAR produced with no errors.

- [ ] **Step 6: Commit**

```bash
git add assets/AboutPage.qml tests/recents.test.js
git commit -m "feat: add about page"
```

---

### Task 5: Device verification

**Files:** none (verification only; remove any temporary diagnostics before the final build).

- [ ] **Step 1: Install the build**

Copy `build/es.jaumesingla.flighttracker.bar` to the device `/tmp`, kill the running app, and run:
```
. /base/scripts/sudtools.sh
sud_install_package_2 -T 600 -D -p /tmp/es.jaumesingla.flighttracker.bar
```
Expected: `Sucessfully installed/updated`.

- [ ] **Step 2: Trigger successful searches**

Relaunch with the PPS launcher. If touch input cannot be automated, temporarily add a startup diagnostic in `main.qml` that calls `searchPage.searchNumber(...)` for two known-active flights, build, install, and launch. Expected: each search opens the detail page and the slog2 buffer shows no QML/asset error.

- [ ] **Step 3: Inspect the database**

Pull `/accounts/1000/appdata/<app>/data/Settings/org.dracks/recent_flights.db` to the host and query it with Python:
```
python3 - <<'PY'
import sqlite3
db = sqlite3.connect('recent_flights.db')
print(db.execute('select flight_iata, search_count, last_searched from recent_flights order by last_searched desc').fetchall())
print(db.execute('select count(*) from recent_flights').fetchone())
PY
```
Expected: exactly the searched flights, uppercase, newest first, count ≤ 10; re-searching one updates its `search_count` without adding a duplicate.

- [ ] **Step 4: Check the prune cap**

Run more than 10 distinct successful searches (or insert rows via the same `record()` path). Expected: the table never holds more than 10 rows and the oldest are removed.

- [ ] **Step 5: Verify both pages**

Open Recent searches and About from the Search actions. Expected: Recent lists the stored flights and a tap opens a detail page; About renders the logo, name, version, URL, and credits; the slog2 buffer has no QML/asset errors.

- [ ] **Step 6: Remove diagnostics and finalize**

Remove the temporary startup search, run `./build.sh`, reinstall, and confirm the app launches cleanly. Confirm `node tests/*.test.js` all pass.

- [ ] **Step 7: Commit (if diagnostics touched tracked files)**

```bash
git add -A
git commit -m "chore: remove recent-searches verification diagnostics"
```
