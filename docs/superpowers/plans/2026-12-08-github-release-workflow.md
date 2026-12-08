# GitHub Release Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add CI and a manual release workflow that bumps the app version, tags it, builds the BAR, and attaches it to a GitHub Release.

**Architecture:** Two GitHub Actions workflows. `ci.yml` runs the host tests and builds every push and pull request, then uploads the BAR as an artifact. `release.yml` runs on manual dispatch, uses a small `scripts/prepare-release.sh` to validate and bump the version in both `bar-descriptor.xml` and `assets/AboutPage.qml`, then tests, builds, commits, tags, pushes atomically, and creates the release with `gh`.

**Tech Stack:** GitHub Actions, Node 20, POSIX sh, Docker, the BB10 toolchain image, and the `gh` CLI.

**Spec:** `docs/superpowers/specs/2026-12-08-github-release-workflow-design.md`

## Global Constraints

- Runner is `ubuntu-24.04`.
- Node major version is 20.
- Accepted version format is exactly `X.Y.Z`, with an optional leading `v`, and it must be strictly greater than the current `versionNumber`.
- Only `bar-descriptor.xml` `<versionNumber>` and the `Version X.Y.Z` text in `assets/AboutPage.qml` are rewritten; `<buildId>` stays unchanged.
- The release workflow runs only from `main` and uses `permissions: contents: write`.
- Nothing is pushed or released if the tests or build fail.
- The toolchain image remains the `build.sh` default, `ghcr.io/xiazy/blackberry10-toolchain:latest`.

## Review Focus

- A malformed or shell-special version input (`1.2`, `1.2.3.4`, `*`, empty) must be rejected before any file changes.
- A version equal to or lower than the current one must be rejected before a commit or tag exists.
- An existing `vX.Y.Z` tag must stop the release before push or release creation.
- A test or build failure after the local bump must leave the remote untouched.
- The About page version must always match `bar-descriptor.xml`.

## Before you start

- [ ] **Commit the design and plan**

```bash
git add docs/superpowers/specs/2026-12-08-github-release-workflow-design.md \
        docs/superpowers/plans/2026-12-08-github-release-workflow.md
git commit -m "docs: design and plan the GitHub release workflow"
```

---

### Task 1: Version preparation script and tests

**Files:**
- Create: `tests/releaseversion.test.js`
- Create: `scripts/prepare-release.sh`
- Modify: `tests/recents.test.js:120-127`

**Interfaces:**
- Produces: `scripts/prepare-release.sh <version> [descriptor]`. Prints the normalised `X.Y.Z` on success and exits 0. Exits 2 for a malformed version, 1 for a missing file, missing `versionNumber`, or a version that is equal to or lower than the current one. Rewrites `<versionNumber>` in the descriptor and `text: "Version X.Y.Z"` in the sibling `assets/AboutPage.qml`.
- Consumes: nothing from earlier tasks.

- [ ] **Step 1: Write the failing tests**

Create `tests/releaseversion.test.js`:

```js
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
    assert.ok(fs.readFileSync(path.join(root, 'bar-descriptor.xml'), 'utf8')
      .includes('<id>es.jaumesingla.flighttracker</id>'));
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
  for (const version of ['', '1.2', '1.2.3.4', '1..3', 'abc', '*', '1.2.x']) {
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
  for (const version of ['0.1.0', '0.0.9']) {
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node tests/releaseversion.test.js`

Expected: every case reports `not ok`, because `scripts/prepare-release.sh` does not exist yet.

- [ ] **Step 3: Create `scripts/prepare-release.sh`**

```sh
#!/bin/sh
# Validate a release version and write it into the app descriptor and About
# page. Prints the normalised version on success.
#
# usage: scripts/prepare-release.sh <version> [descriptor]
set -eu

usage() {
    echo "usage: $0 <version> [descriptor]" >&2
    exit 2
}

[ "$#" -ge 1 ] || usage
version=$1
descriptor=${2:-"$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)/bar-descriptor.xml"}
about=$(dirname -- "$descriptor")/assets/AboutPage.qml

version=${version#v}
if ! printf '%s\n' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
    echo "invalid version: $version" >&2
    exit 2
fi

[ -f "$descriptor" ] || { echo "missing descriptor: $descriptor" >&2; exit 1; }
[ -f "$about" ] || { echo "missing About page: $about" >&2; exit 1; }

current=$(sed -n 's:.*<versionNumber>[[:space:]]*\([^<[:space:]]*\)[[:space:]]*</versionNumber>.*:\1:p' "$descriptor")
[ -n "$current" ] || { echo "no versionNumber in $descriptor" >&2; exit 1; }
if ! printf '%s\n' "$current" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
    echo "invalid current version: $current" >&2
    exit 1
fi

if [ "$version" = "$current" ]; then
    echo "version $version is already current" >&2
    exit 1
fi

newest=$(printf '%s\n%s\n' "$current" "$version" | sort -V | tail -n 1)
if [ "$newest" != "$version" ]; then
    echo "version $version is lower than current $current" >&2
    exit 1
fi

sed -i "s:<versionNumber>[^<]*</versionNumber>:<versionNumber>$version</versionNumber>:" "$descriptor"
sed -i "s|text: \"Version [0-9][0-9.]*\"|text: \"Version $version\"|" "$about"

grep -q "<versionNumber>$version</versionNumber>" "$descriptor" || {
    echo "failed to update $descriptor" >&2
    exit 1
}
grep -q "Version $version" "$about" || {
    echo "failed to update $about" >&2
    exit 1
}

printf '%s\n' "$version"
```

- [ ] **Step 4: Make the script executable**

Run: `chmod +x scripts/prepare-release.sh`

- [ ] **Step 5: Make the About-page test derive the version from the descriptor**

In `tests/recents.test.js`, replace:

```js
const aboutQml = fs.readFileSync(path.join(assets, 'AboutPage.qml'), 'utf8');

test('AboutPage shows the app, version, source, and credits', () => {
  assert.ok(/Flight Tracker/.test(aboutQml));
  assert.ok(/0\.1\.0/.test(aboutQml));
```

with:

```js
const aboutQml = fs.readFileSync(path.join(assets, 'AboutPage.qml'), 'utf8');
const descriptor = fs.readFileSync(path.join(root, 'bar-descriptor.xml'), 'utf8');
const descriptorVersion = descriptor.match(/<versionNumber>\s*([^<\s]+)\s*<\/versionNumber>/)[1];

test('AboutPage shows the app, version, source, and credits', () => {
  assert.ok(/Flight Tracker/.test(aboutQml));
  assert.ok(aboutQml.includes('Version ' + descriptorVersion),
    'About page version must match bar-descriptor.xml');
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `node tests/releaseversion.test.js && node tests/recents.test.js`

Expected: every case reports `ok`.

- [ ] **Step 7: Commit**

```bash
git add scripts/prepare-release.sh tests/releaseversion.test.js tests/recents.test.js
git commit -m "test: add release version preparation and version sync"
```

---

### Task 2: CI workflow

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `./build.sh`, which writes `build/es.jaumesingla.flighttracker.bar`.
- Produces: the `flight-tracker-bar` workflow artifact on every run.

- [ ] **Step 1: Create `.github/workflows/ci.yml`**

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-24.04
    env:
      # Pin a toolchain digest here if builds start drifting.
      BB10_BUILDER_IMAGE: ghcr.io/xiazy/blackberry10-toolchain:latest
    steps:
      - name: Check out
        uses: actions/checkout@v4

      - name: Set up Node
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Run tests
        run: |
          set -euo pipefail
          for test in tests/*.test.js; do
            node "$test"
          done

      - name: Build BAR
        run: ./build.sh

      - name: Upload BAR
        uses: actions/upload-artifact@v4
        with:
          name: flight-tracker-bar
          path: build/*.bar
          if-no-files-found: error
          retention-days: 14
```

- [ ] **Step 2: Verify the YAML parses**

Run:

```bash
python3 - <<'PY'
import yaml
with open('.github/workflows/ci.yml') as f:
    yaml.safe_load(f)
print('ci.yml parses')
PY
```

Expected: `ci.yml parses`.

- [ ] **Step 3: Run the same tests and build locally**

Run:

```bash
for test in tests/*.test.js; do node "$test"; done
./build.sh
```

Expected: every test reports `ok`, and the build ends with
`SUCCESS: .../build/es.jaumesingla.flighttracker.bar`.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: test and build on pushes and pull requests"
```

---

### Task 3: Release workflow and README

**Files:**
- Create: `.github/workflows/release.yml`
- Modify: `README.md` (add a `Releasing` section after `Install`)

**Interfaces:**
- Consumes: `scripts/prepare-release.sh <version> [descriptor]` from Task 1.
- Produces: a commit on `main` that bumps the version, a `vX.Y.Z` tag, and a GitHub Release with `build/*.bar` attached.

- [ ] **Step 1: Create `.github/workflows/release.yml`**

```yaml
name: Release

on:
  workflow_dispatch:
    inputs:
      version:
        description: "Version to release, for example 0.2.0"
        required: true
        type: string

permissions:
  contents: write

concurrency:
  group: release
  cancel-in-progress: false

jobs:
  release:
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-24.04
    env:
      # Pin a toolchain digest here if builds start drifting.
      BB10_BUILDER_IMAGE: ghcr.io/xiazy/blackberry10-toolchain:latest
    steps:
      - name: Check out
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Set up Node
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Prepare version
        id: version
        env:
          RELEASE_VERSION: ${{ inputs.version }}
        run: |
          set -euo pipefail
          normalized=$(./scripts/prepare-release.sh "$RELEASE_VERSION")
          echo "version=$normalized" >> "$GITHUB_OUTPUT"
          echo "tag=v$normalized" >> "$GITHUB_OUTPUT"

      - name: Check tag is new
        env:
          TAG: ${{ steps.version.outputs.tag }}
        run: |
          set -euo pipefail
          if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
            echo "tag $TAG already exists" >&2
            exit 1
          fi

      - name: Commit version bump
        env:
          TAG: ${{ steps.version.outputs.tag }}
        run: |
          set -euo pipefail
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add bar-descriptor.xml assets/AboutPage.qml
          git commit -m "chore(release): $TAG"

      - name: Run tests
        run: |
          set -euo pipefail
          for test in tests/*.test.js; do
            node "$test"
          done

      - name: Build BAR
        run: ./build.sh

      - name: Tag and push
        env:
          TAG: ${{ steps.version.outputs.tag }}
        run: |
          set -euo pipefail
          git tag -a "$TAG" -m "$TAG"
          git push --atomic origin "HEAD:main" "refs/tags/$TAG"

      - name: Create release
        env:
          GH_TOKEN: ${{ github.token }}
          TAG: ${{ steps.version.outputs.tag }}
        run: |
          set -euo pipefail
          gh release create "$TAG" \
            build/*.bar \
            --title "$TAG" \
            --generate-notes \
            --verify-tag
```

- [ ] **Step 2: Document the release action in `README.md`**

Add this section after the `Install` section:

```markdown
## Releasing

Releases are cut from the GitHub repository: open **Actions**, choose
**Release**, and run the workflow with a version such as `0.2.0`. The workflow
updates `bar-descriptor.xml` and the About page, commits the bump to `main`,
creates the `v0.2.0` tag, builds the BAR, and attaches it to a GitHub Release.
```

- [ ] **Step 3: Verify the YAML parses**

Run:

```bash
python3 - <<'PY'
import yaml
with open('.github/workflows/release.yml') as f:
    yaml.safe_load(f)
print('release.yml parses')
PY
```

Expected: `release.yml parses`.

- [ ] **Step 4: Verify the tag guard works in a scratch repository**

Run:

```bash
tmp=$(mktemp -d)
git -C "$tmp" init -q
git -C "$tmp" commit --allow-empty -qm init
git -C "$tmp" tag v0.2.0
if git -C "$tmp" rev-parse -q --verify refs/tags/v0.2.0 >/dev/null; then
  echo "tag guard sees an existing tag"
else
  echo "tag guard is broken" >&2
  exit 1
fi
rm -rf "$tmp"
```

Expected: `tag guard sees an existing tag`.

- [ ] **Step 5: Verify the release step order**

Run:

```bash
grep -nE 'Prepare version|Run tests|Build BAR|Tag and push|Create release' .github/workflows/release.yml
```

Expected: the five steps appear in that order, so nothing is pushed before the
tests and build succeed.

- [ ] **Step 6: Commit**

```bash
git add .github/workflows/release.yml README.md
git commit -m "ci: add manual release workflow with BAR attachment"
```

---

### Task 4: Verify a real release after merge

**Files:** none. This task runs after the branch is on `main`.

- [ ] **Step 1: Confirm the workflows are enabled**

On the GitHub repository, open **Actions** and confirm **CI** and **Release**
appear. If Actions is disabled, enable it first.

- [ ] **Step 2: Run the Release workflow**

Choose **Release**, click **Run workflow**, keep `main` selected, and enter a
version greater than the current one, for example `0.2.0`.

- [ ] **Step 3: Confirm the release artifacts**

Check that all of these are true:

- `main` has a `chore(release): v0.2.0` commit by `github-actions[bot]`.
- Tag `v0.2.0` points at that commit.
- Release `v0.2.0` exists with generated notes.
- The release has an asset named `es.jaumesingla.flighttracker.bar`.
- `bar-descriptor.xml` and `assets/AboutPage.qml` both show `0.2.0`.

- [ ] **Step 4: Confirm the version guard**

Run the Release workflow again with `0.2.0`. Expect it to fail in
**Prepare version** with `version 0.2.0 is already current`, and to leave the
branch, tag, and release untouched.
