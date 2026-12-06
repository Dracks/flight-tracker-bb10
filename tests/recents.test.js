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
