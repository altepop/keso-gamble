#!/usr/bin/env bash
# Copy the machine's pictures and fonts next to the hall so that the Worker serves them itself.
set -euo pipefail
cd "$(dirname "$0")/../.."
from=pachinko/seikan/assets to=services/seikan-test/hall/machine/assets
mkdir -p "$to/fonts" "$to/../m"
find "$from" -maxdepth 1 -type f \( -name '*.webp' -o -name '*.png' -o -name '*.jpg' \) -exec cp -t "$to" {} +
cp "$from"/fonts/*.woff2 "$to/fonts/"
cp "$from"/m/*.webp "$to/../m/"
node -e "const z=require('zlib'),f=require('fs');f.writeFileSync(process.argv[2],z.brotliCompressSync(f.readFileSync(process.argv[1]),{params:{[z.constants.BROTLI_PARAM_QUALITY]:11,[z.constants.BROTLI_PARAM_LGWIN]:22}}))" pachinko/seikan/index.html "$to/../index.br"
# Every picture the page names directly must be in the bundle.
missing=0
while read -r name; do
  [[ -f "$to/$name" ]] || { echo "missing: $name"; missing=1; }
done < <(grep -oE 'assets/(fonts/)?[A-Za-z0-9_-]+\.(webp|png|jpg|woff2)' pachinko/seikan/index.html | sed 's#^assets/##' | sort -u)
echo "bundled $(find "$to" -type f | wc -l) files"
exit "$missing"
