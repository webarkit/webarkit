export AR2_WT=D:/kalwalt-github/webarkit-wt/tablet-pace; cd /d/kalwalt-github/webarkit-wt/tablet-pace
{ for s in 2,3 4,5 6,7 8; do echo "every exit $s D:/kalwalt-github/media-originals/tab9-2026-12-24/exit.mp4"; done
  for p in D15 D25 D25x2; do for s in 1,2 3,4 5,6 7,8; do echo "$p exit $s D:/kalwalt-github/media-originals/tab9-2026-12-24/exit.mp4"; done; done
  for s in 2,3,4,5 6,7,8; do echo "every exit-board $s D:/kalwalt-github/media-originals/tab9-2026-12-24/exit-board.mp4"; done
  for p in D15 D25 D25x2; do for s in 1,2,3,4 5,6,7,8; do echo "$p exit-board $s D:/kalwalt-github/media-originals/tab9-2026-12-24/exit-board.mp4"; done; done
  for p in every D15 D25; do for s in 1,2,3,4 5,6,7,8; do echo "$p pinball-bench $s D:/kalwalt-github/webarkit-wt/tablet-pace/examples/videos/pinball-bench.mp4"; done; done
} | xargs -P 6 -L 1 bash -c 'node D:/kalwalt-github/webarkit/_reports/2026-12-24-316-tablet-pace/a4-pace.mjs "$@" 2> D:/kalwalt-github/webarkit/_reports/2026-12-24-316-tablet-pace/out/runs/$2.$1.s$3.log; echo "exit $? $*"' run > D:/kalwalt-github/webarkit/_reports/2026-12-24-316-tablet-pace/out/run-all.txt
# (positional: $1 schedule, $2 clip, $3 seeds)
grep -vc '^exit 0' D:/kalwalt-github/webarkit/_reports/2026-12-24-316-tablet-pace/out/run-all.txt; wc -l D:/kalwalt-github/webarkit/_reports/2026-12-24-316-tablet-pace/out/run-all.txt
