#!/usr/bin/env bash
# Prints which fonts text falls back to. The image and the runner must print the same lines.
for f in sans-serif serif monospace system-ui sans-serif:lang=ja monospace:lang=ja; do echo "CI_FONT $f = $(fc-match "$f" family)"; done
echo "CI_FONT families = $(fc-list : family | sort -u | md5sum | cut -c1-8) $(fc-list : family | sort -u | wc -l)"
