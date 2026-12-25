# Every replay of the check, seven processes at a time. usage: bash run-all.sh [jobs-file]
# A job is: <env> <schedule> <tag> <seeds> <arms> <clip>. Each (tag, schedule, seed) is in one job only, so no
# two processes write the same rows. The jobs are listed clip after clip in turn, so that the long clips do not
# all decode at once. The desktop timing is not here: run-timing.sh, one process at a time.
HERE=D:/kalwalt-github/webarkit/_reports/2026-12-25-two-starts
V=${TS_WT:-D:/kalwalt-github/webarkit-wt/two-starts}/examples/videos
M=D:/kalwalt-github/media-originals/tab9-2026-12-24
cd $HERE; mkdir -p out/runs out/logs
MAIN="exit=$M/exit.mp4 pinball-distance=$V/pinball-distance.mp4 pinball-edge=$V/pinball-edge.mp4 pinball-fast-locked=$V/pinball-fast-locked.mp4 pinball-fast=$V/pinball-fast.mp4 exit-board=$M/exit-board.mp4 pinball-bench=$V/pinball-bench.mp4 pinball-bench-table=$V/pinball-bench-table.mp4"
QUIET="pinball-tilt-sweep=$V/pinball-tilt-sweep.mp4 pinball-tilt-mid=$V/pinball-tilt-mid.mp4 pinball-tilt-cross=$V/pinball-tilt-cross.mp4 pinball-static=$V/pinball-static.mp4"
jobs() {
  # every frame, seed 1, the four arms; on the eight clips arm S also runs both starts on the mirrored frames
  for c in $MAIN; do echo "TS_OBSERVE=mirror every ${c%%=*} 1 S,Z,W,B ${c#*=}"; done
  # seed 1 on the device schedules: every arm, B and (on D15) Z0 included
  for c in $MAIN; do echo "TS_NONE=1 D15 ${c%%=*} 1 S,Z,W,Zx,Wx,Sp,B,Z0 ${c#*=}"; done
  for c in $MAIN; do echo "TS_NONE=1 D25 ${c%%=*} 1 S,Z,W,Zx,Wx,Sp,B ${c#*=}"; done
  for s in 2,3 4,5 6,7 8; do for p in D15 D25; do for c in $MAIN; do echo "TS_NONE=1 $p ${c%%=*} $s S,Z,W,Zx,Wx,Sp ${c#*=}"; done; done; done
  # the quiet clips, seed 1 only
  for c in $QUIET; do echo "TS_NONE=1 every ${c%%=*} 1 S,Z,W,B ${c#*=}"; done
  for p in D15 D25; do for c in $QUIET; do echo "TS_NONE=1 $p ${c%%=*} 1 S,Z,W,Zx,Wx,Sp,B ${c#*=}"; done; done
  # beside: the table clip with the repository's own acquisition, 41.0 ms
  for p in D15 D25; do for s in 1,2,3,4 5,6,7,8; do echo "TS_ACQUIRE_MS=41 $p pinball-bench-table@41 $s S,Z,W,Zx,Wx $V/pinball-bench-table.mp4"; done; done
}
if [ -n "$1" ]; then cat "$1"; else jobs; fi | tee out/jobs.txt | xargs -P ${P:-7} -L 1 bash -c 'env "$1" node a5-starts.mjs "$2" "$3" "$4" "$5" "$6" 2> "out/logs/$3.$2.s$4.log"; echo "exit $? $*"' run > out/run-all.txt
echo "jobs: $(wc -l < out/jobs.txt); failed: $(grep -vc '^exit 0' out/run-all.txt)"
