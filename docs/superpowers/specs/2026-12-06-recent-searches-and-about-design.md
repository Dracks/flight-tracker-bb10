# Recent searches and About pages — design

Date: 2026-12-06

## Intent and why

This is the second phase of the BlackBerry 10 port. The first phase deliberately left
"Recent searches" and "About" out (see the 2026-12-03 design's non-goals and the Sailfish
`feature/about-page` / `feat/improve-recents` branches). Recents mainly speeds up testing
and debugging — re-running a flight without retyping it — while also giving the app a
natural home for more history later. About identifies the app and points at its source,
as the Sailfish app does.

## Goals

- A **Recent searches** page listing the last 10 distinct flight numbers, newest first.
  Tap one to run that search again; a Clear action empties the list.
- Persist the list across restarts with SQLite, shaped so future columns (route
  description, favorite flag, last-result status) can be added without redesigning the
  storage layer. Only 10 rows are kept.
- An **About** page with the app name, version, source URL, and data/credits.
- Reach both pages from the Search page actions, keeping the existing Settings/Focus
  shortcuts.
- A C++ storage object exposed to QML. No new third-party dependencies.

## Non-goals

- Favorites/pinning, free-text filtering, per-airport history, sync, Active Frame/cover.
- Editing individual entries beyond Clear (a future `remove()` is a trivial add).
- A clickable source link that opens the browser; the URL is shown as text this pass.
- Porting the Sailfish recents UI or its `LocalStorage`/Promise code.

## Constraints

- Target is Qt 4.8 / Cascades 1.3 (QtQuick 1): no `WorkerScript`, no `QtQuick.LocalStorage`.
- `QtSql` is linked, but the **QSQLITE driver plugin is absent** from both the toolchain
  and the device (verified: no `libqsqlite.so`). `QSqlDatabase::addDatabase("QSQLITE")`
  would therefore fail at runtime.
- `libsqlite3` 3.7.14.1 and `sqlite3.h` are present in the toolchain and on the device;
  `sqlite3` is already in the link list. 3.7 has no `ON CONFLICT ... DO UPDATE`, so use
  UPDATE-then-INSERT (or `INSERT OR REPLACE`).
- The database must live in the app sandbox. Use the application's writable data
  directory, `<appdata>/data` (two levels above the `QSettings` file at
  `<appdata>/data/Settings/<org>/<app>.conf`). In development installs the app's
  group can create files in `data` (mode 2770) but not in the `Settings/<org>`
  subdirectory (mode 2755), so creating the DB beside the `.conf` fails with
  `SQLITE_CANTOPEN`.
- The list is capped at 10 rows.

## Approaches considered

1. **Raw `sqlite3` C API in a `RecentStore` QObject (chosen).** Works with the shipped
   library, no plugin, supports a growing schema (`ALTER TABLE`/migrations), and keeps
   ordering/dedupe/pruning in SQL. Cost: manual prepare/bind/step, a few dozen lines.
2. **JSON file via `bb::data::JsonDataAccess`.** No SQL, but every change rewrites the
   whole file and dedupe/ordering/pruning become hand-written. Weaker path to the future
   queries the app is likely to want. Not chosen.
3. **QtSql (`QSqlDatabase`).** Rejected: no QSQLITE driver plugin on toolchain or device;
   it would build and then fail at runtime.

## Design

### Storage layer — `src/recentstore.h` / `.cpp`, `class RecentStore : QObject`

- Opens/creates `<appdata>/data/recent_flights.db` and creates:
  ```sql
  CREATE TABLE IF NOT EXISTS recent_flights (
    flight_iata TEXT PRIMARY KEY,
    last_searched INTEGER NOT NULL,
    search_count INTEGER NOT NULL DEFAULT 1
  );
  ```
- `Q_PROPERTY(QVariantList recents READ recents NOTIFY recentsChanged)`: returns
  `[{ flight_iata, last_searched, search_count }]`, ordered by `last_searched DESC`,
  `LIMIT 10`.
- `Q_INVOKABLE void record(const QString &flightIata)`: trim + uppercase; ignore empty.
  Update the existing row (`last_searched = now_ms`, `search_count + 1`); if no row
  changed, insert a new one. Then prune to the 10 newest. Emit `recentsChanged`.
- `Q_INVOKABLE void clear()`: delete all rows, emit `recentsChanged`.
- Failure-safe: if open/prepare fails, `qWarning` once and behave as an empty store; never
  crash.
- `last_searched` is stored as **milliseconds** since epoch so ordering is stable even
  when several searches happen in the same second.
- Prune SQL:
  ```sql
  DELETE FROM recent_flights
  WHERE flight_iata NOT IN (
    SELECT flight_iata FROM recent_flights
    ORDER BY last_searched DESC LIMIT 10
  );
  ```

### Wiring — `src/main.cpp`, `src/flightservice.*`

- `main.cpp` constructs `RecentStore recentStore(&app)` and passes it to
  `FlightService(&recentStore, &app)`, then exposes it as the QML context property
  `recentStore` alongside `flightService`.
- `FlightService` records only **successful** searches. When a reply resolves to a
  non-empty `response`, it records the returned `flight_iata` (falling back to the
  requested number if that field is missing) through the store. Failed, timed-out, and
  mistyped searches never reach the list. This single point covers any future entry point
  that ends in a ready flight.

### QML

- `assets/RecentPage.qml`: title bar "Recent searches"; a Cascades `ListView` over an
  `ArrayDataModel`, each row a `StandardListItem` showing the flight number and a
  "Searched N×" description. Tapping a row pops back to Search and calls
  `searchPage.searchNumber(number)`, which fills the field and runs the search. An empty
  state shows "No recent searches yet". Action: "Clear" (immediate; a confirmation
  dialog is a later refinement).
- `assets/AboutPage.qml`: title "About"; logo from `asset:///icon.png`, "Flight Tracker",
  "Version 0.1.0", source URL text, "Flight data by Airlabs", "Thanks: Poetaster".
  Version is hardcoded to match `bar-descriptor.xml` (kept in one obvious place).
- `assets/SearchPage.qml`: add "Recent searches" (`R`, bottom action bar) plus
  "Settings" (`S`) and "About" (`A`, top overflow menu) actions, each with its own icon
  so none falls back to the default gear. `openRecent()` / `openAbout()` cancel any
  in-flight search first (same reason Settings does), and `searchNumber(number)` handles
  the recents tap. The search input stays on the main screen; the old "Focus search"
  action is removed.
- `assets/main.qml` needs no change; Recent/About are stateless and are destroyed by the
  existing `onPopTransitionEnded` path.

### Navigation and shortcuts

| Screen        | Key | Action              |
|---------------|-----|---------------------|
| Search        | R   | Recent searches     |
| Search        | S   | Settings            |
| Search        | A   | About               |
| Recent        | C   | Clear recents       |
| About         | -   | Back (system)       |
| Recent        | -   | Back (system)       |

### Files

New: `src/recentstore.h`, `src/recentstore.cpp`, `assets/RecentPage.qml`,
`assets/AboutPage.qml`, `tests/recents.test.js`, this design doc.

Modified: `src/main.cpp`, `src/flightservice.h`, `src/flightservice.cpp`,
`CMakeLists.txt` (new sources + moc), `assets/SearchPage.qml`,
`tests/qml_navigation.test.js`.

### Testing and verification

- Node static tests (`tests/recents.test.js`, plus additions to `qml_navigation.test.js`):
  schema has the three columns and a `LIMIT 10` prune; `RecentStore` binds values rather
  than concatenating SQL; `record()` trims/uppercases; both pages exist and are wired from
  `SearchPage`; the earlier `onNavigateToTransitionEnded` destroy loop does not return.
- `./build.sh check` and `./build.sh` must pass.
- Device: install, run a couple of searches (temporary auto-search if needed), pull
  `<appdata>/data/recent_flights.db` and inspect it with Python's `sqlite3` to confirm
  dedupe, ordering, and the 10-row cap (the same SQL can also be replayed against a host
  SQLite engine without spending API calls); open Recent and About and confirm no
  QML/asset errors in the slog2 buffer. Remove any temporary diagnostics before the final
  build.

### Left to the builder

- Exact Cascades list-item styling, padding, and text styles.
- Whether Clear should gain a confirmation dialog later.
- A future migration strategy when extra columns are added (e.g. `PRAGMA user_version`).
