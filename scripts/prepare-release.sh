#!/bin/sh
# Validate a release version and write it into the app descriptor and About
# page. Prints the normalised version on success.
#
# usage: scripts/prepare-release.sh <version> [descriptor]
#
# The new contents are written to temporary copies and only moved into place
# once both files have been verified, so a failure never leaves one file
# bumped and the other stale.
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
# X.Y.Z with no leading zeros in a component.
if ! printf '%s\n' "$version" | grep -Eq '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'; then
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

# Compare X.Y.Z numerically so no GNU-only `sort -V` is needed.
if ! awk -v cur="$current" -v want="$version" 'BEGIN {
        split(cur, a, ".")
        split(want, b, ".")
        for (i = 1; i <= 3; i++) {
            if (a[i] + 0 < b[i] + 0) exit 0
            if (a[i] + 0 > b[i] + 0) exit 1
        }
        exit 1
    }'; then
    echo "version $version is lower than current $current" >&2
    exit 1
fi

# Refuse before touching anything if the About label is not where we expect it.
if ! grep -Eq 'text: "Version [0-9]+\.[0-9]+\.[0-9]+"' "$about"; then
    echo "no version label in $about" >&2
    exit 1
fi

descriptor_tmp=$(mktemp "$descriptor.XXXXXX")
about_tmp=$(mktemp "$about.XXXXXX")
cleanup() {
    rm -f "$descriptor_tmp" "$about_tmp"
}
trap cleanup EXIT HUP INT TERM

# `cp -p` then a redirect keeps the original file mode on the temporary copy.
cp -p "$descriptor" "$descriptor_tmp"
cp -p "$about" "$about_tmp"
sed "s:<versionNumber>[^<]*</versionNumber>:<versionNumber>$version</versionNumber>:" "$descriptor" > "$descriptor_tmp"
sed "s|text: \"Version [0-9][0-9.]*\"|text: \"Version $version\"|" "$about" > "$about_tmp"

grep -Fq "<versionNumber>$version</versionNumber>" "$descriptor_tmp" || {
    echo "failed to update $descriptor" >&2
    exit 1
}
grep -Fq "text: \"Version $version\"" "$about_tmp" || {
    echo "failed to update $about" >&2
    exit 1
}

mv "$descriptor_tmp" "$descriptor"
mv "$about_tmp" "$about"
trap - EXIT HUP INT TERM

printf '%s\n' "$version"
