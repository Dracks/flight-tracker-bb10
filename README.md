# Flight Tracker for BlackBerry 10

A native BlackBerry 10 flight tracker built with Cascades. Search a flight by
its IATA number (for example `VY1812`) and see status, times, delays, gates,
terminals, and aircraft information.

This is a port of [Flight Tracker for Sailfish OS](https://gitlab.com/dracks/flight-tracker-slx).
The original app is written with Qt 5 and Silica; this port keeps the same flow
and data model but uses Qt 4.8 and the BlackBerry 10 Cascades UI, so it does not
try to reproduce the Sailfish visuals pixel for pixel.

- **This repository:** <https://github.com/Dracks/flight-tracker-bb10>
- **Original Sailfish OS app:** <https://gitlab.com/dracks/flight-tracker-slx>

## Features

- **Flight search** by IATA flight number, from the on-screen keyboard or a
  hardware keyboard (`Enter` submits; action items have single-key shortcuts).
- **Flight details** with flight number and status, departure and arrival
  cities, actual/estimated/scheduled times in the device's timezone, delays,
  terminal and gate, aircraft type and registration when available, and the
  last-updated time.
- **Recent searches** backed by SQLite: choose to keep 0, 10, 20, or 50
  successful searches (10 by default), tap one to search again, or clear the
  list. Keeping 0 hides the Recent searches action.
- **Settings** for the Airlabs API key (stored lower-cased) and the recent-search
  limit, stored with `QSettings`.
- **First-run tutorial** when no API key is configured, with a link to Settings.
- **About page** with the version, the Airlabs data credit, and a link to this
  repository.

Flight data comes from [Airlabs](https://airlabs.co/). The free personal plan
requires an API key, which you enter in the app's Settings screen.

## Screenshots

| Search | Recent searches |
| --- | --- |
| ![Search screen](screenshots/search.png) | ![Recent searches screen](screenshots/recent.png) |

| Flight detail | About |
| --- | --- |
| ![Flight detail screen](screenshots/flight-detail.png) | ![About screen](screenshots/about.png) |

More details about the expected screenshots are in
[`screenshots/README.md`](screenshots/README.md).

## Requirements

- A BlackBerry 10 device running 10.3.x (ARMv7).
- Docker or Podman on the build machine. The build uses the containerized
  [BlackBerry 10 toolchain](https://github.com/XIAZY/blackberry10-toolchain)
  image, so no local BB10 SDK installation is needed.
- An Airlabs API key for actual flight lookups.

## Build

From the repository root:

```sh
./build.sh
```

The packaged app is written to:

```text
build/es.jaumesingla.flighttracker.bar
```

Other build actions:

```sh
./build.sh check     # validate CMake and bar-descriptor.xml
./build.sh compile   # compile only
./build.sh clean     # remove generated output
```

The wrapper pulls `ghcr.io/xiazy/blackberry10-toolchain:latest` unless
`BB10_BUILDER_IMAGE` is set.

## Install

On a phone in Development Mode, use `blackberry-deploy` from the toolchain:

```sh
blackberry-deploy -installApp <device-ip> -password <password> \
    build/es.jaumesingla.flighttracker.bar
```

On a rooted phone, the phone's own installer is preferred (no Development Mode
password, no Java on the host). `install-rooted.sh` comes from the toolchain
repository:

```sh
install-rooted.sh root@<device-ip> build/es.jaumesingla.flighttracker.bar
```

Then open **Flight Tracker** from the app grid. Avoid
`blackberry-deploy -launchApp`, which needs the package name and Development
Mode.

On first launch, follow the tutorial to enter your Airlabs API key in Settings.

## Releasing

Releases are cut from the GitHub repository with the **Release** workflow. It
must run from `main`, and the version must be greater than the current
`<versionNumber>` in `bar-descriptor.xml`, formatted `X.Y.Z` (an optional
leading `v` is accepted). The `vX.Y.Z` tag must not already exist.

1. Open **Actions**, choose **Release**, click **Run workflow**, keep `main`
   selected, and enter the version, for example `0.2.0`.
2. The workflow updates `bar-descriptor.xml` and the About page, runs the
   tests, builds the BAR, commits `chore(release): v0.2.0`, pushes the commit
   and tag atomically, and attaches `es.jaumesingla.flighttracker.bar` to a
   GitHub Release with generated notes.

The workflow pushes to `main`, so branch protection must allow the GitHub
Actions bot. If the **Create release** step fails after the push, the BAR is
still saved as a run artifact: download it and create the release manually
with `gh release create vX.Y.Z <bar> --verify-tag --generate-notes`.

## Project layout

```text
assets/          Cascades QML pages and shared components
src/             C++ service layer (Airlabs requests, settings, recents)
tests/           Host-side Node tests for logic and QML wiring
bar-descriptor.xml
CMakeLists.txt
build.sh         Containerized build and packaging
screenshots/     Device screenshots (see its README)
```

## Credits and license

- Flight data by [Airlabs](https://airlabs.co/).
- Original Sailfish OS app: <https://gitlab.com/dracks/flight-tracker-slx>.
- This BlackBerry 10 port: <https://github.com/Dracks/flight-tracker-bb10>.

This port follows the original app's GNU General Public License v3. See the
[original repository](https://gitlab.com/dracks/flight-tracker-slx) for the full
license text.
