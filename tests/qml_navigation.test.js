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
