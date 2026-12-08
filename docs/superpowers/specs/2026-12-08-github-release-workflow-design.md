# GitHub Actions release build — design

Date: 2026-12-08

## Intent and why

Releasing should be one manual action: name the version, and CI bumps the app
descriptor, creates the tag, builds the BAR, and publishes a GitHub Release
with the package attached. Normal pushes and pull requests should still catch
build breakage without producing tags or releases.

## Goals

- Add a **Release** workflow, started from *Run workflow* with a required
  `version` input such as `0.2.0`.
- Validate the input, update `versionNumber` in `bar-descriptor.xml`, run the
  host tests, and build the BAR.
- Commit the descriptor bump to `main`, create the `v<version>` tag on that
  commit, and push the branch and tag together.
- Create a GitHub Release named after the tag, with generated notes and
  `build/es.jaumesingla.flighttracker.bar` attached.
- Keep a separate **CI** workflow for pushes to `main` and pull requests: run
  the tests, build the BAR, and upload it as a workflow artifact.

## Non-goals

- Automatic version bumps or releases on every merge.
- Rewriting `buildId` in `bar-descriptor.xml`.
- Signing the BAR, installing it on a device, or building for the simulator.
- Pre-release detection, release-note editing, or checksums.

## Approaches

1. **Two workflows: `ci.yml` and `release.yml`** (chosen). CI stays read-only;
   the release workflow owns the write token, the version bump, and the tag.
   The small amount of shared setup is duplicated, which is cheaper than a
   reusable workflow here.
2. **One workflow with jobs gated by event type.** Fewer files, but the version
   bump has to happen before the build, so the build job itself becomes
   conditional and the write permission is harder to keep scoped.
3. **A third-party release action.** Adds a supply-chain dependency for work
   the preinstalled `gh` CLI already does.

## Decisions

- Runner: `ubuntu-24.04` for both workflows. Docker is available there, so
  `./build.sh` works unchanged.
- Version input: accept `X.Y.Z`, optionally with a leading `v`, and normalise
  it. Reject anything else, a version that is not greater than the current
  `versionNumber`, or a tag that already exists.
- Bump `versionNumber` and the hardcoded `Version X.Y.Z` label in
  `assets/AboutPage.qml` in the same step, so the About screen cannot drift from
  the package metadata. Leave `buildId` alone.
- Order of operations in the release workflow: validate, edit and commit the
  descriptor, run tests, build, create the tag, push branch and tag with
  `git push --atomic`, then `gh release create --verify-tag --generate-notes`.
  Nothing is pushed if the tests or build fail.
- Permissions: `contents: write` only in the release workflow. Both workflows
  use the default `GITHUB_TOKEN`; no personal token is stored.
- Checkout with `fetch-depth: 0` so version comparison and tag checks see all
  tags.
- Tests: `actions/setup-node@v4` with Node 20, running each `tests/*.test.js`
  and stopping on the first failure.
- CI artifact: `actions/upload-artifact@v4`, name `flight-tracker-bar`, 14-day
  retention, failing if no BAR was produced.
- Release concurrency: one release at a time, not cancelled in progress.
- Toolchain image: keep the `build.sh` default,
  `ghcr.io/xiazy/blackberry10-toolchain:latest`, with a comment showing how to
  pin it through `BB10_BUILDER_IMAGE`.

## Constraints

- The release workflow pushes a commit to `main` with `GITHUB_TOKEN`. If `main`
  is protected against direct pushes, the bot needs an exception, or the push
  will fail after the build.
- Pushes made with `GITHUB_TOKEN` do not trigger other workflows, so the
  release commit cannot loop back into CI or the release workflow.

## What is left to the builder

The exact YAML for both workflows, the semver comparison shell, the tag
existence check, and failure handling for the atomic push and release creation.
