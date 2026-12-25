# The desktop's times, one process at a time and nothing else running: arm B, every frame, seed 1, the eight clips.
# usage: bash run-timing.sh  ->  out/timing/timing-<clip>.every.{S,B}.s1.json, out/timing/same-rows.txt
# The rows of this pass are the sweep's own (the tracker's times are not in a row): their hashes are compared, then
# the rows are removed.
HERE=D:/kalwalt-github/webarkit/_reports/2026-12-25-two-starts
V=${TS_WT:-D:/kalwalt-github/webarkit-wt/two-starts}/examples/videos
M=D:/kalwalt-github/media-originals/tab9-2026-12-24
cd $HERE; mkdir -p out/timing out/logs
: > out/timing/same-rows.txt
for c in pinball-bench=$V/pinball-bench.mp4 pinball-bench-table=$V/pinball-bench-table.mp4 pinball-fast=$V/pinball-fast.mp4 pinball-fast-locked=$V/pinball-fast-locked.mp4 pinball-distance=$V/pinball-distance.mp4 pinball-edge=$V/pinball-edge.mp4 exit=$M/exit.mp4 exit-board=$M/exit-board.mp4; do
  t=${c%%=*}
  TS_TIMING=1 node a5-starts.mjs every timing-$t 1 S,B ${c#*=} 2> out/logs/timing-$t.log || echo "FAILED $t" >> out/timing/same-rows.txt
  for a in S B; do
    x=$(sha256sum < out/runs/timing-$t.every.$a.s1.frames.jsonl | cut -c1-64); y=$(sha256sum < out/runs/$t.every.$a.s1.frames.jsonl | cut -c1-64)
    echo "$t every $a seed 1: the timing pass's rows $( [ "$x" = "$y" ] && echo EQUAL || echo DIFFERENT ) to the sweep's (${x:0:16})" >> out/timing/same-rows.txt
  done
  rm -f out/runs/timing-$t.*
done
cat out/timing/same-rows.txt
