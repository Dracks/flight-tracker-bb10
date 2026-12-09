# Flight Details Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Regroup the BlackBerry 10 flight-details page into centred Departure and Arrival sections plus key/value aircraft rows, closely following the original Sailfish screen.

**Architecture:** Static Node tests pin the QML structure, then three small UI changes follow: rewrite `FlightTime.qml` around a section `Header`, add a reusable `InfoRow.qml` and rebuild `AircraftInfo.qml` with it, and regroup `FlightDetailPage.qml` with a content header, dividers, and a centred footer. Data flow, JavaScript, and page lifecycle stay untouched.

**Tech Stack:** BlackBerry 10 Cascades QML (`bb.cascades 1.3`), Qt 4.8 QtScript, Node `assert` tests, containerised `./build.sh`.

**Spec:** `docs/superpowers/specs/2026-12-09-flight-details-layout-design.md`

## Global Constraints

- Target BlackBerry 10.3.x; `HeaderMode.Plain` exists since 10.3.0.
- Do not change `flightInfo`, `prefix`, `sectionTitle`, `field()`, `statusColor()`, repeat, cleanup, loading, or error handling.
- Use `ui.du(...)` for every spacing value; no hard-coded pixel spacing.
- No JavaScript changes; any added script must remain ECMAScript-3 safe.
- Footer copy is exactly `"Updated on: " + detailPage.updatedLabel`, and its `visible` expression must start with `detailPage.updatedLabel !== ""` and also include `detailPage.hasUpdatedTimestamp`.
- Node tests are static: run one final build and one manual device check; do not claim visual correctness from the tests alone.

## Review Focus

- Long aircraft `model` or `engine` values must wrap right-aligned, not overlap the left label.
- A flight with no `aircraft_icao` must hide the aircraft block **and** the divider immediately before it, leaving Arrival followed cleanly by the footer.
- A missing `status` must still render `"unknown"` in grey, never a blank header.
- Empty delay or gate text must collapse vertically, not leave a blank gap.
- A missing time must keep the section header and city visible, with an empty time and `"unknown"` kind, as today.

---

### Task 1: Centred FlightTime sections

**Files:**
- Create: `tests/detail_layout.test.js`
- Modify: `assets/components/FlightTime.qml`

**Interfaces:**
- Consumes: `FlightLogic.timeText(flight, prefix)`, `FlightLogic.timeKind(flight, prefix)`, `FlightLogic.delayText(flight, prefix)`, `FlightLogic.gateText(flight, prefix)`.
- Produces: `FlightTime` with the existing properties `flightInfo`, `prefix`, and `sectionTitle`, unchanged.

- [ ] **Step 1: Write the failing test**

Create `tests/detail_layout.test.js` with this content:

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/detail_layout.test.js`
Expected: FAIL; at least `FlightTime must use a Header` and `found 0`.

- [ ] **Step 3: Rewrite `assets/components/FlightTime.qml`**

```qml
import bb.cascades 1.3
import "flightlogic.js" as FlightLogic

Container {
    id: flightTime

    property variant flightInfo: ({})
    property string prefix: "dep"
    property string sectionTitle: "Departure"

    horizontalAlignment: HorizontalAlignment.Fill

    function cityText() {
        var city = flightInfo ? flightInfo[prefix + "_city"] : "";
        return city ? city : "unknown";
    }

    Header {
        title: flightTime.sectionTitle
        mode: HeaderMode.Plain
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        textStyle.fontSize: FontSize.Large
        topMargin: ui.du(1)
        text: flightTime.cityText()
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        textStyle.fontSize: FontSize.XXLarge
        text: FlightLogic.timeText(flightTime.flightInfo, flightTime.prefix)
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        textStyle.fontSize: FontSize.Small
        textStyle.color: Color.create("#7f8c8d")
        text: FlightLogic.timeKind(flightTime.flightInfo, flightTime.prefix)
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        textStyle.color: Color.create("#c0392b")
        topMargin: ui.du(1)
        visible: text !== ""
        text: FlightLogic.delayText(flightTime.flightInfo, flightTime.prefix)
    }
    Label {
        horizontalAlignment: HorizontalAlignment.Fill
        textStyle.textAlign: TextAlign.Center
        topMargin: ui.du(1)
        visible: text !== ""
        text: FlightLogic.gateText(flightTime.flightInfo, flightTime.prefix)
    }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node tests/detail_layout.test.js`
Expected: PASS for the three FlightTime tests.

- [ ] **Step 5: Commit**

```bash
git add tests/detail_layout.test.js assets/components/FlightTime.qml
git commit -m "feat: centre the flight time sections under headers"
```

---

### Task 2: Key/value aircraft rows

**Files:**
- Create: `assets/components/InfoRow.qml`
- Modify: `assets/components/AircraftInfo.qml`
- Test: `tests/detail_layout.test.js`

**Interfaces:**
- Produces: `InfoRow` with `property string label` and `property string value`; both are required by every instance.
- Keeps `AircraftInfo` property `flightInfo` and `field(name)` unchanged.

- [ ] **Step 1: Add the failing tests**

Append to `tests/detail_layout.test.js`:

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/detail_layout.test.js`
Expected: FAIL; `AircraftInfo must use a Header` and `ENOENT` for `assets/components/InfoRow.qml`.

- [ ] **Step 3: Create `assets/components/InfoRow.qml`**

```qml
import bb.cascades 1.3

Container {
    id: infoRow

    property string label: ""
    property string value: ""

    horizontalAlignment: HorizontalAlignment.Fill
    layout: StackLayout {
        orientation: LayoutOrientation.LeftToRight
    }

    Label {
        text: infoRow.label
        textStyle.color: Color.create("#7f8c8d")
        verticalAlignment: VerticalAlignment.Top
    }
    Label {
        text: infoRow.value
        horizontalAlignment: HorizontalAlignment.Fill
        verticalAlignment: VerticalAlignment.Top
        leftMargin: ui.du(1)
        multiline: true
        textStyle.textAlign: TextAlign.Right
    }
}
```

- [ ] **Step 4: Rewrite `assets/components/AircraftInfo.qml`**

```qml
import bb.cascades 1.3

Container {
    id: aircraftInfo

    property variant flightInfo: ({})

    visible: !!(flightInfo && flightInfo.aircraft_icao)
    horizontalAlignment: HorizontalAlignment.Fill

    function field(name) {
        var value = flightInfo ? flightInfo[name] : undefined;
        if (value === undefined || value === null || value === "") {
            return "unknown";
        }
        return value;
    }

    Header {
        title: "Airplane info"
        mode: HeaderMode.Plain
    }
    InfoRow {
        label: "Code"
        value: aircraftInfo.field("aircraft_icao")
        topMargin: ui.du(1)
    }
    InfoRow {
        label: "Model"
        value: aircraftInfo.field("model")
        topMargin: ui.du(1)
    }
    InfoRow {
        label: "Type"
        value: aircraftInfo.field("type")
        topMargin: ui.du(1)
    }
    InfoRow {
        label: "Engine"
        value: aircraftInfo.field("engine") + " (" + aircraftInfo.field("engine_count") + ")"
        topMargin: ui.du(1)
    }
    InfoRow {
        label: "Aircraft age"
        value: aircraftInfo.field("age")
        topMargin: ui.du(1)
    }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `node tests/detail_layout.test.js`
Expected: PASS for all six tests.

- [ ] **Step 6: Commit**

```bash
git add tests/detail_layout.test.js assets/components/InfoRow.qml assets/components/AircraftInfo.qml
git commit -m "feat: show aircraft data as key-value rows"
```

---

### Task 3: Grouped flight details page

**Files:**
- Modify: `assets/FlightDetailPage.qml` (title bar and `content` block only; leave `field`, `statusColor`, repeat, cleanup, and actions untouched)
- Test: `tests/detail_layout.test.js`

**Interfaces:**
- Consumes: `FlightTime { flightInfo, prefix, sectionTitle }`, `AircraftInfo { flightInfo }`, `detailPage.field(name)`, `detailPage.statusColor()`.
- Produces: no new script interface; keeps `updatedLabel`, `hasUpdatedTimestamp`, `errorLabel`, and every existing function.

- [ ] **Step 1: Add the failing tests**

Append to `tests/detail_layout.test.js`:

```js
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
  const dividers = src.match(/\bDivider\s*\{/g) || [];
  assert.strictEqual(dividers.length, 2,
    'expected departure/arrival and arrival/aircraft dividers, found ' + dividers.length);
});

test('the updated footer is centred, muted, and hidden without a timestamp', () => {
  const src = qml('FlightDetailPage.qml');
  const labels = src.match(/\bLabel\s*\{[^}]*\}/g) || [];
  const footers = labels.filter((block) => block.indexOf('Updated on:') !== -1);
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node tests/detail_layout.test.js`
Expected: FAIL; `the title bar must not repeat the flight number`, `the duplicate "Status:" line must be removed`, and `found 0` dividers.

- [ ] **Step 3: Replace the title bar**

In `assets/FlightDetailPage.qml`, change only:

```qml
    titleBar: TitleBar {
        title: "Flight " + detailPage.field("flight_iata")
    }
```

to:

```qml
    titleBar: TitleBar {
        title: "Flight details"
    }
```

- [ ] **Step 4: Replace the `content` block**

Replace the existing `content: ScrollView { ... }` block (everything from `content:` through the matching closing brace before `function field`) with:

```qml
    content: ScrollView {
        Container {
            leftPadding: ui.du(4)
            rightPadding: ui.du(4)
            topPadding: ui.du(3)
            bottomPadding: ui.du(4)

            Container {
                horizontalAlignment: HorizontalAlignment.Fill
                bottomMargin: ui.du(2)
                layout: DockLayout {}

                Label {
                    text: "Flight " + detailPage.field("flight_iata")
                    textStyle.fontSize: FontSize.XLarge
                    horizontalAlignment: HorizontalAlignment.Left
                    verticalAlignment: VerticalAlignment.Center
                }
                Label {
                    text: detailPage.field("status")
                    textStyle.fontSize: FontSize.Large
                    textStyle.color: detailPage.statusColor()
                    horizontalAlignment: HorizontalAlignment.Right
                    verticalAlignment: VerticalAlignment.Center
                }
            }

            Label {
                id: errorLabel
                visible: false
                multiline: true
                textStyle.color: Color.create("#c0392b")
            }

            ActivityIndicator {
                horizontalAlignment: HorizontalAlignment.Center
                visible: detailPage.loading
                running: detailPage.loading
            }

            FlightTime {
                flightInfo: detailPage.flightInfo
                prefix: "dep"
                sectionTitle: "Departure"
            }
            Divider {
                topMargin: ui.du(2)
                bottomMargin: ui.du(2)
            }
            FlightTime {
                flightInfo: detailPage.flightInfo
                prefix: "arr"
                sectionTitle: "Arrival"
            }
            Divider {
                visible: !!(detailPage.flightInfo && detailPage.flightInfo.aircraft_icao)
                topMargin: ui.du(2)
                bottomMargin: ui.du(2)
            }
            AircraftInfo {
                flightInfo: detailPage.flightInfo
            }
            Label {
                horizontalAlignment: HorizontalAlignment.Fill
                textStyle.textAlign: TextAlign.Center
                textStyle.fontSize: FontSize.Small
                textStyle.color: Color.create("#7f8c8d")
                topMargin: ui.du(3)
                visible: detailPage.updatedLabel !== "" && detailPage.hasUpdatedTimestamp
                text: "Updated on: " + detailPage.updatedLabel
            }
        }
    }
```

- [ ] **Step 5: Run all tests to verify they pass**

Run: `node tests/detail_layout.test.js`
Expected: PASS for all nine layout tests.

Run: `for test in tests/*.test.js; do node "$test"; done`
Expected: every test prints `ok - ...`; exit status 0.

- [ ] **Step 6: Build the package**

Run: `./build.sh`
Expected: exits 0 and prints `SUCCESS: .../build/es.jaumesingla.flighttracker.bar`.

- [ ] **Step 7: Commit**

```bash
git add tests/detail_layout.test.js assets/FlightDetailPage.qml
git commit -m "feat: group flight details into headed sections"
```

- [ ] **Step 8: Manual device check**

Install the BAR, then check these five cases:

1. A normal flight: Departure and Arrival are centred under their headers, with one divider between them and one before Airplane info.
2. A very long aircraft model: the value wraps on the right and does not overlap the label.
3. A flight with no aircraft data: no Airplane info block and no trailing divider; the footer follows Arrival.
4. A flight with no gate or terminal: the gate line collapses.
5. A flight with a missing time: the section header and city remain; the time is blank.

Record the device screenshots manually; do not automate them.
