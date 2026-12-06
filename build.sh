#!/bin/sh
# Build and package FlightTracker for BlackBerry 10 with the containerized
# toolchain image. Run from anywhere; all output goes to ./build.
#
#   ./build.sh          # compile and package (build/<app-id>.bar)
#   ./build.sh compile  # compile only
#   ./build.sh check    # validate CMake project and bar-descriptor.xml
#   ./build.sh clean    # remove generated build output
set -eu

IMAGE="${BB10_BUILDER_IMAGE:-ghcr.io/xiazy/blackberry10-toolchain:latest}"
PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
DESCRIPTOR="$PROJECT_DIR/bar-descriptor.xml"
ACTION="${1:-build}"

if [ ! -f "$DESCRIPTOR" ]; then
    echo "error: missing BAR descriptor: $DESCRIPTOR" >&2
    exit 1
fi

# The packager names the BAR after the descriptor <id>.
PACKAGE_ID=$(sed -n 's:.*<id>[[:space:]]*\([^<[:space:]]*\)[[:space:]]*</id>.*:\1:p' "$DESCRIPTOR" | head -n 1)
if [ -z "$PACKAGE_ID" ]; then
    echo "error: could not read a non-empty <id> from $DESCRIPTOR" >&2
    exit 1
fi
BAR="$PROJECT_DIR/build/$PACKAGE_ID.bar"

if [ "$ACTION" = clean ]; then
    rm -rf "$PROJECT_DIR/build/cmake" "$BAR"
    echo "cleaned build output"
    exit 0
fi

# Rootless Podman maps the container's root user to the invoking user, so the
# mounted project stays writable without --user. Docker is rootful, so run as
# the invoking user to keep generated files owned by the caller.
if [ -n "${BB10_CONTAINER:-}" ]; then
    CONTAINER=$BB10_CONTAINER
elif command -v podman >/dev/null 2>&1; then
    CONTAINER=podman
elif command -v docker >/dev/null 2>&1; then
    CONTAINER=docker
else
    echo "error: neither podman nor docker is available" >&2
    exit 1
fi

run_container() {
    if [ "$CONTAINER" = podman ]; then
        podman run --rm --security-opt label=disable \
            -e HOME=/tmp/bb10-home \
            -v "$PROJECT_DIR:/src" \
            "$IMAGE" "$@"
    else
        docker run --rm -u "$(id -u):$(id -g)" \
            -e HOME=/tmp/bb10-home \
            -v "$PROJECT_DIR:/src" \
            "$IMAGE" "$@"
    fi
}

case "$ACTION" in
    check)
        run_container bb10-check-project /src
        exit 0
        ;;
    compile)
        run_container bb10-build --compile-only /src
        exit 0
        ;;
    build)
        run_container bb10-build /src
        ;;
    *)
        echo "usage: $0 [build|compile|check|clean]" >&2
        exit 2
        ;;
esac

if [ ! -f "$BAR" ]; then
    echo "error: build completed but no BAR was produced at $BAR" >&2
    exit 1
fi

echo
echo "SUCCESS: $BAR"
echo "Install with:"
echo "  blackberry-deploy -installApp <device-ip> -password <password> $BAR"
echo "  or, on a rooted phone: install-rooted.sh root@<phone-ip> $BAR"
echo "Then open \"Flight Tracker\" from the device's app grid."
echo "(Avoid blackberry-deploy -launchApp: it needs package name/id and dev mode.)"
