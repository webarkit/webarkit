#!/bin/sh
# Every saved reading of M18's tablet session (#321), made again from the committed files and compared with the
# saved one. No tablet, no clip and no tracker: it reads exports.
#
#     sh docs/benchmarks/2026-12-29-321-m18-tablet-session-out/again.sh <a folder that does not exist yet>
#
# It needs a POSIX shell, Node from .nvmrc, and `npm ci && npm run build`. The scripts are committed byte for byte as
# they ran, with the paths of the machine they ran on, so they are copied to the work folder with those paths replaced.
# It ends with 0 only if every output is there and the same. The proof and cost scripts of option-320/ are not run
# here: they run the tracker on clips that are not in the repository.
set -u
[ $# -eq 1 ] || { echo "usage: again.sh <work folder>"; exit 2; }
[ -e "$1" ] && { echo "$1 is there already"; exit 2; }
# `pwd -W` is Git Bash's, and gives node a path it can open; elsewhere it is plain `pwd`.
here() { pwd -W 2>/dev/null || pwd; }
OUT=$(cd "$(dirname "$0")" && here) || exit 2
ROOT=$(cd "$OUT/../../.." && here) || exit 2
mkdir -p "$1" && cd "$1" || exit 2
WORK=$(here)
mkdir recount poses pace trial-cause reading made || exit 2

# The old paths become marks first. One that is left would read the machine's own copy, and the comparison would then
# prove nothing, so it stops the script before the marks become this checkout's paths.
moved() { # <file of the evidence folder> <the copy>
    sed -e "s|D:/kalwalt-github/webarkit-wt/m18-serve/|@ROOT@/|g" \
        -e "s|D:/kalwalt-github/webarkit-wt/321-tablet-plan/|@ROOT@/|g" \
        -e "s|D:/kalwalt-github/m18-sessione/|@OUT@/session/|g" \
        -e "s|D:/kalwalt-github/m18-sessione-copia/handfar/|@OUT@/session/|g" \
        -e "s|D:/kalwalt-github/webarkit/_reports/2026-12-28-321-session/riconteggio/|@WORK@/recount/|g" \
        -e "s|D:/kalwalt-github/webarkit/_reports/2026-12-27-321-plan/|@OUT@/static-2026-12-27/|g" \
        -e 's|"lettura/|"reading/|g' -e 's|"riconteggio/|"recount/|g' "$OUT/$1" > "$2.marked"
    if grep "D:/kalwalt-github" "$2.marked"; then echo "a path of $1 was not replaced"; exit 2; fi
    sed -e "s|@ROOT@|$ROOT|g" -e "s|@OUT@|$OUT|g" -e "s|@WORK@|$WORK|g" "$2.marked" > "$2" && rm "$2.marked"
}
for f in calcola inventario regola scrivi verifica confronto; do moved recount/$f.mjs recount/$f.mjs; done
for f in wrong-poses wrong-frames wrong-detections list-detections; do moved poses/$f.mjs poses/$f.mjs; done
for f in pace pace-session; do moved pace/$f.mjs pace/$f.mjs; done
moved static-2026-12-27/trial-cause/read.mjs trial-cause/read.mjs
cp -r "$OUT/recount/dati" recount/ && cp "$OUT/reading/session.txt" reading/ || exit 2

# The saved outputs name the machine's paths in two lists only, as the clip each picture is drawn from.
paths() { sed -e "s|$ROOT/|<root>/|g" -e "s|D:/kalwalt-github/webarkit-wt/m18-serve/|<root>/|g" "$1"; }
analysis() { node "$ROOT/docs/benchmarks/2026-12-27-321-analysis.mjs" --manifest "$OUT/session/provenance.json" --dir "$OUT/session/counted" "$@"; }

analysis --checks-only counted > made/checks-counted.txt &
analysis --session > made/session.txt &
for c in table wall handfar; do analysis --block $c > made/block-$c.txt & done
wait
(node recount/scrivi.mjs && node recount/confronto.mjs > made/confronto.txt) &
node recount/verifica.mjs > made/verifica.txt &
node poses/wrong-poses.mjs "$OUT/session/counted" made/lista.json > made/lista.txt &
node poses/wrong-frames.mjs "$OUT/session/counted" made/lista-frames.json > made/frames.txt &
wait
node poses/wrong-detections.mjs > made/detection-sbagliate.txt &
node poses/list-detections.mjs > made/detection-elenco.txt &
node pace/pace.mjs "$OUT/static-2026-12-29/trial" > made/pace-statico.txt &
node pace/pace-session.mjs > made/pace-sessione.txt &
node trial-cause/read.mjs > made/read.txt &
wait

same=0
bad=0
check() { # <made> <saved>
    if [ -s "$1" ] && [ -s "$OUT/$2" ] && [ "$(paths "$1" | sha256sum)" = "$(paths "$OUT/$2" | sha256sum)" ]; then
        same=$((same + 1)); echo "same       $2"
    else
        bad=$((bad + 1)); echo "DIFFERENT  $2 (made: $WORK/$1)"
    fi
}
for f in checks-counted session block-table block-wall block-handfar; do check made/$f.txt reading/$f.txt; done
check recount/risultato.json recount/risultato.json
check recount/risultato.md recount/risultato.md
check made/confronto.txt recount/confronto.txt
check made/verifica.txt recount/verifica.txt
for f in lista.txt lista.json lista-frames.json frames.txt detection-sbagliate.txt detection-elenco.txt; do check made/$f poses/$f; done
for f in pace-statico pace-sessione; do check made/$f.txt pace/$f.txt; done
check made/read.txt static-2026-12-27/trial-cause/read.txt
echo "$same the same, $bad different"
[ "$bad" -eq 0 ] && [ "$same" -eq 18 ]
