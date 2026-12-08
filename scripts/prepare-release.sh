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
