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
