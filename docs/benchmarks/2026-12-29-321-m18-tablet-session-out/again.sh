#!/bin/sh
# Every saved reading of M18's tablet session (#321), made again from the committed files and compared with the
# saved one. No tablet, no clip and no tracker: it reads exports.
#
#     sh docs/benchmarks/2026-12-29-321-m18-tablet-session-out/again.sh ../m18-again
#
# The argument is the folder it works in, and it must not exist yet. It needs a POSIX shell with sed, grep and cmp,
# Node from .nvmrc, and `npm ci && npm run build`. The scripts are committed byte for byte as they ran, with the paths
# of the machine they ran on, so they are copied to the work folder with those paths replaced.
# It ends with 0 only if every command ended with 0 and every output is there, was compared, and is the same. The
# proof and cost scripts of option-320/ are not run here: they run the tracker on clips that are not in the repository.
set -u
[ $# -eq 1 ] && [ -n "$1" ] || { echo "usage: again.sh <work folder, which must not exist yet>"; exit 2; }
[ -e "$1" ] && { echo "$1 is there already"; exit 2; }
# sed gives these characters a meaning of their own: a path with one would be written, or looked for, as another path.
plain() { # <what> <path>
    case $2 in
    *'&'* | *'|'* | *'\'* | *'['* | *'*'*)
        printf '%s has a character that sed reads as something else, one of & | \\ [ *: %s\n' "$1" "$2"
        exit 2
        ;;
    esac
}
# `pwd -W` is Git Bash's, and gives node a path it can open; elsewhere it is plain `pwd`.
here() { pwd -W 2>/dev/null || pwd; }
OUT=$(cd "$(dirname "$0")" && here) || exit 2
ROOT=$(cd "$OUT/../../.." && here) || exit 2
plain "the repository's path" "$OUT"
plain "the work folder's path" "$1"
case $1 in /* | ?:/*) ;; *) plain "the work folder's path" "$(here)/$1" ;; esac
mkdir -p "$1" && cd "$1" || exit 2
WORK=$(here) || exit 2
plain "the work folder's path" "$WORK"
mkdir recount poses pace trial-cause reading made compared || exit 2

# The old paths become marks first. One that is left would read the machine's own copy, and the comparison would then
# prove nothing, so it stops the script before the marks become this checkout's paths.
moved() { # <file of the evidence folder> <the copy>
    sed -e "s|D:/kalwalt-github/webarkit-wt/m18-serve/|@ROOT@/|g" \
        -e "s|D:/kalwalt-github/webarkit-wt/321-tablet-plan/|@ROOT@/|g" \
        -e "s|D:/kalwalt-github/m18-sessione/|@OUT@/session/|g" \
        -e "s|D:/kalwalt-github/m18-sessione-copia/handfar/|@OUT@/session/|g" \
        -e "s|D:/kalwalt-github/webarkit/_reports/2026-12-28-321-session/riconteggio/|@WORK@/recount/|g" \
        -e "s|D:/kalwalt-github/webarkit/_reports/2026-12-27-321-plan/|@OUT@/static-2026-12-27/|g" \
        -e 's|"lettura/|"reading/|g' -e 's|"riconteggio/|"recount/|g' "$OUT/$1" > "$2.marked" || { echo "$1 was not copied"; exit 2; }
    grep "D:/kalwalt-github" "$2.marked"
    case $? in
    0) echo "a path of $1 was not replaced"; exit 2 ;;
    1) ;;
    *) echo "the paths of $1 were not checked"; exit 2 ;;
    esac
    sed -e "s|@ROOT@|$ROOT|g" -e "s|@OUT@|$OUT|g" -e "s|@WORK@|$WORK|g" "$2.marked" > "$2" || { echo "$1 was not copied"; exit 2; }
    rm "$2.marked"
}
for f in calcola inventario regola scrivi verifica confronto; do moved recount/$f.mjs recount/$f.mjs; done
for f in wrong-poses wrong-frames wrong-detections list-detections; do moved poses/$f.mjs poses/$f.mjs; done
for f in pace pace-session; do moved pace/$f.mjs pace/$f.mjs; done
moved static-2026-12-27/trial-cause/read.mjs trial-cause/read.mjs
cp -r "$OUT/recount/dati" recount/ && cp "$OUT/reading/session.txt" reading/ || exit 2

# The commands run side by side, and the exit status of each one is read.
running=""
failed=0
start() { # <output> <command...>
    to=$1
    shift
    "$@" > "$to" &
    running="$running $!:$to"
}
finish() {
    for r in $running; do
        wait "${r%%:*}"
        status=$?
        [ "$status" -eq 0 ] || { failed=$((failed + 1)); echo "FAILED     the command that makes ${r#*:}, exit $status"; }
    done
    running=""
}
analysis() { node "$ROOT/docs/benchmarks/2026-12-27-321-analysis.mjs" --manifest "$OUT/session/provenance.json" --dir "$OUT/session/counted" "$@"; }
recount() { node recount/scrivi.mjs >&2 && node recount/confronto.mjs; }

start made/checks-counted.txt analysis --checks-only counted
start made/session.txt analysis --session
for c in table wall handfar; do start made/block-$c.txt analysis --block $c; done
finish
start made/confronto.txt recount
start made/verifica.txt node recount/verifica.mjs
start made/lista.txt node poses/wrong-poses.mjs "$OUT/session/counted" made/lista.json
start made/frames.txt node poses/wrong-frames.mjs "$OUT/session/counted" made/lista-frames.json
finish
start made/detection-sbagliate.txt node poses/wrong-detections.mjs
start made/detection-elenco.txt node poses/list-detections.mjs
start made/pace-statico.txt node pace/pace.mjs "$OUT/static-2026-12-29/trial"
start made/pace-sessione.txt node pace/pace-session.mjs
start made/read.txt node trial-cause/read.mjs
finish

# The saved outputs name the machine's paths in two lists only, as the clip each picture is drawn from.
paths() { sed -e "s|$ROOT/|<root>/|g" -e "s|D:/kalwalt-github/webarkit-wt/m18-serve/|<root>/|g" "$1"; }
same=0
bad=0
unread=0
check() { # <made> <saved>
    n=compared/$((same + bad + unread + 1))
    if paths "$1" > $n.made && paths "$OUT/$2" > $n.saved && [ -s $n.made ] && [ -s $n.saved ]; then
        cmp $n.made $n.saved
        case $? in
        0) same=$((same + 1)); echo "same       $2"; return ;;
        1) bad=$((bad + 1)); echo "DIFFERENT  $2 (made: $WORK/$1)"; return ;;
        esac
    fi
    unread=$((unread + 1))
    echo "NOT READ   $2 (made: $WORK/$1): the two could not be compared"
}
for f in checks-counted session block-table block-wall block-handfar; do check made/$f.txt reading/$f.txt; done
check recount/risultato.json recount/risultato.json
check recount/risultato.md recount/risultato.md
check made/confronto.txt recount/confronto.txt
check made/verifica.txt recount/verifica.txt
for f in lista.txt lista.json lista-frames.json frames.txt detection-sbagliate.txt detection-elenco.txt; do check made/$f poses/$f; done
for f in pace-statico pace-sessione; do check made/$f.txt pace/$f.txt; done
check made/read.txt static-2026-12-27/trial-cause/read.txt
[ "$unread" -eq 0 ] || echo "not compared: $unread"
[ "$failed" -eq 0 ] || echo "commands that failed: $failed"
echo "$same the same, $bad different"
[ "$same" -eq 18 ] && [ "$bad" -eq 0 ] && [ "$unread" -eq 0 ] && [ "$failed" -eq 0 ]
