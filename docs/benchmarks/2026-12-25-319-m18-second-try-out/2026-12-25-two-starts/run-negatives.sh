# The checks, seen to fire on a fault made on purpose and to pass without one. pinball-bench-table, D15.
# usage: bash run-negatives.sh  ->  out/negatives.txt
# 1. the harness's own fatal checks, on the faults a5-starts.mjs carries (TS_FAULT);
# 2. the row audit (c2-audit-rows.mjs) and two of the harness's refusals, on copies of the harness with one rule
#    broken (neg-make.mjs). The copies and their rows are removed at the end; a5-starts.mjs is never written.
HERE=D:/kalwalt-github/webarkit/_reports/2026-12-25-two-starts
V=${TS_WT:-D:/kalwalt-github/webarkit-wt/two-starts}/examples/videos
C=$V/pinball-bench-table.mp4
cd $HERE
keep='FATAL|Math.random in a seeded|second starts|VIOLATION|ALL ROWS'
trap 'rm -f neg-a5-*.mjs out/runs/neg-*' EXIT
{
  echo "a5-starts.mjs $(sha256sum < a5-starts.mjs | cut -c1-64) (the sweep's: $(cut -c1-64 out/a5-starts.sha256))"
  echo
  echo "##### 1. The harness's fatal checks, on its own faults"
  for f in s-acts s-second first-step random; do
    echo "== TS_FAULT=$f, seed 1 (a failure is expected)"
    TS_FAULT=$f node a5-starts.mjs D15 neg-$f 1 S,Z $C 2>&1 | grep -E "$keep" | sed -E 's/^ +//; s/^Error: //' | cut -c1-240
    echo "exit ${PIPESTATUS[0]}"
  done
  echo "== TS_FAULT=s-second, seed 2, where arm S is not compared with replayRun (a failure is expected)"
  TS_FAULT=s-second node a5-starts.mjs D15 neg-s-second-2 2 S,Z $C 2>&1 | grep -E "$keep" | sed -E 's/^ +//; s/^Error: //' | cut -c1-240
  echo "exit ${PIPESTATUS[0]}"
  echo "== no fault, every arm (success is expected)"
  node a5-starts.mjs D15 neg-none 1 S,Z,W,B,Z0,Zx,Wx,Sp $C 2>&1 | grep -E "$keep" | cut -c1-240
  echo "exit ${PIPESTATUS[0]}"
  echo
  echo "##### 2. Copies of the harness with one rule broken"
  for x in w20:S,W charge-kept:S,Z charge-unapplied:S,Z lock-prev:S,Z,W zx-cross:S,Zx sp-second:S,Sp; do
    f=${x%%:*}; arms=${x#*:}
    node neg-make.mjs $f
    echo "== $f, arms $arms: the harness"
    node neg-a5-$f.mjs D15 neg-$f 1 $arms $C 2>&1 | grep -E "$keep" | sed -E 's/^ +//; s/^Error: //' | cut -c1-240
    echo "exit ${PIPESTATUS[0]}"
  done
  echo
  echo "##### 3. The row audit on those runs (a violation is expected in each faulty one that left a summary; none in neg-none)"
  for t in neg-none neg-w20 neg-charge-kept neg-charge-unapplied neg-lock-prev neg-zx-cross neg-sp-second; do
    echo "== $t"
    if ls out/runs/$t.*.summary.json > /dev/null 2>&1; then node c2-audit-rows.mjs --tags $t 2>&1 | grep -E "$keep|summaries" | cut -c1-300; echo "exit ${PIPESTATUS[0]}"; else echo "no summary: the harness stopped the run"; fi
  done
  echo
  echo "##### 4. The row audit, one rule broken at a time in memory"
  node c2-audit-rows.mjs --mutations 2>&1 | cut -c1-240
  echo "exit ${PIPESTATUS[0]}"
  echo
  echo "a5-starts.mjs after the negatives $(sha256sum < a5-starts.mjs | cut -c1-64)"
} > out/negatives.txt
cat out/negatives.txt
