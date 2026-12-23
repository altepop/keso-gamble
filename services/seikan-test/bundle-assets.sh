#!/usr/bin/env bash
# Copy the machine's pictures and fonts next to the hall so that the Worker serves them itself.
set -euo pipefail
cd "$(dirname "$0")/../.."
from=pachinko/seikan/assets to=services/seikan-test/hall/machine/assets
mkdir -p "$to/fonts"
find "$from" -maxdepth 1 -type f \( -name '*.webp' -o -name '*.png' -o -name '*.jpg' \) -exec cp -t "$to" {} +
cp "$from"/fonts/*.woff2 "$to/fonts/"
# Every picture the page names directly must be in the bundle.
missing=0
while read -r name; do
  [[ -f "$to/$name" ]] || { echo "missing: $name"; missing=1; }
done < <(grep -oE 'assets/(fonts/)?[A-Za-z0-9_-]+\.(webp|png|jpg|woff2)' pachinko/seikan/index.html | sed 's#^assets/##' | sort -u)
echo "bundled $(find "$to" -type f | wc -l) files"
exit "$missing"
