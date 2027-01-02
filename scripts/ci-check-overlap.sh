#!/usr/bin/env bash
# Both tasks run on the same existing runner. Video preparation is network/I/O
# bound and only writes runner-temp files and its own GITHUB_ENV entries.
# The other half of `npm run check` (check:worker) runs in the 'check' job.
# Preserve every npm check, the original five-minute preparation cap, and fail
# closed on either exit code. The actual render stays in its original later step.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
start=$SECONDS
# Keep video variables out of all earlier test steps, including the mocked encoder.
video_env="${RUNNER_TEMP:?}/keso-video-prepare.env"
video_log="$RUNNER_TEMP/keso-video-prepare.log"
: > "$video_env"
# apt can fail on writes to the runner log pipe during the concurrent check.
# Give preparation a regular file and print its diagnostics before checking status.
GITHUB_ENV="$video_env" timeout --kill-after=10s 300s bash scripts/race-video/prepare.sh > "$video_log" 2>&1 &
prep_pid=$!
trap 'kill "$prep_pid" 2>/dev/null || true' EXIT
if (cd services/valorant-results && npm run test:deploy && npm run test:budget); then check_status=0; else check_status=$?; fi
if wait "$prep_pid"; then prep_status=0; else prep_status=$?; fi
trap - EXIT
cat "$video_log"
printf 'CI_CHECK_OVERLAP check=%s prep=%s wall_seconds=%s\n' "$check_status" "$prep_status" "$((SECONDS-start))"
test "$check_status" -eq 0
test "$prep_status" -eq 0
