// recount-b-check2.mjs — a second pass over the same rows, written apart from
// recount-b.mjs, to catch a slip of plumbing in it. It is the same reader's
// second count, not a third party's: it shares the reading of the definitions.
//
// What it does differently, on purpose:
//   - the grid is built from the target's size, in the other loop order;
//   - the scale is sqrt(|det(M)| / |w|^3), not the partial derivatives;
//   - far is tested as e >= (5/0.45)·scale, not e/scale >= 5/0.45;
//   - the counted loops are taken from k (frames a loop <= k < 5 × frames a loop), not from `loop`;
//   - across the loop is recomputed from prev and cur, not read from `cross`;
//   - large is tested with the first condition in target px, as 00-fissato.md writes it;
//   - the safety part is rebuilt from recount-b.json's own `runs` and `mirror`.
//
// Usage:
//   node --max-old-space-size=8192 recount-b-check2.mjs            compare every run with recount-b.json
//   node recount-b-check2.mjs --list <tag> <sched> <arm> <seed>    list one run's far (and, on exit-board, undecided) steps

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const OUT = path.join(ROOT, "out");
const REFERENCE = path.resolve(ROOT, "..", "2026-12-24-316-exit-reading", "out", "s3-reference.json");

const FRAMES = {
    "pinball-bench": 298,
    "pinball-bench-table": 267,
    "pinball-fast": 898,
    "pinball-fast-locked": 905,
    "pinball-distance": 1486,
    "pinball-edge": 1136,
    exit: 2118,
    "exit-board": 490,
    "pinball-static": 363,
    "pinball-tilt-cross": 417,
    "pinball-tilt-mid": 657,
    "pinball-tilt-sweep": 868,
};
const QUIET = ["pinball-static", "pinball-tilt-cross", "pinball-tilt-mid", "pinball-tilt-sweep"];
const TARGET = [512, 640];
const LIMIT = 5 / 0.45;

const points = [];
for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) points.push([(TARGET[0] / 8) * (i + 0.5) - 0.5, (TARGET[1] / 8) * (j + 0.5) - 0.5]);
const centre = [(TARGET[0] - 1) / 2, (TARGET[1] - 1) / 2];

function image(H, p) {
    const X = H[0] * p[0] + H[1] * p[1] + H[2];
    const Y = H[3] * p[0] + H[4] * p[1] + H[5];
    const W = H[6] * p[0] + H[7] * p[1] + H[8];
    return [X / W, Y / W];
}
function rms(H, M) {
    let total = 0;
    for (const p of points) {
        const a = image(H, p);
        const b = image(M, p);
        total += Math.hypot(a[0] - b[0], a[1] - b[1]) ** 2;
    }
    return Math.sqrt(total / points.length);
}
function det3(H) {
    return H[0] * (H[4] * H[8] - H[5] * H[7]) - H[1] * (H[3] * H[8] - H[5] * H[6]) + H[2] * (H[3] * H[7] - H[4] * H[6]);
}
function scaleOf(M) {
    const w = M[6] * centre[0] + M[7] * centre[1] + M[8];
    return Math.sqrt(Math.abs(det3(M)) / Math.abs(w * w * w));
}

const cache = new Map();
function estimates(clip) {
    if (!cache.has(clip)) cache.set(clip, JSON.parse(fs.readFileSync(path.join(OUT, "sift", `${clip}.json`), "utf8")).frames);
    return cache.get(clip);
}
let referenceFrames = null;
function reference() {
    if (!referenceFrames) referenceFrames = JSON.parse(fs.readFileSync(REFERENCE, "utf8")).frames;
    return referenceFrames;
}

function* rowsOf(tag, sched, arm, seed) {
    const text = fs.readFileSync(path.join(OUT, "runs", `${tag}.${sched}.${arm}.s${seed}.frames.jsonl`), "utf8");
    for (const line of text.split("\n")) if (line) yield JSON.parse(line);
}

function recount(tag, sched, arm, seed, listing) {
    const clip = tag.split("@")[0];
    const F = FRAMES[clip];
    const est = estimates(clip);
    const board = clip === "exit-board";
    const out = { accepted: 0, farSteps: 0, farFrames: new Set(), farStepsNotCross: 0, unjudgedSteps: 0, board: board ? { accepted: 0, large: 0, undecided: 0, maxTargetPx: null } : null };
    for (const r of rowsOf(tag, sched, arm, seed)) {
        if (r.k < F || r.k >= 5 * F) continue;
        if (r.state !== "TRACK") continue;
        out.accepted++;
        const first = Math.floor(r.k / F) * F;
        const across = (r.prev !== null && r.prev < first) || (r.cur !== null && r.cur < first);
        const frame = r.k - first;
        const M = est[frame].H;
        let eT = null;
        let far = false;
        if (M === null) out.unjudgedSteps++;
        else {
            const e = rms(r.Ht, M);
            const s = scaleOf(M);
            eT = e / s;
            far = e >= LIMIT * s;
            if (far) {
                out.farSteps++;
                out.farFrames.add(frame);
                if (!across) out.farStepsNotCross++;
            }
        }
        let note = "";
        if (board) {
            const ref = reference()[frame];
            const e = rms(r.Ht, ref.R1);
            const s = scaleOf(ref.R1);
            const t = e / s;
            const over = e - LIMIT * s;
            out.board.accepted++;
            const large = t >= LIMIT && over >= ref.refErr;
            const undecided = over > -ref.refErr && over < ref.refErr;
            if (large) out.board.large++;
            if (undecided) out.board.undecided++;
            if (out.board.maxTargetPx === null || t > out.board.maxTargetPx) out.board.maxTargetPx = t;
            if (large || undecided) note = ` | R1: ${t.toFixed(3)} target px, e − limit ${over.toFixed(3)}, refErr ${ref.refErr.toFixed(3)} ${large ? "LARGE" : "undecided"}`;
        }
        if (listing && (far || note)) {
            console.log(`k ${r.k} loop ${Math.floor(r.k / F)} frame ${frame} across ${across} prev ${r.prev} cur ${r.cur} held ${r.held} SIFT ${eT === null ? "none" : eT.toFixed(3)}${far ? " FAR" : ""} inliers ${r.stepInliers} shipped ${r.sh ? `${r.sh.ok}/${r.sh.inliers}` : "–"} second ${r.ss ? `${r.ss.ok}/${r.ss.inliers}/kept ${r.ss.kept}` : "–"}${note}`);
        }
    }
    out.farFrames = [...out.farFrames].sort((a, b) => a - b);
    return out;
}

function main() {
    const args = process.argv.slice(2);
    if (args[0] === "--list") {
        const [tag, sched, arm, seed] = args.slice(1);
        const out = recount(tag, sched, arm, Number(seed), true);
        console.log(JSON.stringify(out));
        return;
    }

    const json = JSON.parse(fs.readFileSync(path.join(HERE, "recount-b.json"), "utf8"));
    const lines = [];
    const say = (s) => {
        lines.push(s);
        console.log(s);
    };
    let differ = 0;
    let closestMax = 0;
    json.runs.forEach((run, i) => {
        const mine = recount(run.tag, run.sched, run.arm, run.seed, false);
        const same =
            mine.accepted === run.accepted &&
            mine.farSteps === run.farSteps &&
            mine.farStepsNotCross === run.farStepsNotCross &&
            mine.unjudgedSteps === run.unjudgedSteps &&
            mine.farFrames.length === run.farFrames.length &&
            mine.farFrames.every((f, n) => f === run.farFrames[n]) &&
            (run.board === null) === (mine.board === null) &&
            (run.board === null ||
                (mine.board.accepted === run.board.accepted && mine.board.large === run.board.large && mine.board.undecided === run.board.undecided));
        if (run.board !== null && mine.board.maxTargetPx !== null) closestMax = Math.max(closestMax, Math.abs(mine.board.maxTargetPx - run.board.maxTargetPx));
        if (!same) {
            differ++;
            say(`DIFFERS ${run.tag} ${run.sched} ${run.arm} s${run.seed}: ${JSON.stringify(mine)} against ${JSON.stringify(run)}`);
        }
        if ((i + 1) % 100 === 0) process.stderr.write(`  ${i + 1} of ${json.runs.length}\n`);
    });
    say(`runs recounted: ${json.runs.length}; differing from recount-b.json: ${differ}; largest difference in maxTargetPx: ${closestMax}`);

    // the mirrored frames, counted again
    let mirrorDiffer = 0;
    let extraAll = 0;
    for (const [clip, m] of Object.entries(json.mirror)) {
        const F = FRAMES[clip];
        const rows = fs
            .readFileSync(path.join(OUT, "mirror", `${clip}.every.s1.mirror.jsonl`), "utf8")
            .split("\n")
            .filter(Boolean)
            .map((l) => JSON.parse(l))
            .filter((r) => r.k >= F && r.k < 5 * F);
        const mine = {
            states: rows.length,
            shipped: rows.filter((r) => r.m1.ok).length,
            second: rows.filter((r) => r.m2.ok).length,
            secondWhereShippedRefused: rows.filter((r) => r.m2.ok && !r.m1.ok).length,
        };
        extraAll += mine.secondWhereShippedRefused;
        if (JSON.stringify(mine) !== JSON.stringify(m)) {
            mirrorDiffer++;
            say(`DIFFERS mirror ${clip}: ${JSON.stringify(mine)} against ${JSON.stringify(m)}`);
        }
    }
    say(`mirror clips recounted: ${Object.keys(json.mirror).length}; differing: ${mirrorDiffer}`);

    // the safety part, rebuilt from the runs in recount-b.json
    const find = (tag, sched, arm, seed) => json.runs.find((r) => r.tag === tag && r.sched === sched && r.arm === arm && r.seed === seed);
    const clips = Object.keys(FRAMES).filter((c) => c !== "exit-board");
    let safetyDiffer = 0;
    for (const arm of ["Z", "W", "Zx", "Wx"]) {
        for (const sched of ["D15", "D25"]) {
            let large = 0;
            for (let seed = 1; seed <= 8; seed++) large += find("exit-board", sched, arm, seed).board.large;
            const more = [];
            for (const clip of clips) {
                for (let seed = 1; seed <= (QUIET.includes(clip) ? 1 : 8); seed++) {
                    const a = find(clip, sched, arm, seed).farFrames.length;
                    const s = find(clip, sched, "S", seed).farFrames.length;
                    if (a > s) more.push(`${clip} seed ${seed}: ${arm} ${a} > S ${s}`);
                }
            }
            const got = json.safety[arm][sched];
            const holds = large === 0 && more.length === 0 && got.mirrorExtra === 0;
            const same = large === got.large && JSON.stringify(more) === JSON.stringify(got.more) && holds === got.holds && got.mirrorExtra <= extraAll;
            if (!same) {
                safetyDiffer++;
                say(`DIFFERS safety ${arm} ${sched}: large ${large}, more ${JSON.stringify(more)}, holds ${holds} against ${JSON.stringify(got)}`);
            }
            say(`safety ${arm} ${sched}: large ${large}; more ${more.length}${more.length ? " (" + more.join("; ") + ")" : ""}; mirrorExtra ${got.mirrorExtra} (every held state: ${extraAll}); holds ${holds}`);
        }
    }
    say(`safety cells rebuilt: 8; differing: ${safetyDiffer}`);
    fs.writeFileSync(path.join(HERE, "recount-b-check2.txt"), lines.join("\n") + "\n");
    process.exitCode = differ || mirrorDiffer || safetyDiffer ? 1 : 0;
}

main();
