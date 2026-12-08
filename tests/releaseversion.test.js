const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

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

const script = path.join(__dirname, '..', 'scripts', 'prepare-release.sh');

function fixture(version) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'release-'));
  fs.mkdirSync(path.join(root, 'assets'));
  fs.writeFileSync(path.join(root, 'bar-descriptor.xml'),
    '<?xml version="1.0"?>\n<qnx>\n' +
    '  <id>es.jaumesingla.flighttracker</id>\n' +
    '  <versionNumber>' + version + '</versionNumber>\n' +
    '  <buildId>42</buildId>\n' +
    '</qnx>\n');
  fs.writeFileSync(path.join(root, 'assets', 'AboutPage.qml'),
    'Label {\n    text: "Version ' + version + '"\n}\n');
  return root;
}

function run(root, version) {
  return spawnSync(script, [version, path.join(root, 'bar-descriptor.xml')], {
    encoding: 'utf8'
  });
}

function cleanup(root) {
  fs.rmSync(root, { recursive: true, force: true });
}

function descriptorVersion(root) {
  const xml = fs.readFileSync(path.join(root, 'bar-descriptor.xml'), 'utf8');
  return xml.match(/<versionNumber>([^<]+)<\/versionNumber>/)[1];
}

function aboutText(root) {
  return fs.readFileSync(path.join(root, 'assets', 'AboutPage.qml'), 'utf8');
}

test('prepare-release.sh bumps the descriptor and About version', () => {
  const root = fixture('0.1.0');
  try {
    const result = run(root, '0.2.0');
    assert.strictEqual(result.status, 0, result.stderr);
    assert.strictEqual(result.stdout.trim(), '0.2.0');
    assert.strictEqual(descriptorVersion(root), '0.2.0');
    assert.ok(aboutText(root).includes('Version 0.2.0'));
    const descriptor = fs.readFileSync(path.join(root, 'bar-descriptor.xml'), 'utf8');
    assert.ok(descriptor.includes('<id>es.jaumesingla.flighttracker</id>'));
    assert.ok(descriptor.includes('<buildId>42</buildId>'), 'buildId must be untouched');
    assert.deepStrictEqual(
      fs.readdirSync(root).filter((name) => name.includes('bar-descriptor.xml.')),
      [], 'no temporary files should remain');
  } finally {
    cleanup(root);
  }
});

test('prepare-release.sh accepts a leading v and normalises it', () => {
  const root = fixture('0.1.0');
  try {
    const result = run(root, 'v0.2.0');
    assert.strictEqual(result.status, 0, result.stderr);
    assert.strictEqual(result.stdout.trim(), '0.2.0');
    assert.strictEqual(descriptorVersion(root), '0.2.0');
  } finally {
    cleanup(root);
  }
});

test('prepare-release.sh rejects malformed versions without changing files', () => {
  for (const version of ['', '1.2', '1.2.3.4', '1..3', 'abc', '*', '1.2.x', 'v1.2', '0.1.00', '00.2.0']) {
    const root = fixture('0.1.0');
    try {
      const result = run(root, version);
      assert.strictEqual(result.status, 2, version + ': ' + result.stderr);
      assert.strictEqual(descriptorVersion(root), '0.1.0');
      assert.ok(aboutText(root).includes('Version 0.1.0'));
    } finally {
      cleanup(root);
    }
  }
});

test('prepare-release.sh rejects equal and lower versions', () => {
  for (const version of ['0.1.0', 'v0.1.0', '0.0.9']) {
    const root = fixture('0.1.0');
    try {
      const result = run(root, version);
      assert.strictEqual(result.status, 1, version + ': ' + result.stderr);
      assert.strictEqual(descriptorVersion(root), '0.1.0');
      assert.ok(aboutText(root).includes('Version 0.1.0'));
    } finally {
      cleanup(root);
    }
  }
});

test('prepare-release.sh fails when the descriptor has no versionNumber', () => {
  const root = fixture('0.1.0');
  try {
    fs.writeFileSync(path.join(root, 'bar-descriptor.xml'),
      '<?xml version="1.0"?>\n<qnx>\n  <id>x</id>\n</qnx>\n');
    const result = run(root, '0.2.0');
    assert.strictEqual(result.status, 1, result.stderr);
    assert.ok(aboutText(root).includes('Version 0.1.0'));
  } finally {
    cleanup(root);
  }
});

test('prepare-release.sh fails when the About page is missing', () => {
  const root = fixture('0.1.0');
  try {
    fs.rmSync(path.join(root, 'assets', 'AboutPage.qml'));
    const result = run(root, '0.2.0');
    assert.strictEqual(result.status, 1, result.stderr);
    assert.strictEqual(descriptorVersion(root), '0.1.0');
  } finally {
    cleanup(root);
  }
});

test('prepare-release.sh leaves the descriptor alone when the About label is missing', () => {
  const root = fixture('0.1.0');
  try {
    fs.writeFileSync(path.join(root, 'assets', 'AboutPage.qml'),
      'Label {\n    text: "Version beta"\n}\n');
    const result = run(root, '0.2.0');
    assert.strictEqual(result.status, 1, result.stderr);
    assert.strictEqual(descriptorVersion(root), '0.1.0', 'descriptor must not change');
    assert.ok(aboutText(root).includes('Version beta'), 'About page must not change');
  } finally {
    cleanup(root);
  }
});

test('prepare-release.sh requires a version argument', () => {
  const result = spawnSync(script, [], { encoding: 'utf8' });
  assert.strictEqual(result.status, 2, result.stderr);
});
