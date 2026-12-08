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
const ci = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
const release = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');

test('CI workflow tests, builds, and uploads the BAR', () => {
  assert.ok(ci.includes('pull_request:'), 'runs on pull requests');
  assert.ok(ci.includes('push:'), 'runs on pushes');
  assert.ok(ci.includes('permissions:\n  contents: read'), 'read-only token');
  assert.ok(ci.includes('persist-credentials: false'), 'token is not left in .git');
  assert.ok(ci.includes('node-version: 20'), 'Node 20');
  assert.ok(ci.includes('actions/upload-artifact@v4'), 'uploads the BAR');
  assert.ok(ci.includes('if-no-files-found: error'), 'fails when no BAR is built');
});

test('CI workflow never releases', () => {
  assert.ok(!ci.includes('contents: write'), 'no write scope');
  assert.ok(!/gh release create/.test(ci), 'no release step');
});

test('Release workflow is manual, write-scoped, and main-only', () => {
  assert.ok(release.includes('workflow_dispatch:'), 'manual trigger');
  assert.ok(release.includes('permissions:\n  contents: write'), 'write token');
  assert.ok(release.includes("if: github.ref == 'refs/heads/main'"), 'main only');
  assert.ok(release.includes('fetch-depth: 0'), 'full history for notes');
  assert.ok(release.includes('persist-credentials: false'), 'token is not left in .git');
});

test('Release workflow bumps and verifies before pushing', () => {
  const order = ['Prepare version', 'Run tests', 'Build BAR', 'Tag and push', 'Create release'];
  let last = -1;
  for (const step of order) {
    const index = release.indexOf('name: ' + step);
    assert.ok(index > last, step + ' must appear after the previous step');
    last = index;
  }
});

test('Release workflow refuses an existing tag', () => {
  assert.ok(release.includes('refs/tags/$TAG'), 'checks the local tag ref');
  assert.ok(release.includes('already exists'), 'fails when the tag exists');
});

test('Release workflow pushes atomically and attaches the BAR', () => {
  assert.ok(/push\s+--atomic/.test(release), 'atomic branch+tag push');
  assert.ok(release.includes('--verify-tag'), 'release verifies the pushed tag');
  assert.ok(release.includes('--generate-notes'), 'generated notes');
  assert.ok(release.includes('actions/upload-artifact@v4'), 'BAR survives a release failure');
  assert.ok(release.includes('build/*.bar'), 'attaches the BAR');
});
