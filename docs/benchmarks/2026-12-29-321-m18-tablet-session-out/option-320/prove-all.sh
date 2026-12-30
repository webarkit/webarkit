#!/bin/sh
# All of the second check: three clips, T and F, starts 1 to 8, S and Z. Six processes, staggered for memory.
# usage: ST_LABEL=<label> sh prove-all.sh
cd "$(dirname "$0")" || exit 2
L=${ST_LABEL:-option}
rm -f "logs/prove-$L".*.log
for p in F T; do for t in dim near far; do
  node prove.mjs $p hand-$t D:/kalwalt-github/media-originals/tab9-2026-12-25/hand-$t.mp4 > "logs/prove-$L.$t.$p.log" 2>&1 &
  sleep 7
done; done
wait
grep -h -E "^hand-|DIFFERS|Error" "logs/prove-$L".*.log
