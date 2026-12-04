# FlightTracker BB10 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a small first BlackBerry 10 port of the Sailfish FlightTracker (search, Airlabs API key tutorial/settings, and flight detail with the same detail fields) as a Cascades CMake app packaged by the XIAZY bb10-toolchain.

**Architecture:** Cascades QML screens in `assets/` with a `NavigationPane`; a C++ `FlightService` QObject handles `QSettings` persistence and the Airlabs HTTP request via `QNetworkAccessManager`, exposed to QML as `flightService`. Time/status/gate derivation lives in `assets/components/flightlogic.js`, a plain-JS `.pragma library` helper used by QML and unit-tested on the host with Node.

**Tech Stack:** C++11, Qt 4.8.6, BlackBerry 10 Cascades (`bb.cascades 1.3`), `bbdata` (`JsonDataAccess`), `QNetworkAccessManager`/`QTimer`/`QSettings`, CMake 3.20, BB10Qt4 moc, Dockerized `ghcr.io/xiazy/blackberry10-toolchain`.

**Spec:** `docs/superpowers/specs/2026-12-03-flight-tracker-bb10-design.md` — the plan argues from the spec, so the spec travels with it; executors read both.

## Global Constraints

- **Target:** BlackBerry 10 10.3.x, ARMv7, Qt 4.8.6, Cascades `import bb.cascades 1.3`; no `WorkerScript`, no Qt 5 APIs.
- **JSON:** parse with `bb::data::JsonDataAccess` / `bbdata`; do not use `QJsonDocument`.
- **Toolchain layout:** `CMakeLists.txt` + `bar-descriptor.xml` at project root; `CMAKE_RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/arm/o.le-v7-g"`; configure uses `-DCMAKE_TOOLCHAIN_FILE=/opt/bb10-toolchain.cmake`.
- **QML assets:** plain files under `assets/`, loaded from `asset:///main.qml`; no `qrc`.
- **Airlabs endpoint/query:** `https://airlabs.co/api/v9/flight?api_key=<url-encoded key>&flight_iata=<url-encoded nr>`.
- **Derived display strings:** computed in `assets/components/flightlogic.js` (`.pragma library` plain JS), not C++/Qt date formatting.
- **Time display:** device-local `HH:mm` from selected epoch seconds, matching Sailfish `new Date(ts*1000)`; never use Airlabs airport-local `dep_time`/`arr_time` strings.
- **Persistence:** `QSettings("org.dracks", "FlightTracker")`, key `airlabs/apiKey`; trim; emit `apiKeyChanged` only on real change.
- **Search timeout:** ~15 s, handled by `QTimer`; ignore empty/trimmed-empty flight number.
- **No scope creep:** no recents, no About/Mockup, no Active Frame/covers, no split-flap clock, no translations, no new API provider.
- **Keyboard shortcuts:** native single-key Cascades `Shortcut` on action items, active only when a text field is not consuming the keystroke.
- **Link set:** reuse calculator example libs: `bbcascades bbdata QtDeclarative QtScript QtSvg QtSql sqlite3 z QtXmlPatterns QtGui QtNetwork socket QtCore`.
- **Package identity:** `com.dracks.flighttracker.bb10`, name `Flight Tracker`, version `0.1.0`, executable `flighttracker`, entry asset `build/cmake/arm/o.le-v7-g/flighttracker`, icon `assets/icon.png` from Sailfish `icons/128x128/FlightTracker.png`.

## Review Focus

The spec says what the software must do; its silence is not permission to break. Most likely to bite a user first:

- **Empty API key on search.** Reasonable expectation: a clear "set your Airlabs API key in Settings" error, not a request to `api_key=` and a confusing server response. Pinned in Task 2.
- **JSON `error` object with a 200 response.** Airlabs can return `{"error":{"message":...}}`; reasonable expectation: show the API error message, not a blank/crashing detail page. Pinned in Task 2.
- **Missing time/gate/aircraft fields.** Real responses omit fields; reasonable expectation: show `unknown`/empty/gated sections hidden, never "undefined" or "null" text. Pinned in Task 1.
- **Tutorial return after saving key.** Saving from Tutorial must land on Search, not back on Tutorial; a user who just followed instructions should not be trapped. Pinned in Task 5.
- **Shortcut fires while typing.** Single-key shortcuts must not steal keystrokes from the flight-number/API-key fields; the field must keep focus and receive the character. Pinned by the Cascades Shortcut/action-item contract in Task 3/4/6 and verified in Task 7.

## File Structure

- `src/flightservice.h` / `src/flightservice.cpp` — `FlightService` QObject: API key `QSettings`, Airlabs `QNetworkAccessManager` request, timeout, JSON parsing, signals. No display formatting.
- `src/main.cpp` — Cascades bootstrap: create app/service, load `asset:///main.qml`, expose `flightService`, set scene.
- `assets/components/flightlogic.js` — `.pragma library` pure JS: time kind/text, updated/delay/gate text, status color. Host-tested with Node.
- `assets/main.qml` — `NavigationPane` root; pushes Tutorial on first run when no key.
- `assets/SearchPage.qml` — flight number input, search button, loading/error state, Settings action, `S/F` shortcuts.
- `assets/TutorialPage.qml` — Airlabs key instructions, Settings button, `S` shortcut, pops when key becomes present.
- `assets/SettingsPage.qml` — API key field, explicit Save, returns to Search when opened from Tutorial.
- `assets/FlightDetailPage.qml` — detail layout, action menu with Repeat/Back/Settings and `R/B/S`.
- `assets/components/FlightTime.qml` / `AircraftInfo.qml` — reusable detail blocks.
- `tests/flightlogic.test.js` — Node unit tests for `flightlogic.js`.
- `CMakeLists.txt`, `bar-descriptor.xml`, `assets/icon.png`, `.gitignore`.

---

### Task 1: Host-testable flight display logic

**Files:**
- Create: `assets/components/flightlogic.js`
- Create: `tests/flightlogic.test.js`
- Create: `.gitignore`

**Interfaces:**
- Consumes: raw Airlabs flight `QVariantMap` fields as JS object properties (`dep_actual_ts`, `dep_estimated_ts`, `dep_time_ts`, `arr_*`, `updated`, `dep_delayed`, `arr_delayed`, `dep_gate`, `dep_terminal`, `arr_gate`, `arr_terminal`, `status`).
- Produces: `FlightLogic.timeKind(flight, prefix) -> string`, `FlightLogic.timeText(flight, prefix) -> string`, `FlightLogic.updatedText(flight) -> string`, `FlightLogic.delayText(flight, prefix) -> string`, `FlightLogic.gateText(flight, prefix) -> string`, `FlightLogic.statusColor(status) -> string`.

- [ ] **Step 1: Write the failing Node test**

Create `tests/flightlogic.test.js`:

```js
const assert = require('assert');
const FlightLogic = require('../assets/components/flightlogic.js');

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/flightlogic.test.js`
Expected: FAIL with cannot find module / function undefined.

- [ ] **Step 3: Implement `flightlogic.js`**

Create `assets/components/flightlogic.js`:

```js
.pragma library

function _pickTs(flight, prefix) {
    var a = flight[prefix + '_actual_ts'];
    var e = flight[prefix + '_estimated_ts'];
    var s = flight[prefix + '_time_ts'];
    if (a) return {kind: 'actual', ts: a};
    if (e) return {kind: 'estimated', ts: e};
    if (s) return {kind: 'scheduled', ts: s};
    return {kind: 'unknown', ts: 0};
}

function timeKind(flight, prefix) { return _pickTs(flight || {}, prefix).kind; }

function timeText(flight, prefix) {
    var p = _pickTs(flight || {}, prefix);
    if (!p.ts) return '';
    var d = new Date(p.ts * 1000);
    var hh = ('0' + d.getHours()).slice(-2);
    var mm = ('0' + d.getMinutes()).slice(-2);
    return hh + ':' + mm;
}

function delayText(flight, prefix) {
    var d = (flight || {})[prefix + '_delayed'];
    if (d) return "Delayed " + d + "'";
    return '';
}

function gateText(flight, prefix) {
    var f = flight || {};
    var gate = f[prefix + '_gate'];
    var terminal = f[prefix + '_terminal'];
    if (gate) return 'Gate: ' + gate + ' Terminal ' + (terminal || '');
    if (terminal) return 'Terminal ' + terminal;
    return '';
}

function updatedText(flight) {
    var u = (flight || {}).updated;
    if (!u) return '';
    var d = new Date(u * 1000);
    var pad = function (n) { return ('0' + n).slice(-2); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function statusColor(status) {
    var map = {scheduled: 'blue', 'en-route': 'yellow', landed: 'green'};
    return map[status] || 'grey';
}

var FlightLogic = {
    timeKind: timeKind, timeText: timeText, delayText: delayText,
    gateText: gateText, updatedText: updatedText, statusColor: statusColor
};
if (typeof module !== 'undefined') module.exports = FlightLogic;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/flightlogic.test.js`
Expected: all `ok - ...`, exit 0.

- [ ] **Step 5: Add `.gitignore` and commit**

Create `.gitignore` with:

```gitignore
build/
*.bar
*.pro.user
.DS_Store
```

```bash
git init
git add .gitignore assets/components/flightlogic.js tests/flightlogic.test.js docs/superpowers/specs/2026-12-03-flight-tracker-bb10-design.md docs/superpowers/plans/2026-12-04-flight-tracker-bb10.md
git commit -m "feat: add host-tested flight display logic"
```

### Task 2: FlightService C++ core

**Files:**
- Create: `src/flightservice.h`
- Create: `src/flightservice.cpp`

**Interfaces:**
- Consumes: Airlabs JSON over HTTPS; `QSettings("org.dracks","FlightTracker")` key `airlabs/apiKey`.
- Produces: QML context property `flightService` with `QString apiKey` (read/write, `apiKeyChanged`), `Q_INVOKABLE void searchFlight(QString flightNr)`, signals `searchStarted()`, `flightReady(QVariant flight)`, `searchFailed(QString message)`. `flight` is the raw Airlabs `response` object as `QVariantMap`.

- [ ] **Step 1: Write the failing compile check (header contract)**

Create `tests/check_flightservice_header.cpp` (temporary compile check, removed in Step 5):

```cpp
#include "flightservice.h"
#include <QtCore/QVariant>
static void check(FlightService *s) {
    QString k = s->apiKey();
    s->setApiKey(k);
    s->searchFlight(QString("VY1812"));
}
int main() { return 0; }
```

- [ ] **Step 2: Run to verify it fails**

Run: `g++ -c -I/usr/include/qt4 -I/usr/include/qt4/QtCore -I. tests/check_flightservice_header.cpp -o /tmp/check.o 2>&1 | tail -20`
Expected: FAIL because `src/flightservice.h` missing / class undefined.

- [ ] **Step 3: Implement FlightService**

Create `src/flightservice.h`:

```cpp
#ifndef FLIGHTSERVICE_H
#define FLIGHTSERVICE_H

#include <QtCore/QObject>
#include <QtCore/QSettings>
#include <QtCore/QString>
#include <QtCore/QTimer>
#include <QtCore/QVariant>
#include <QtNetwork/QNetworkAccessManager>
#include <QtNetwork/QNetworkReply>

class FlightService : public QObject
{
    Q_OBJECT
    Q_PROPERTY(QString apiKey READ apiKey WRITE setApiKey NOTIFY apiKeyChanged)

public:
    explicit FlightService(QObject *parent = 0);
    QString apiKey() const;
    void setApiKey(const QString &key);
    Q_INVOKABLE void searchFlight(QString flightNr);

signals:
    void apiKeyChanged();
    void searchStarted();
    void flightReady(QVariant flight);
    void searchFailed(QString message);

private slots:
    void onReplyFinished();

private:
    void fail(const QString &message);
    QSettings m_settings;
    QNetworkAccessManager m_network;
    QTimer m_timeout;
    QNetworkReply *m_reply;
    QString m_apiKey;
};

#endif
```

Create `src/flightservice.cpp`. Key behaviours (implement exactly):

- Constructor: `m_settings("org.dracks","FlightTracker")`, `m_reply(0)`, load `m_apiKey = m_settings.value("airlabs/apiKey","").toString().trimmed()`, `m_timeout.setSingleShot(true); m_timeout.setInterval(15000);` connect timeout to abort current reply and `fail("Request timed out")`.
- `setApiKey`: trim; if unchanged return; store to `m_settings.setValue("airlabs/apiKey", trimmed); m_apiKey = trimmed; emit apiKeyChanged();`
- `searchFlight`: `flightNr = flightNr.trimmed(); if (flightNr.isEmpty()) return; if (m_apiKey.isEmpty()) { fail("Set your Airlabs API key in Settings"); return; }` abort old reply if active; emit `searchStarted()`; build URL with `QUrl` + `addEncodedQueryItem` for `api_key` and `flight_iata`; `QNetworkRequest req(url); req.setRawHeader("Accept","application/json"); m_reply = m_network.get(req); connect finished; m_timeout.start();`
- `onReplyFinished`: stop timeout; read `sender()` as `QNetworkReply*`; if `m_reply != reply` ignore; take ownership, `m_reply=0`; if `reply->error()!=QNetworkReply::NoError` fail with `reply->errorString()` (use `QNetworkReply::OperationCanceledError` -> "Request timed out" only when timeout caused abort; simplest: if timeout already failed, guard with `m_reply==0` done above, so only fail if not already failed - track `m_failed` or check reply error); parse body with `JsonDataAccess`:

```cpp
#include <bb/data/JsonDataAccess>
using bb::data::JsonDataAccess;
// ...
JsonDataAccess jda;
QVariant root = jda.loadFromBuffer(body);
if (jda.hasError()) { fail("Invalid response from Airlabs"); return; }
QVariantMap map = root.toMap();
if (map.contains("error")) {
    QVariantMap err = map.value("error").toMap();
    QString msg = err.value("message", "Airlabs returned an error").toString();
    fail(msg); return;
}
QVariantMap response = map.value("response").toMap();
if (response.isEmpty()) { fail("No flight found"); return; }
emit flightReady(QVariant(response));
```

- `fail`: emit `searchFailed(message)`; no throw.

- [ ] **Step 4: Run compile check to verify header/API compiles**

Run: `g++ -c -I/usr/include/qt4 -I/usr/include/qt4/QtCore -I/usr/include/qt4/QtNetwork -I. tests/check_flightservice_header.cpp -o /tmp/check.o`
Expected: PASS (object created) or only link/runtime Qt symbols unresolved — compile stage must succeed. If Qt4 headers missing, note in report and rely on Task 7 Docker compile check.

- [ ] **Step 5: Remove temp check and commit**

```bash
rm -f tests/check_flightservice_header.cpp
git add src/flightservice.h src/flightservice.cpp
git commit -m "feat: add FlightService for Airlabs and settings"
```

### Task 3: Cascades app bootstrap and build files

**Files:**
- Create: `src/main.cpp`
- Create: `CMakeLists.txt`
- Create: `bar-descriptor.xml`
- Create: `assets/main.qml`
- Create: `assets/icon.png`

**Interfaces:**
- Consumes: `FlightService` (Task 2); `assets/main.qml` loaded as `asset:///main.qml`.
- Produces: executable `flighttracker`, BAR `com.dracks.flighttracker.bb10.bar`; QML context property `flightService`.

- [ ] **Step 1: Write failing project check**

Run: `test -f CMakeLists.txt && test -f bar-descriptor.xml && test -f src/main.cpp`
Expected: FAIL (files absent).

- [ ] **Step 2: Create build/project files**

`CMakeLists.txt`:

```cmake
cmake_minimum_required(VERSION 3.20)
project(flighttracker LANGUAGES CXX)

set(CMAKE_RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/arm/o.le-v7-g")

include(BB10Qt4)
qt4_wrap_cpp(MOC_SOURCES src/flightservice.h)

add_executable(flighttracker
    src/main.cpp
    src/flightservice.cpp
    ${MOC_SOURCES}
)

target_include_directories(flighttracker PRIVATE src)

target_link_libraries(flighttracker PRIVATE
    bbcascades
    bbdata
    QtDeclarative
    QtScript
    QtSvg
    QtSql
    sqlite3
    z
    QtXmlPatterns
    QtGui
    QtNetwork
    socket
    QtCore
)
```

`bar-descriptor.xml`:

```xml
<?xml version="1.0" encoding="utf-8" standalone="no"?>
<qnx xmlns="http://www.qnx.com/schemas/application/1.0">
    <id>com.dracks.flighttracker.bb10</id>
    <name>Flight Tracker</name>
    <versionNumber>0.1.0</versionNumber>
    <buildId>1</buildId>
    <description>Flight tracker for BlackBerry 10.</description>
    <author>dracks</author>

    <icon>
        <image>assets/icon.png</image>
    </icon>

    <initialWindow>
        <autoOrients>true</autoOrients>
        <systemChrome>none</systemChrome>
    </initialWindow>

    <configuration name="Device-Debug">
        <platformArchitecture>armle-v7</platformArchitecture>
        <asset path="build/cmake/arm/o.le-v7-g/flighttracker" entry="true" type="Qnx/Elf">flighttracker</asset>
    </configuration>

    <asset path="assets">assets</asset>

    <permission system="true">run_native</permission>
    <permission>access_internet</permission>
    <env var="LD_LIBRARY_PATH" value="app/native/lib:/usr/lib/qt4/lib"/>
</qnx>
```

`src/main.cpp`:

```cpp
#include <bb/cascades/AbstractPane>
#include <bb/cascades/Application>
#include <bb/cascades/QmlDocument>
#include "flightservice.h"

using namespace bb::cascades;

Q_DECL_EXPORT int main(int argc, char **argv)
{
    Application app(argc, argv);
    FlightService flightService(&app);

    QmlDocument *document = QmlDocument::create("asset:///main.qml").parent(&app);
    if (document->hasErrors()) {
        return 1;
    }
    document->documentContext()->setContextProperty("flightService", &flightService);

    AbstractPane *root = document->createRootObject<AbstractPane>();
    if (!root) {
        return 1;
    }
    app.setScene(root);
    return Application::exec();
}
```

Copy icon: `cp /home/dracks/Documents/devel/SailfishOS/FlightTracker/icons/128x128/FlightTracker.png assets/icon.png` (fallback to `86x86` if missing; record which was used).

- [ ] **Step 3: Create minimal `assets/main.qml` placeholder**

```qml
import bb.cascades 1.3

NavigationPane {
    id: nav
    Page {
        titleBar: TitleBar { title: "Flight Tracker" }
        Container { Label { text: "Loading..." } }
    }
}
```

- [ ] **Step 4: Run local structural checks**

Run: `python3 -c "import xml.etree.ElementTree as ET; ET.parse('bar-descriptor.xml'); print('xml-ok')"` and `grep -q 'flighttracker' CMakeLists.txt && echo cmake-ok`
Expected: `xml-ok` and `cmake-ok`.

- [ ] **Step 5: Commit**

```bash
git add CMakeLists.txt bar-descriptor.xml src/main.cpp assets/main.qml assets/icon.png
git commit -m "feat: add BB10 build skeleton and app bootstrap"
```

### Task 4: Search page and navigation shell

**Files:**
- Modify: `assets/main.qml`
- Create: `assets/SearchPage.qml`

**Interfaces:**
- Consumes: `flightService.apiKey`, `flightService.searchFlight`, signals `searchStarted/flightReady/searchFailed`.
- Produces: root `NavigationPane` id `nav`; initial `SearchPage`; pushes `TutorialPage.qml` on first run when apiKey empty; pushes `FlightDetailPage.qml` with `flightInfo` property on success.

- [ ] **Step 1: Write the failing QML contract check**

Run: `grep -q 'flightService.searchFlight' assets/SearchPage.qml`
Expected: FAIL (file missing).

- [ ] **Step 2: Implement `assets/main.qml`**

```qml
import bb.cascades 1.3

NavigationPane {
    id: nav
    SearchPage { id: searchPage }

    onPopTransitionEnded: {
        page.destroy();
    }

    onCreationCompleted: {
        if (!flightService.apiKey) {
            var t = tutorialDef.createObject(nav);
            nav.push(t);
        }
    }

    attachedObjects: [
        ComponentDefinition { id: tutorialDef; source: "TutorialPage.qml" }
    ]
}
```

- [ ] **Step 3: Implement `assets/SearchPage.qml`**

Implement with:
- `Page` with `titleBar: TitleBar { title: "Search flight" }`.
- `ScrollView`/`Container` with `TextField` id `flightNr`, hint `Flight number`, `input.submitKey: SubmitKey.Search`, `onSubmitted: doSearch()`.
- `Button` "Search" disabled while `loading` property true; `ActivityIndicator` visible/running when loading.
- Inline `Label` id `errorLabel` visible only on error, `multiline: true`.
- `function doSearch() { errorLabel.visible = false; flightService.searchFlight(flightNr.text); }`
- `onCreationCompleted`: connect `flightService.searchStarted` -> loading true; `searchFailed` -> loading false, show message; `flightReady` -> loading false, push `FlightDetailPage.qml` created with `flightInfo: flight`.
- `actions: [ ActionItem { title: "Settings"; ActionBar.placement: ActionBarPlacement.OnBar; shortcuts: Shortcut { key: "s" } onTriggered: { var p = settingsDef.createObject(nav); p.openedFromTutorial = false; nav.push(p); } }, ActionItem { title: "Focus search"; shortcuts: Shortcut { key: "f" } onTriggered: flightNr.requestFocus(); } ]` and `attachedObjects` with `ComponentDefinition` ids for `FlightDetailPage.qml` and `SettingsPage.qml`.
- `onCreationCompleted` / `onAppeared` equivalent: `flightNr.requestFocus()` (use `NavigationPane` `pushTransitionEnded` or `onCreationCompleted` plus `requestFocus()`; BB10 page has no `onAppeared` like Sailfish, so request focus on creation and after pop via `nav.topChanged`/`onPagePushed` pattern only if needed—prefer simple `onCreationCompleted: flightNr.requestFocus()`).
- Guard against duplicate signal connections by connecting in `onCreationCompleted` once.

- [ ] **Step 4: Run static checks**

Run: `grep -q 'Shortcut { key: "s" }' assets/SearchPage.qml && grep -q 'Shortcut { key: "f" }' assets/SearchPage.qml && grep -q 'flightService.searchFlight' assets/SearchPage.qml && echo ok`
Expected: `ok`.

- [ ] **Step 5: Commit**

```bash
git add assets/main.qml assets/SearchPage.qml
git commit -m "feat: add search page and navigation shell"
```

### Task 5: Tutorial and Settings pages

**Files:**
- Create: `assets/TutorialPage.qml`
- Create: `assets/SettingsPage.qml`

**Interfaces:**
- Consumes: `flightService.apiKey`, `flightService.apiKeyChanged`.
- Produces: Tutorial pushes Settings; Settings saves key; Save from Tutorial-originated flow returns to Search (removes Tutorial+Settings). Tutorial auto-pops when key becomes present.

- [ ] **Step 1: Write failing contract checks**

Run: `grep -q 'apiKey' assets/SettingsPage.qml`
Expected: FAIL.

- [ ] **Step 2: Implement `TutorialPage.qml`**

- Title "Need api-keys to work" (match Sailfish wording intent; plain text).
- Labels explaining Airlabs key and that Settings is in action menu, mirroring Sailfish `Tutorial.qml`.
- Button "Settings" pushes `SettingsPage.qml` with `openedFromTutorial: true`.
- Action item "Settings" with `Shortcut { key: "s" }`.
- On `onCreationCompleted` and on `flightService.apiKeyChanged`: if `flightService.apiKey` not empty, `nav.pop()`.

- [ ] **Step 3: Implement `SettingsPage.qml`**

- Property `bool openedFromTutorial: false`.
- `TextField` id `apiKeyField`, text bound/initialized from `flightService.apiKey`.
- Save action/button: `flightService.apiKey = apiKeyField.text;` then if `openedFromTutorial` navigate to Search cleanly (`nav.navigateTo(searchPage)` after popping/pushing appropriately; simplest: `nav.pop(nav.top);` not available — use `nav.navigateTo(searchPage)` which pops to existing page in NavigationPane) else `nav.pop()`.
- Back/default pop behaviour keeps explicit save semantics (do not silently save on back unless builder documents; prefer explicit Save only).
- Title "Settings", label "Airlabs api-key".

- [ ] **Step 4: Run static checks**

Run: `grep -q 'openedFromTutorial' assets/SettingsPage.qml && grep -q 'flightService.apiKey' assets/TutorialPage.qml && echo ok`
Expected: `ok`.

- [ ] **Step 5: Commit**

```bash
git add assets/TutorialPage.qml assets/SettingsPage.qml
git commit -m "feat: add tutorial and settings pages"
```

### Task 6: Flight detail pages

**Files:**
- Create: `assets/components/FlightTime.qml`
- Create: `assets/components/AircraftInfo.qml`
- Create: `assets/FlightDetailPage.qml`

**Interfaces:**
- Consumes: `flightInfo` variant (raw Airlabs response map) from SearchPage; `FlightLogic` from `flightlogic.js`; `flightService.searchFlight` for Repeat.
- Produces: detail screen with Sailfish-equivalent fields; action items Repeat `R`, Search again/Back `B`, Settings `S`.

- [ ] **Step 1: Write failing contract checks**

Run: `grep -q 'FlightLogic' assets/FlightDetailPage.qml`
Expected: FAIL.

- [ ] **Step 2: Implement `FlightTime.qml`**

Property `variant flightInfo`; `string prefix`; `string sectionTitle`. Use `import "flightlogic.js" as FlightLogic`. Display city (`dep_city`/`arr_city`), `FlightLogic.timeText`, `FlightLogic.timeKind`, `FlightLogic.delayText`, `FlightLogic.gateText`. Hide gate label when empty.

- [ ] **Step 3: Implement `AircraftInfo.qml`**

Property `variant flightInfo`. Visible only when `flightInfo.aircraft_icao` present. Show Code, Model, Type, Engine (count), Aircraft age, mirroring Sailfish `AircraftInfo.qml`.

- [ ] **Step 4: Implement `FlightDetailPage.qml`**

- Property `variant flightInfo: ({})`.
- Header: "Flight " + flight_iata; status indicator `Container` with background/color mapped via `FlightLogic.statusColor(flightInfo.status)`.
- Two `FlightTime` blocks for dep/arr.
- `AircraftInfo` block.
- Footer "Updated on: " + `FlightLogic.updatedText(flightInfo)`.
- Actions: Repeat search (`r`) calls `flightService.searchFlight(flightInfo.flight_iata)`, shows loading indicator; Back (`b`) `nav.pop()`; Settings (`s`) push Settings.
- Listen for `flightReady` to update `flightInfo` when repeating; `searchFailed` shows inline error.

- [ ] **Step 5: Run static checks**

Run: `node tests/flightlogic.test.js && grep -q 'Shortcut { key: "r" }' assets/FlightDetailPage.qml && grep -q 'Shortcut { key: "b" }' assets/FlightDetailPage.qml && echo ok`
Expected: tests pass and `ok`.

- [ ] **Step 6: Commit**

```bash
git add assets/FlightDetailPage.qml assets/components/FlightTime.qml assets/components/AircraftInfo.qml
git commit -m "feat: add flight detail screen"
```

### Task 7: Verification and handoff

**Files:**
- Modify: `docs/superpowers/plans/2026-12-04-flight-tracker-bb10.md` (checklist only if needed) — no code changes expected.

**Interfaces:**
- Consumes: complete project tree.
- Produces: verification report with exact command output/status; packaged BAR if Docker/Podman+image available.

- [ ] **Step 1: Run host unit tests**

Run: `node tests/flightlogic.test.js`
Expected: all pass.

- [ ] **Step 2: Run structural/project checks**

Run: `python3 - <<'PY'
import xml.etree.ElementTree as ET, os
ET.parse('bar-descriptor.xml')
for p in ['CMakeLists.txt','src/main.cpp','src/flightservice.h','src/flightservice.cpp','assets/main.qml','assets/SearchPage.qml','assets/TutorialPage.qml','assets/SettingsPage.qml','assets/FlightDetailPage.qml','assets/components/FlightTime.qml','assets/components/AircraftInfo.qml','assets/components/flightlogic.js','assets/icon.png']:
    assert os.path.exists(p), p
print('ok')
PY`
Expected: `ok`.

- [ ] **Step 3: Run toolchain checks if Docker daemon is available**

Run: `docker info >/dev/null 2>&1 && echo docker-ok || echo docker-unavailable`
If docker unavailable, try: `podman info >/dev/null 2>&1 && echo podman-ok || echo container-unavailable`.

If available, run the XIAZY wrapper from a checkout of the toolchain (clone to `/tmp/opencode/blackberry10-toolchain` if missing), using the prebuilt image:

```bash
git clone --depth 1 https://github.com/XIAZY/blackberry10-toolchain /tmp/opencode/blackberry10-toolchain || true
BB10_BUILDER_IMAGE=ghcr.io/xiazy/blackberry10-toolchain:latest /tmp/opencode/blackberry10-toolchain/tools/docker-builder.sh check /home/dracks/Documents/devel/tools/flight-tracker-bb10
BB10_BUILDER_IMAGE=ghcr.io/xiazy/blackberry10-toolchain:latest /tmp/opencode/blackberry10-toolchain/tools/docker-builder.sh build /home/dracks/Documents/devel/tools/flight-tracker-bb10
```

Expected: check passes; build produces `build/com.dracks.flighttracker.bb10.bar`. If daemon/image unavailable, report exactly what could not run; do **not** claim build passes.

- [ ] **Step 4: Code-review acceptance checklist**

Verify by reading files:
- First run no key -> Tutorial pushed (`main.qml`).
- Tutorial has Settings action + `S`, auto-pops on key present.
- Settings Save from Tutorial returns to Search; otherwise pops.
- Search has Settings `S`, Focus `F`, Enter submit, inline error, loading state.
- Detail shows flight number/status, dep/arr city+time+kind+delay+gate/terminal, aircraft when present, updated.
- Detail actions Repeat `R`, Back `B`, Settings `S`.
- No `QJsonDocument`, no `WorkerScript`, no Silica imports.

- [ ] **Step 5: Commit verification notes / final state**

```bash
git add -A
git status
git commit -m "chore: verify BB10 flight tracker port" --allow-empty
```

Record in the final handoff: commands run, pass/fail, BAR path if built, and explicit note about Docker daemon unavailability if applicable.