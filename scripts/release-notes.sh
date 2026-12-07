#!/bin/sh
# Print the release notes of a version: the body of its section in
# CHANGELOG.md ("## [X.Y.Z] — date"), without the heading and without the
# link references at the end of the file. Fails when the section is missing
# or empty. Used by .github/workflows/release.yml; works without GitHub.
#
# Usage: scripts/release-notes.sh X.Y.Z [CHANGELOG.md]
set -eu

version=${1:?usage: scripts/release-notes.sh X.Y.Z [CHANGELOG.md]}
changelog=${2:-CHANGELOG.md}

notes=$(awk -v heading="## [${version}]" '
  index($0, heading) == 1 { found = 1; next }
  found && (/^## \[/ || /^\[[^]]+\]: /) { exit }
  found { print }
' "${changelog}" | sed -e '/./,$!d')

if [ -z "$(printf '%s' "${notes}" | tr -d '[:space:]')" ]; then
  echo "release-notes.sh: no section [${version}] with content in ${changelog}" >&2
  exit 1
fi
printf '%s\n' "${notes}"
