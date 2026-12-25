# The replays of the arms, seven processes at a time, and the clips' times. The rows go to out/runs/.
# usage: bash run.sh <arms> <schedules, comma> <tag=clip.mp4> ...
cd "$(dirname "$0")"; mkdir -p out/runs out/logs out/times
ARMS=$1; P=$2; shift 2
for x in "$@"; do node -e 'import("./common.mjs").then(({probe})=>require("fs").writeFileSync(`out/times/${process.argv[1]}.json`,JSON.stringify(probe(process.argv[2]).pts)))' "${x%%=*}" "${x#*=}" || exit 1; done
for x in "$@"; do for p in ${P//,/ }; do echo "$p ${x%%=*} $ARMS ${x#*=}"; done; done |
  xargs -P 7 -L 1 bash -c 'node a6-second-try.mjs "$@" 2> "out/logs/$2.$1.$3.log"; echo "exit $? $*"' run | tee out/logs/run.txt
echo "jobs $(wc -l < out/logs/run.txt), failed $(grep -vc '^exit 0' out/logs/run.txt)"
