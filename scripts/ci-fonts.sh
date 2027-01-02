#!/usr/bin/env bash
# Prints which fonts text falls back to. The image and the runner must print the same
# fallbacks. The image also lists two Type 1 families (Bitstream Charter, Courier 10 Pitch), which Chromium cannot use.
for f in sans-serif serif monospace system-ui sans-serif:lang=ja monospace:lang=ja; do echo "CI_FONT $f = $(fc-match "$f" family)"; done
echo "CI_FONT families = $(fc-list : family | sort -u | md5sum | cut -c1-8) $(fc-list : family | sort -u | wc -l)"
echo "CI_FONT list = $(fc-list : family | sort -u | cut -d, -f1 | paste -sd'|')"
echo "CI_FONT rules = $(ls "${CI_FONT_RULES:-/etc/fonts/conf.d}" | grep conf | paste -sd' ')"
