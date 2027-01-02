#!/usr/bin/env bash
# Chromium browser checks run on the runner itself: the pinned browser and the fonts of the Playwright image come from
# a small cache instead of pulling the whole image. Without a usable cache the full installation runs, as the image does.
set -euo pipefail
fonts="$HOME/.fonts/playwright" shells="$HOME/.cache/ms-playwright"
# The runner has many more fonts than the image. Only the image's fonts are offered, so text keeps the same widths.
mkdir -p "$fonts"
export FONTCONFIG_FILE="$HOME/.fonts/playwright.conf"
cat > "$FONTCONFIG_FILE" <<XML
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig><dir>$fonts</dir><cachedir>$HOME/.cache/fontconfig-playwright</cachedir><include ignore_missing="yes">$fonts/conf.d</include></fontconfig>
XML
ready(){ node -e 'const {chromium}=require("playwright");(async()=>{const b=await chromium.launch();await b.close();})().catch(e=>{console.error(e.message);process.exit(1);});' && fc-list "$1" | grep -q IPA; }
fc-cache -f
if test -s "$fonts/.complete" && ready :lang=ja; then echo 'CI_CHROMIUM cached'; else
 if [ -f /etc/apt/apt-mirrors.txt ]; then printf '%s\n' 'https://archive.ubuntu.com/ubuntu/' | sudo tee /etc/apt/apt-mirrors.txt >/dev/null; fi
 printf '%s\n' 'Acquire::http::Timeout "20";' 'Acquire::https::Timeout "20";' 'Acquire::Retries "2";' | sudo tee /etc/apt/apt.conf.d/80-playwright-downloads >/dev/null
 npx playwright install --with-deps --only-shell chromium
 # The fonts that the Playwright image has; without them Japanese text would be measured with other widths.
 for p in fonts-ipafont-gothic fonts-wqy-zenhei fonts-noto-color-emoji fonts-liberation fonts-freefont-ttf fonts-unifont fonts-tlwg-loma-otf; do
  dpkg -L "$p" | grep -E '\.(ttf|ttc|otf)$' | xargs -r -I{} cp -L {} "$fonts/"
 done
 rm -rf "$fonts/conf.d"; cp -rL /etc/fonts/conf.d "$fonts/conf.d"
 fc-cache -f
 ready :lang=ja
 date > "$fonts/.complete"
 echo 'CI_CHROMIUM installed'
fi
# The runner has its own newer Chromium, which some checks prefer when it exists. Only the pinned one is used here.
sudo rm -f /usr/bin/chromium /usr/bin/chromium-browser
shell="$(find "$shells" -type f \( -name chrome-headless-shell -o -name headless_shell \) | head -1)"
test -x "$shell"
printf '%s\n' "CHROMIUM_PATH=$shell" "FONTCONFIG_FILE=$FONTCONFIG_FILE" >> "$GITHUB_ENV"
CI_FONT_RULES="$fonts/conf.d" bash scripts/ci-fonts.sh
"$shell" --version
