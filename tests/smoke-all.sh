#!/usr/bin/env bash
# The whole smoke test (tests/smoke.cjs) in four parts at the same time; fails if any part fails.
cd "$(dirname "$0")/.." || exit 1
node tests/crons.mjs || exit 1   # the Worker's timers start what they should
N=4; pids=()
for i in $(seq 0 $((N - 1))); do SMOKE_PART=$i/$N node tests/smoke.cjs & pids+=($!); done
bad=0; for p in "${pids[@]}"; do wait "$p" || bad=1; done
[ $bad = 0 ] && echo "All parts passed." || echo "Site test FAILED."
exit $bad
