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

test('RecentStore schema and configurable cap', () => {
  assert.ok(/CREATE TABLE IF NOT EXISTS recent_flights/.test(source));
  assert.ok(/flight_iata\s+TEXT\s+PRIMARY KEY/.test(source));
  assert.ok(/last_searched\s+INTEGER\s+NOT NULL/.test(source));
  assert.ok(/search_count\s+INTEGER\s+NOT NULL/.test(source));
  assert.ok(/ORDER BY\s+last_searched\s+DESC\s+LIMIT\s+\?/.test(source));
  assert.ok(!/LIMIT\s+10/.test(source), 'the cap must come from configuration, not a literal');
});

test('RecentStore exposes a configurable recents limit to QML', () => {
  assert.ok(/Q_PROPERTY\s*\(\s*int\s+recentLimit\s+READ\s+recentLimit\s+WRITE\s+setRecentLimit\s+NOTIFY\s+recentLimitChanged\s*\)/.test(header));
  assert.ok(/int\s+recentLimit\s*\(\s*\)\s*const/.test(header));
  assert.ok(/void\s+setRecentLimit\s*\(\s*int/.test(header));
  assert.ok(/void\s+recentLimitChanged\s*\(\s*\)/.test(header));
});

test('RecentStore persists the limit with a default of 10', () => {
  assert.ok(/recents\/limit/.test(source));
  assert.ok(/DEFAULT_RECENT_LIMIT\s*=\s*10/.test(source));
  assert.ok(/MIN_RECENT_LIMIT\s*=\s*0/.test(source), 'zero must be allowed to turn recents off');
  assert.ok(/MAX_RECENT_LIMIT\s*=\s*50/.test(source));
  assert.ok(/m_settings\.setValue\s*\(\s*LIMIT_SETTINGS_KEY/.test(source));
});

test('the recents query and prune use the configured limit', () => {
  const prune = source.slice(
    source.indexOf('const char *const PRUNE_SQL'),
    source.indexOf('const char *const CLEAR_SQL'));
  assert.ok(/LIMIT\s+\?/.test(prune), 'prune must use the configured row count');
  assert.ok(!/LIMIT\s+10/.test(prune));
  const select = source.slice(
    source.indexOf('const char *const SELECT_SQL'),
    source.indexOf('const char *const TOUCH_SQL'));
  assert.ok(/LIMIT\s+\?/.test(select), 'the recents query must use the configured row count');
  assert.ok(/sqlite3_bind_int\s*\(\s*stmt\s*,\s*1\s*,\s*m_recentLimit\s*\)/.test(source),
    'the configured limit must be bound, not concatenated');
});

test('changing the limit clamps, persists, and prunes immediately', () => {
  const start = source.indexOf('void RecentStore::setRecentLimit');
  assert.ok(start >= 0, 'recentstore.cpp must define setRecentLimit');
  const body = source.slice(start, source.indexOf('void RecentStore::record'));
  assert.ok(/qBound|qMax|qMin/.test(body), 'the stored limit must stay in a sane range');
  assert.ok(/m_settings\.setValue/.test(body));
  assert.ok(/prune\s*\(\s*\)/.test(body), 'lowering the limit must drop rows immediately');
  assert.ok(/emit\s+recentLimitChanged/.test(body));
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

test('RecentStore keeps the DB in the writable app data directory', () => {
  const start = source.indexOf('QString databasePath()');
  assert.ok(start >= 0, 'recentstore.cpp must define databasePath()');
  const body = source.slice(start, source.indexOf('RecentStore::RecentStore'));
  // QSettings stores points at <appdata>/data/Settings/<org>/<app>.conf.
  // In development installs the app group can create files in <appdata>/data
  // (mode 2770) but not in the Settings subdirectory (mode 2755), so a DB
  // created beside the .conf fails with SQLITE_CANTOPEN. Climb out of Settings.
  const climbs = (body.match(/cdUp\s*\(/g) || []).length;
  assert.ok(climbs >= 2,
    'databasePath() must climb two levels from the settings dir to the writable data dir');
  assert.ok(/recent_flights\.db/.test(body));
});

test('build includes the new sources and runs moc over the header', () => {
  assert.ok(/src\/recentstore\.cpp/.test(cmake));
  assert.ok(/src\/recentstore\.h/.test(cmake));
});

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

const aboutQml = fs.readFileSync(path.join(assets, 'AboutPage.qml'), 'utf8');
const descriptor = fs.readFileSync(path.join(root, 'bar-descriptor.xml'), 'utf8');
const descriptorVersion = descriptor.match(/<versionNumber>\s*([^<\s]+)\s*<\/versionNumber>/)[1];

test('AboutPage shows the app, version, source, and credits', () => {
  assert.ok(/Flight Tracker/.test(aboutQml));
  assert.ok(aboutQml.includes('Version ' + descriptorVersion),
    'About page version must match bar-descriptor.xml');
  assert.ok(/github\.com\/Dracks\/flight-tracker-bb10/.test(aboutQml));
  assert.ok(/Airlabs/.test(aboutQml));
  assert.ok(!/QuickLaunch/.test(aboutQml),
    'do not copy the Sailfish About page\'s stray QuickLaunch line');
});

test('SearchPage opens About', () => {
  assert.ok(/function\s+openAbout\s*\(/.test(searchQml));
  assert.ok(/source:\s*"AboutPage\.qml"/.test(searchQml));
  assert.ok(/title:\s*"About"/.test(searchQml));
});

test('SearchPage puts Recent on the bar, Settings/About in overflow, with distinct icons', () => {
  const actions = searchQml.slice(searchQml.indexOf('actions:'),
    searchQml.indexOf('attachedObjects:'));
  const blocks = actions.split('ActionItem').slice(1);
  const block = (title) => blocks.find((b) =>
    new RegExp('title:\\s*"' + title + '"').test(b)) || '';

  const recent = block('Recent searches');
  assert.ok(/ActionBar\.placement:\s*ActionBarPlacement\.OnBar/.test(recent),
    'Recent searches belongs on the bottom action bar');
  assert.ok(/imageSource:\s*"asset:\/\/\/icons\/ic_recent\.png"/.test(recent),
    'Recent searches needs its own icon');

  const settings = block('Settings');
  assert.ok(/ActionBar\.placement:\s*ActionBarPlacement\.InOverflow/.test(settings),
    'Settings belongs in the top overflow menu');
  assert.ok(/imageSource:\s*"asset:\/\/\/icons\/ic_settings\.png"/.test(settings),
    'Settings needs its own icon');

  const about = block('About');
  assert.ok(/ActionBar\.placement:\s*ActionBarPlacement\.InOverflow/.test(about),
    'About belongs in the top overflow menu');
  assert.ok(/imageSource:\s*"asset:\/\/\/icons\/ic_about\.png"/.test(about),
    'About needs its own icon');

  assert.ok(!/Focus search/.test(actions),
    'the Focus search action was dropped in favour of the search input on the main screen');
  for (const name of ['ic_recent', 'ic_settings', 'ic_about']) {
    assert.ok(fs.existsSync(path.join(assets, 'icons', name + '.png')),
      name + '.png must be packaged in assets/icons');
  }
});

test('every action uses its own icon so none falls back to the default gear', () => {
  const files = fs.readdirSync(assets).filter((f) => f.endsWith('.qml'));
  let count = 0;
  for (const file of files) {
    const src = fs.readFileSync(path.join(assets, file), 'utf8');
    const parts = src.split('ActionItem');
    for (let i = 1; i < parts.length; i++) {
      count++;
      const m = parts[i].match(/imageSource:\s*"asset:\/\/\/([^"]+)"/);
      assert.ok(m, file + ': every ActionItem needs an imageSource');
      assert.ok(fs.existsSync(path.join(assets, m[1])),
        file + ': missing icon asset ' + m[1]);
    }
  }
  assert.ok(count >= 7, 'expected all page actions to be covered');
});

test('AboutPage uses the Cascades ImageView type for the logo', () => {
  // bb.cascades has no `Image` element; the document fails to load with
  // "Image is not a type" and the About action silently shows an error.
  assert.ok(/ImageView\s*\{/.test(aboutQml), 'the logo must use ImageView');
  assert.ok(!/^\s*Image\s*\{/m.test(aboutQml), 'Image is not a Cascades type on BB10');
});

const settingsQml = fs.readFileSync(path.join(assets, 'SettingsPage.qml'), 'utf8');

test('SettingsPage chooses the recent flight count from a dropdown', () => {
  assert.ok(/DropDown\s*\{/.test(settingsQml),
    'a fixed set of counts must be a dropdown, not a text field');
  assert.ok(/id:\s*recentLimitDropdown/.test(settingsQml));
  for (const count of [0, 10, 20, 50]) {
    assert.ok(new RegExp('value:\\s*' + count + '\\b').test(settingsQml),
      'the dropdown must offer ' + count);
  }
  assert.ok(/recentStore\.recentLimit\s*=/.test(settingsQml));
  assert.ok(/selectedIndex/.test(settingsQml),
    'the dropdown must reflect the saved limit');
});

test('SearchPage disables Recent when there is nothing to show', () => {
  const actions = searchQml.slice(searchQml.indexOf('actions:'),
    searchQml.indexOf('attachedObjects:'));
  const recent = actions.split('ActionItem').slice(1)
    .find((b) => /title:\s*"Recent searches"/.test(b)) || '';
  assert.ok(/enabled:\s*recentStore\.recentLimit\s*>\s*0/.test(recent),
    'a limit of 0 means no recent searches are kept');
  assert.ok(/recentStore\.recents\.length\s*>\s*0/.test(recent),
    'an empty list leaves nothing to open');
});
