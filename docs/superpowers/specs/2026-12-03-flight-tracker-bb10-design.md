# FlightTracker for BlackBerry 10 — first port design

Date: 2026-12-03

## Intent and why

The Sailfish OS FlightTracker (`~/Documents/devel/SailfishOS/FlightTracker`, currently on branch
`feature/about-page`) is a Qt 5 / QML app built with Sailfish Silica. This project is the first step
toward running it on BlackBerry 10 using the Dockerized toolchain at
`https://github.com/XIAZY/blackberry10-toolchain`. The goal of this pass is to prove the port on a
real BB10 build with the smallest useful feature set, while keeping the Sailfish flow, screen
content, and feel as close as Cascades allows. It is not a rewrite of the data layer or a chance to
add the features listed as TODO in the Sailfish readme.

## Goals

- A CMake project in this directory that compiles for `bb10-arm` and packages into an unsigned
  development `.bar` with the XIAZY toolchain.
- Four screens with the same flow as the Sailfish app:
  - **Search**: enter a flight number (e.g. `VY1812`) and submit by button or Enter key.
  - **Tutorial**: shown on first launch when no API key is set; explains the Airlabs key and links
    to Settings, as Sailfish's `Tutorial.qml` does.
  - **Settings**: enter and persist the Airlabs API key.
  - **Flight detail**: for a successful search, show the same data as Sailfish's detail screen —
    flight number and status, departure and arrival city, chosen time and its kind
    (actual/estimated/scheduled/unknown), delay, gate/terminal, aircraft info when present, and the
    "updated on" timestamp.
- The Airlabs call keeps the existing endpoint and query shape:
  `https://airlabs.co/api/v9/flight?api_key=<key>&flight_iata=<flightNr>` (the `flight` endpoint
  used by `http-requests/airlabs.http`). Success and error responses are handled distinctly.
- Native BB10 look and navigation via Cascades; no attempt to mimic Sailfish's Silica visuals
  pixel-for-pixel.
- Keyboard navigation for devices with a physical keyboard (Q10/Q5/Classic/Passport and Bluetooth
  keyboards): single-key shortcuts on the action items, plus focus handling on the search field.

## Non-goals

- Recent searches, About page, Mockup page, lock-screen covers / Active Frame.
- The split-flap animated clock (`qml/external/FlapQML/Flap.qml` is QtQuick 2.0 and is replaced by
  a plain styled time label in this pass).
- Translations, favorites, airport search, map/position, and any new API provider.
- Installing on a physical device; build and package verification only.

## Anti-goals

- Duplicating the API key or request logic in two places (QML and C++) so the two drift apart.
- Storing settings in a bare file that breaks on app upgrade — use `QSettings`.
- Producing QML that only builds with Sailfish's Qt 5; everything targets Qt 4.8 / `bb.cascades 1.3`.

## Constraints and environment facts

- Target: BlackBerry 10 10.3.x, ARMv7, Qt 4.8.6, Cascades (`import bb.cascades 1.3`, as used by the
  toolchain's `examples/calculator/assets/main.qml`). BB10 has no `WorkerScript`; QML is QtQuick 1.
- The toolchain wrapper expects a project root with `CMakeLists.txt` and, for packaging,
  `bar-descriptor.xml`. It configures with `-DCMAKE_TOOLCHAIN_FILE=/opt/bb10-toolchain.cmake` into
  `build/cmake`, so the executable lands at
  `build/cmake/arm/o.le-v7-g/<target>` when `CMAKE_RUNTIME_OUTPUT_DIRECTORY` is set as in the
  calculator example.
- QML is shipped as plain assets under `assets/` and loaded from `asset:///main.qml`, not via `qrc`.
- `include(BB10Qt4)` + `qt4_wrap_cpp(...)` runs the image's Qt 4 `moc` over headers declaring
  `Q_OBJECT`.
- Docker 29.10.1 is installed on this machine, but the daemon was not reachable at design time;
  build verification may need the daemon started, or the published image
  `ghcr.io/xiazy/blackberry10-toolchain:latest` via the wrapper.

## Approaches considered

1. **Cascades UI + small C++ service layer (chosen).** Screens are Cascades QML with a
   `NavigationPane`. A `FlightService` QObject owns `QSettings` and `QNetworkAccessManager`, is
   exposed as a QML context property, and emits results as `QVariant`. This matches the toolchain's
   calculator example, gives reliable HTTPS/error handling, and extends cleanly when recents or an
   Active Frame are added. Cost: a handful of C++ files and native BB10 styling instead of a
   literal Silica copy.
2. **Same screens, network call kept in QML (`XMLHttpRequest`).** Fewer C++ files and closer to the
   current `airlabs.js`, but QML-side HTTP on BB10 offers less control over timeouts and error
   detail, and `QSettings` still needs a C++ shim. Likely to be undone later.
3. **Reuse Sailfish QML almost verbatim with plain QtQuick 1 components.** Maximum visual fidelity
   but bypasses Cascades navigation and native styling, producing a foreign-looking app. Rejected.

The user chose approach 1.

## Design decisions

### C++ layer

- `src/flightservice.h` / `.cpp`, class `FlightService : QObject`:
  - `Q_PROPERTY(QString apiKey READ apiKey WRITE setApiKey NOTIFY apiKeyChanged)`; `setApiKey`
    trims the string, writes to `QSettings("org.dracks", "FlightTracker")` under
    `airlabs/apiKey`, and emits `apiKeyChanged` only on a real change.
  - `Q_INVOKABLE void searchFlight(QString flightNr)`: trims input, ignores empty input,
    emits `searchStarted()`, and issues a GET via `QNetworkAccessManager` with a timeout
    handled by `QTimer` (approximately 15 s). The URL is
    `https://airlabs.co/api/v9/flight?api_key=<url-encoded key>&flight_iata=<url-encoded nr>`.
  - Signals used by QML: `searchStarted()`, `flightReady(QVariant flight)`,
    `searchFailed(QString message)`. `flight` is a `QVariantMap` containing the raw Airlabs
    `response` fields; QML has no JSON parsing to do and derives display fields with the helper
    below.
  - Parsing uses BB10's `bb::data::JsonDataAccess` (`#include <bb/data/JsonDataAccess>`, `bbdata`
    library); Qt 4.8 has no `QJsonDocument`. `loadFromBuffer()` returns a `QVariant` that is
    converted to `QVariantMap`, and `hasError()` covers malformed JSON. A JSON `error` object
    yields `searchFailed(error.message)`; non-200 HTTP, malformed JSON, absent `response`, and
    network errors yield short readable messages. The original `airlabs.js` is the reference for
    field names and response shape. This matches BlackBerry's own `jsonreadwrite` sample.
  - Derived display fields are computed in QML by `assets/components/flightlogic.js`, a
    `.pragma library` JS helper, from the raw map, mirroring Sailfish's `FlightDetailPage.qml`
    and `FlightTime.qml`:
    - `timeKind(flight, prefix)`: `actual`, `estimated`, `scheduled`, or `unknown`, picking the
      first non-null of `<prefix>_actual_ts`, `<prefix>_estimated_ts`, `<prefix>_time_ts`.
    - `timeText(flight, prefix)`: zero-padded `HH:mm` in the **device's local timezone** from the
      selected epoch seconds, matching Sailfish's `new Date(ts * 1000)`; empty when unknown.
      Do not use Airlabs' airport-local `dep_time` / `arr_time` strings — that would differ from
      Sailfish.
    - `updatedText(flight)`, `delayText(flight, prefix)`, `gateText(flight, prefix)`,
      `statusColor(status)`: the remaining detail-screen derivations.
    The helper uses only plain JavaScript (manual zero-padded formatting, no Qt 4 date APIs) so
    the exact same file can be unit-tested on the host with Node. All raw fields stay in the map.
- `src/main.cpp` follows the calculator example: create `bb::cascades::Application`, construct
  `FlightService`, create `QmlDocument::create("asset:///main.qml")`, set the context property
  `flightService`, create the root `AbstractPane`, `app.setScene(root)`, and run
  `Application::exec()`. Bail with exit code 1 on QML errors or a null root.

### QML screens (all in `assets/`)

- `main.qml`: root `NavigationPane` containing `SearchPage` as its initial page. `Component.onCompleted`:
  if `flightService.apiKey` is empty, push `TutorialPage.qml`. `TutorialPage` also checks for a key
  when it becomes active and pops itself if one has been set, as Sailfish's `Tutorial.qml` does.
  A `Page` pushed from a `NavigationPane` is destroyed on pop; no manual page stack bookkeeping
  is needed.
- `SearchPage.qml`: title bar "Search flight"; `TextField` with hint "Flight number", `Button`
  "Search"; Enter key on the field submits too. Calls `flightService.searchFlight(text)`. While a
  search is running, show a Cascades `ActivityIndicator` and disable the button. On
  `flightReady`, push `FlightDetailPage.qml` with the received map; on `searchFailed`, show the
  message in an inline `Label` (not a blocking dialog). An action-menu entry for "Settings" is
  always available, replacing Sailfish's pull-down menu so the Tutorial's "find Settings later"
  instruction stays true even before a successful search. The flight-number field requests focus
  when the page becomes active, and the `F` shortcut re-focuses it after focus moves elsewhere.
- `TutorialPage.qml`: same wording as Sailfish `Tutorial.qml` (Airlabs sign-up, key creation,
  "Settings" button, where to find Settings later); button pushes `SettingsPage.qml`.
- `SettingsPage.qml`: title bar "Settings", `Label` "Airlabs api-key", `TextField` bound to
  `flightService.apiKey`. A Save button commits the key. If Settings was opened from Tutorial,
  Save removes both Settings and Tutorial from the navigation stack and returns to Search;
  otherwise it pops back one page. This prevents the user from landing back on Tutorial right
  after completing it.
- `FlightDetailPage.qml`: takes a `variant flightInfo` property and renders, in order:
  header "Flight <flight_iata>" with a status dot (scheduled=blue, en-route=yellow, landed=green,
  other=grey), a departure section and an arrival section (city, large time label, "actual /
  estimated / scheduled / unknown", "Delayed N'" when delay is non-zero, gate and terminal line),
  an aircraft section when `aircraft_icao` is present (code, model, type, engine + count, age),
  and a footer "Updated on: <updatedText>". Layout uses Cascades `Container`, `StackLayout`,
  `Label`, small section headers via `Label` with `SystemDefaults.TextStyles`, and a `ScrollView`
  so long content scrolls. The action menu offers "Repeat search" (`R`), "Search again" / back to
  Search (`B`), and "Settings" (`S`).
- `components/FlightTime.qml`: reusable departure/arrival block used twice by the detail page;
  `components/AircraftInfo.qml`: reusable aircraft block. Both take `variant` properties, keeping
  the Sailfish component split without importing Silica.

### Keyboard navigation and shortcuts

Shortcuts are Cascades `Shortcut` objects on the action items, so the keys are shown in the menus
and follow BB10's native single-key accelerator style (no modifier). They fire only when a text
field is not consuming the keystroke; this is the native behaviour and is why the Search page
explicitly focuses its field on entry and offers `F` to return to it.

| Screen | Key | Action |
|--------|-----|--------|
| Search | `S` | Open Settings |
| Search | `F` | Focus the flight-number field |
| Search | Enter | Submit the search |
| Flight detail | `R` | Repeat the same search |
| Flight detail | `S` | Open Settings |
| Flight detail | `B` | Back to Search |
| Tutorial | `S` | Open Settings |

Focus traversal between controls stays with Cascades' built-in keyboard focus handling; no custom
`KeyListener` or tab-order code is needed. Settings uses normal focus traversal and a Save button
(its API-key field owns the keyboard, so no single-key accelerator is assigned there).

### Project files

```
CMakeLists.txt
bar-descriptor.xml
assets/main.qml
assets/SearchPage.qml
assets/TutorialPage.qml
assets/SettingsPage.qml
assets/FlightDetailPage.qml
assets/components/FlightTime.qml
assets/components/AircraftInfo.qml
assets/components/flightlogic.js
assets/icon.png
src/main.cpp
src/flightservice.h
src/flightservice.cpp
docs/superpowers/specs/2026-12-03-flight-tracker-bb10-design.md
```

- `CMakeLists.txt`: minimum 3.20, project `flighttracker`, `CMAKE_RUNTIME_OUTPUT_DIRECTORY`
  `"${CMAKE_BINARY_DIR}/arm/o.le-v7-g"`, `include(BB10Qt4)`, `qt4_wrap_cpp(MOC_SOURCES
  src/flightservice.h)`, `add_executable(flighttracker src/main.cpp src/flightservice.cpp
  ${MOC_SOURCES})`. Link the same library set the toolchain's known-good calculator example uses
  (`bbcascades`, `bbdata`, `QtDeclarative`, `QtScript`, `QtSvg`, `QtSql`, `sqlite3`, `z`,
  `QtXmlPatterns`, `QtGui`, `QtNetwork`, `socket`, `QtCore`) rather than guessing a minimal subset.
- `bar-descriptor.xml`: id `com.dracks.flighttracker.bb10`, name Flight Tracker, version `0.1.0`,
  entry asset `build/cmake/arm/o.le-v7-g/flighttracker`, `<asset path="assets">assets</asset>`,
  `<permission system="true">run_native</permission>`, `access_internet`, and the example's
  `LD_LIBRARY_PATH`. Icon is `assets/icon.png`, copied from the Sailfish app's existing
  `icons/128x128/FlightTracker.png` (resizing only if the packager rejects it).
- No new submodule or vendor copy of the toolchain: build via the toolchain's own wrapper.

### Calls made here (no user decision needed)

- Plain time label instead of the animated split-flap clock; same time data and fallback rules.
- Derived display strings computed in `assets/components/flightlogic.js`, a `.pragma library` plain-JS
  helper, so the same logic is unit-tested on the host with Node without Qt 4 date-formatting
  differences.
- Device-local time (as Sailfish shows), not airport-local time from the API's date strings.
- Settings reachable from Search's action menu; saving the key from Tutorial returns to Search.
- Inline error label instead of a modal dialog.
- Native single-key shortcuts on the action items, active only when a text field is not capturing
  the key; Search focuses its field on entry and `F` returns focus to it.
- Reuse the calculator example's full link list and the existing 128x128 launcher PNG.
- Native Cascades styling with the Sailfish content and ordering, not Silica lookalike widgets.

### Left to the builder

- Exact Cascades property values, padding, and text styles needed to make the screens readable on
  both 720x720 and 720x1280 devices.
- Native action-bar placement of the "Settings" and "Save" actions; explicit-save semantics and
  the post-save navigation are fixed above.
- Icon resizing if packaging requires a specific dimension.
- Any small QML helper needed for repeated styling; keep it local to `assets/components/`.

## Verification

1. `bb10-check-project` / `docker-builder.sh check`: XML valid, id valid, entry asset present.
2. `docker-builder.sh compile`: configure and compile/link the ARM executable.
3. `docker-builder.sh build`: package `build/com.dracks.flighttracker.bb10.bar`.
4. Report whether Docker was available; if not, state exactly which checks could not run rather
   than claiming the build passes.
5. Build-time acceptance checks: all four screens are reachable (first run → Tutorial → Settings →
   Search → flight detail), Settings is reachable from Search without a prior search, the flight
   detail fields/fallbacks match the Sailfish source, and every shortcut in the table is attached
   to the action item that performs the same action as the menu entry. These are code-review checks
   here; runtime smoke testing needs a device.
6. No device install or runtime smoke test in this pass; the user can install the BAR later with
   the toolchain's `install-rooted.sh` or `blackberry-deploy`.
