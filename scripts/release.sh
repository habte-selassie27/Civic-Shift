#!/usr/bin/env bash
# One-command release: check, upload a new version, install it to the subreddit.
#
#   npm run release
#
# Reddit sometimes rejects an upload with a misleading "You must be logged in"
# error, and a failed attempt can use up its version number. So this script
# picks the next number itself, retries with the following number on failure,
# and remembers the last good version in scripts/last-version.txt.
set -uo pipefail

SUBREDDIT="r/CivicShiftDaily"
APP="civic-shift"
TRIES=5
cd "$(dirname "$0")/.."
VERSION_FILE="scripts/last-version.txt"

echo "▶ Checking the code (types, lint, tests)…"
npm run --silent typecheck && npm run --silent lint && npx vitest run --silent >/dev/null || {
  echo "✖ Checks failed: nothing was uploaded."; exit 1; }

last=$(cat "$VERSION_FILE" 2>/dev/null || echo "0.0.0")
IFS=. read -r major minor patch <<<"$last"

uploaded=""
for ((i = 1; i <= TRIES; i++)); do
  patch=$((patch + 1))
  version="$major.$minor.$patch"
  echo "▶ Uploading version $version (attempt $i of $TRIES)…"
  log=$(mktemp)
  # Uploads run without a terminal on stdin: in practice they fail far less
  # often that way than from an interactive shell.
  npx devvit upload --version "$version" </dev/null 2>&1 | tee "$log"
  if grep -q "developers.reddit.com/apps" "$log"; then
    uploaded="$version"; rm -f "$log"; break
  fi
  rm -f "$log"
  echo "… Reddit refused $version, trying the next number."
done

if [[ -z "$uploaded" ]]; then
  echo "✖ Upload failed $TRIES times. Wait a few minutes and run 'npm run release' again."
  exit 1
fi
echo "$uploaded" > "$VERSION_FILE"

echo "▶ Installing $APP@$uploaded to $SUBREDDIT…"
npx devvit install "$SUBREDDIT" "$APP@$uploaded" || {
  echo "✖ Install failed. Retry with: npx devvit install $SUBREDDIT $APP@$uploaded"; exit 1; }

echo "✔ Version $uploaded is live in $SUBREDDIT. Close and reopen the post to see it."
