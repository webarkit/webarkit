# The checks seen to fire on an arm broken on purpose: copies of a6-second-try.mjs with one rule broken, on
# pinball-fast, T, starts 0 and 1. The no-fault copy must hold at least one kept and one refused second try there,
# or the faults could not act; each fault must be stopped by the harness or reported by the audit.
# The copies and their rows are removed at the end; the original is never written.
# usage: bash negatives.sh  ->  out/negatives.txt
cd "$(dirname "$0")"; mkdir -p out/runs
C=${ST_WT:-D:/kalwalt-github/webarkit-wt/second-try}/examples/videos/pinball-fast.mp4
trap 'rm -f neg-*.mjs out/runs/neg-*' EXIT
export ST_STARTS=0,1
before=$(sha256sum < a6-second-try.mjs)
cat > neg-make.mjs <<'M'
import { readFileSync, writeFileSync } from "node:fs";
const F = {
    // A kept second try leaves the lock's previous pose where it was.
    "lock-prev": ["this.lock = { previous: lock.current, current: r2.H };", "this.lock = { previous: lock.previous, current: r2.H };"],
    // The row says a second try was charged; the schedule does not move.
    "charge-unapplied": ["charged * STEP_MS +", "0 * charged * STEP_MS +"],
    // Z tries again on accepted steps with 20 inliers or fewer too.
    "tries-more": ['arm === "Z" && held && !r1.ok', 'arm === "Z" && held && (!r1.ok || r1.stats.inliers <= 20)'],
    // Z reads the global Math.random.
    random: ["            ev.r2 = r2;\n", "            ev.r2 = r2;\n            Math.random();\n"],
    // S runs Z's second try.
    "s-acts": ['arm === "Z" && held && !r1.ok', "held && !r1.ok"],
};
const n = process.argv[2];
let s = readFileSync("a6-second-try.mjs", "utf8");
if (n !== "none") {
    const [a, b] = F[n];
    if (s.split(a).length !== 2) throw new Error("the text to break is not there once");
    s = s.replace(a, () => b);
}
writeFileSync(`neg-${n}.mjs`, s);
M
one() {
  node neg-make.mjs $1 && node neg-$1.mjs T neg-$1 S,Z $C > out/runs/neg-$1.log 2>&1; h=$?
  { echo "== $1: the harness exits $h"; grep -hoE '(FATAL|[^ ]+ [SZ] k[0-9]: the rows diverged).*' out/runs/neg-$1.log | head -1
    a=-; if ls out/runs/neg-$1.*.summary.json > /dev/null 2>&1; then node c2-audit.mjs neg-$1 > out/runs/neg-$1.aud 2>&1; a=$?; cut -c1-200 out/runs/neg-$1.aud; echo "the audit exits $a"; else echo "no summary: the harness stopped the run"; fi
    if [ $1 = none ]; then
      t=$(grep -oE 'second tries [0-9]+, kept [0-9]+' out/runs/neg-none.aud | grep -oE '[0-9]+' | tr '\n' ' '); set -- $1 $t
      if [ $h = 0 ] && [ $a = 0 ] && [ "$3" -ge 1 ] && [ "$2" -gt "$3" ]; then echo "AS EXPECTED: clean, with kept and refused second tries"; else echo "NOT AS EXPECTED"; fi
    elif [ $h != 0 ] || { [ $a != - ] && [ $a != 0 ]; }; then echo "AS EXPECTED: caught"; else echo "NOT AS EXPECTED: the fault passed"; fi; } > out/runs/neg-$1.res
}
ALL="none lock-prev charge-unapplied tries-more random s-acts"
for x in $ALL; do one $x & done; wait
{ for x in $ALL; do cat out/runs/neg-$x.res; echo; done
  [ "$before" = "$(sha256sum < a6-second-try.mjs)" ] && echo "a6-second-try.mjs unchanged: $before"; } > out/negatives.txt
n=$(grep -c '^AS EXPECTED' out/negatives.txt); echo "$n of 6 as expected" | tee -a out/negatives.txt
cat out/negatives.txt; [ "$n" = 6 ]
