/**
 * The reading, first half: every run's rows to counts. Definitions: 00-fissato.md and its note 1.
 * usage: node --max-old-space-size=8192 r1-read.mjs   ->  out/read/runs.json, saved.json, losses.json, far.json, special.json
 * Reads out/runs/*.frames.jsonl, out/sift/*.json and M17's reference for exit-board. Prints nothing but what is missing.
 * The tables and the rule are r2-tables.mjs's, from these files.
 * It refuses to read the rows unless the gate (r4-checks.mjs), the comparison with M17's rows (check-m17.mjs) and
 * the row audit (c2-audit-rows.mjs) all passed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const U = (p) => new URL(p, import.meta.url);
const J = (p) => JSON.parse(readFileSync(U(p), "utf8"));
const JL = (p) =>
    readFileSync(U(p), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l));

export const SIX = ["pinball-bench", "pinball-bench-table", "pinball-fast", "pinball-fast-locked", "pinball-distance", "pinball-edge"];
export const EXITS = ["exit", "exit-board"];
export const MAIN = [...SIX, ...EXITS];
export const QUIET = ["pinball-static", "pinball-tilt-cross", "pinball-tilt-mid", "pinball-tilt-sweep"];
export const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
/** Far, and large: 5 / 0.45 target px. */
export const LIMIT = 5 / 0.45;
/** The reach of a start, frame px (00-fissato.md). */
export const REACH = 4;
const W = 512;
const Hh = 640;
const grid = Array.from({ length: 64 }, (_, k) => [(((k % 8) + 0.5) / 8) * W - 0.5, ((Math.floor(k / 8) + 0.5) / 8) * Hh - 0.5]);
const project = (H, x, y) => {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w, w];
};
/** The homography's local scale at the target's centre: the root of its Jacobian's determinant there, frame px per target px. */
export function scaleOf(H) {
    const x = (W - 1) / 2;
    const y = (Hh - 1) / 2;
    const [u, v, w] = project(H, x, y);
    const a = (H[0] - H[6] * u) / w;
    const b = (H[1] - H[7] * u) / w;
    const c = (H[3] - H[6] * v) / w;
    const d = (H[4] - H[7] * v) / w;
    return Math.sqrt(Math.abs(a * d - b * c));
}
/**
 * A pose against an estimate M: `e` the RMS over the 64 centres, frame px; `eT` the same in target px (e over
 * M's scale at the centre); `eV` the RMS over the centres M puts inside the frame, and `nV` how many they are.
 */
export function against(H, M, pw, ph) {
    let a = 0;
    let b = 0;
    let n = 0;
    for (const [x, y] of grid) {
        const p = project(H, x, y);
        const q = project(M, x, y);
        const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
        a += d;
        if (q[2] > 0 && q[0] > -0.5 && q[0] < pw - 0.5 && q[1] > -0.5 && q[1] < ph - 0.5) {
            b += d;
            n++;
        }
    }
    const e = Math.sqrt(a / 64);
    return { e, eT: e / scaleOf(M), eV: n ? Math.sqrt(b / n) : null, nV: n };
}
const uniq = (a) => [...new Set(a)].sort((x, y) => x - y);
const counted = (r) => r.loop >= 1 && r.loop <= 4;
const mul3 = (a, b) => Array.from({ length: 9 }, (_, k) => [0, 1, 2].reduce((t, m) => t + a[3 * Math.floor(k / 3) + m] * b[3 * m + (k % 3)], 0));
const inv3 = ([a, b, c, d, e, f, g, h, i]) => {
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const det = a * A + b * B + c * C;
    return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
};
/** The constant-velocity prediction of the tracker, up to the homography's scale: current, previous inverted, current. */
export const predictionOf = (previous, current) => mul3(mul3(current, inv3(previous)), current);
const sameH = (a, b) => a !== null && b !== null && a.every((v, i) => v === b[i]);

const REF = J("../2026-12-24-316-exit-reading/out/s3-reference.json").frames;
const sift = {};
for (const c of [...MAIN, ...QUIET]) sift[c] = J(`out/sift/${c}.json`);
const clipOf = (tag) => tag.replace(/@.*/, "");

/** The runs the check asks for: [tag, schedule, arm, seed]. */
export function expected() {
    const R = [];
    for (const c of [...MAIN, ...QUIET]) for (const a of ["S", "Z", "W", "B"]) R.push([c, "every", a, 1]);
    for (const p of ["D15", "D25"]) {
        for (const c of MAIN) {
            for (const k of SEEDS) for (const a of ["S", "Z", "W", "Zx", "Wx", "Sp"]) R.push([c, p, a, k]);
            R.push([c, p, "B", 1]);
            if (p === "D15") R.push([c, p, "Z0", 1]);
        }
        for (const c of QUIET) for (const a of ["S", "Z", "W", "Zx", "Wx", "Sp", "B"]) R.push([c, p, a, 1]);
        for (const k of SEEDS) for (const a of ["S", "Z", "W", "Zx", "Wx"]) R.push(["pinball-bench-table@41", p, a, k]);
    }
    return R;
}

/** exit-board's primary reading of one accepted pose against R1 (M17's `judge`). */
function judge(H, f) {
    const r = REF[f];
    const sc = scaleOf(r.R1);
    let a = 0;
    for (const [x, y] of grid) {
        const p = project(H, x, y);
        const q = project(r.R1, x, y);
        a += (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
    }
    const e = Math.sqrt(a / 64);
    const lim = LIMIT * sc;
    return { e, eT: e / sc, r: r.refErr, lim, cls: Math.abs(e - lim) < r.refErr ? "undecided" : e >= lim ? "large" : "not large" };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
    for (const [f, word] of [
        ["out/checks.txt", "GATE PASSED"],
        ["out/check-m17.txt", "ALL EQUAL"],
        ["out/audit-rows.txt", "ALL ROWS AS THE RULES SAY"],
    ])
        if (!existsSync(U(f)) || !readFileSync(U(f), "utf8").includes(word)) throw new Error(`${f} does not say ${word}: the rows are not read`);
    mkdirSync(U("out/read/"), { recursive: true });
    /** How far the prediction made again from the rows is from the one a row carries, px over the grid: a check of predictionOf. */
    let predGap = 0;
    let predRows = 0;
    const runs = [];
    const saved = [];
    const losses = [];
    const far = [];
    const special = [];
    const missing = [];
    const cache = new Map();
    const load = (tag, p, a, k) => {
        const f = `out/runs/${tag}.${p}.${a}.s${k}.frames.jsonl`;
        if (!existsSync(U(f))) return null;
        return JL(f);
    };
    for (const [tag, p, arm, seed] of expected()) {
        const clip = clipOf(tag);
        const rows = load(tag, p, arm, seed);
        if (!rows) {
            missing.push(`${tag}.${p}.${arm}.s${seed}`);
            continue;
        }
        // S on the same clip, schedule and seed, by its timeline index.
        const sKey = `${tag}|${p}|${seed}`;
        if (!cache.has(sKey)) {
            cache.clear();
            const s = arm === "S" ? rows : load(tag, p, "S", seed);
            cache.set(sKey, s ? new Map(s.map((r) => [r.k, r])) : null);
        }
        const S = cache.get(sKey);
        const [pw, ph] = sift[clip].processing;
        const est = sift[clip].frames;
        const n = est.length;
        const board = clip === "exit-board";
        const m = {
            tag,
            clip,
            sched: p,
            arm,
            seed,
            allProcessed: rows.length,
            allTrack: rows.filter((r) => r.state === "TRACK").length,
            processed: 0,
            track: 0,
            detect: 0,
            lostState: 0,
            steps: 0,
            held: 0,
            heldShippedRefused: 0,
            heldLoss: 0,
            heldLossNC: 0,
            heldLossNCDetected: 0,
            heldLossNCFrames: [],
            ssNCFrames: [],
            ssNCOkFrames: [],
            savedNCFrames: [],
            firstRefused: 0,
            crossSteps: 0,
            crossHeldLoss: 0,
            ss: 0,
            ssOk: 0,
            ssKept: 0,
            ssCross: 0,
            ssCrossOk: 0,
            ssNC: 0,
            charged: 0,
            saved: 0,
            savedNC: 0,
            replaced: 0,
            maxPerSecond: 0,
            accepted: 0,
            farSteps: 0,
            farStepsNC: 0,
            farFrames: [],
            farFramesNC: [],
            unjudgedSteps: 0,
            unjudgedFrames: [],
            farDetectSteps: 0,
            farDetectFrames: [],
            cat: { same: [0, 0], saved: [0, 0], replaced: [0, 0], following: [0, 0] },
            maxET: null,
            processedFrames: 0,
            trackFrames: 0,
            board: board ? { accepted: 0, large: 0, largeNC: 0, undecided: 0, largeFrames: [], undecidedAbove: 0, maxET: null } : null,
        };
        const C = rows.filter(counted);
        m.processed = C.length;
        m.processedFrames = uniq(C.map((r) => r.frame)).length;
        m.trackFrames = uniq(C.filter((r) => r.state === "TRACK").map((r) => r.frame)).length;
        const farF = [];
        const farFNC = [];
        const unj = [];
        const farD = [];
        const bigF = [];
        const ssTimes = [];
        for (let j = 0; j < rows.length; j++) {
            const r = rows[j];
            if (!counted(r)) continue;
            if (r.state === "TRACK") m.track++;
            else if (r.state === "DETECT") m.detect++;
            else m.lostState++;
            if (r.step) {
                m.steps++;
                if (r.cross) m.crossSteps++;
                if (r.held) {
                    m.held++;
                    if (!r.sh.ok) m.heldShippedRefused++;
                    if (r.loss !== null) {
                        m.heldLoss++;
                        if (r.cross) m.crossHeldLoss++;
                        else {
                            m.heldLossNCFrames.push(r.frame);
                            m.heldLossNC++;
                            if (r.state === "DETECT") m.heldLossNCDetected++;
                        }
                    }
                } else if (r.loss !== null) m.firstRefused++;
            }
            m.charged += r.charged;
            if (r.ss !== null) {
                m.ss++;
                ssTimes.push(r.time);
                if (r.ss.ok) m.ssOk++;
                if (r.ss.kept) m.ssKept++;
                if (r.cross) {
                    m.ssCross++;
                    if (r.ss.ok) m.ssCrossOk++;
                } else {
                    m.ssNC++;
                    m.ssNCFrames.push(r.frame);
                    if (r.ss.ok) m.ssNCOkFrames.push(r.frame);
                }
                if (!r.sh.ok && r.ss.ok) {
                    // A saved lock, and how long it lasts: the TRACK frames in a row from this one.
                    let len = 1;
                    while (j + len < rows.length && rows[j + len].state === "TRACK") len++;
                    const end = j + len < rows.length ? rows[j + len] : null;
                    m.saved++;
                    if (!r.cross) {
                        m.savedNC++;
                        m.savedNCFrames.push(r.frame);
                    }
                    const M = est[r.frame].H;
                    const d = M ? against(r.Ht, M, pw, ph) : null;
                    saved.push({
                        tag,
                        sched: p,
                        arm,
                        seed,
                        loop: r.loop,
                        frame: r.frame,
                        cross: r.cross,
                        shippedLoss: r.sh.loss,
                        inliers: r.ss.inliers,
                        frames: len,
                        seconds: rows[j + len - 1].time - r.time,
                        ends: end ? (end.loss ?? end.state) : "end of the run",
                        eT: d ? d.eT : null,
                    });
                } else if (r.sh.ok && r.ss.kept) m.replaced++;
            }
            if (r.state === "DETECT") {
                const M = est[r.frame].H;
                if (M && against(r.H, M, pw, ph).eT >= LIMIT) {
                    m.farDetectSteps++;
                    farD.push(r.frame);
                }
            }
            if (r.state !== "TRACK") continue;
            // An accepted pose: against S on the same frame, against SIFT's estimate, and on exit-board against R1.
            m.accepted++;
            const s = S ? S.get(r.k) : null;
            const cat =
                s && s.state === "TRACK" && sameH(s.Ht, r.Ht)
                    ? "same"
                    : r.ss !== null && !r.sh.ok && r.ss.kept
                      ? "saved"
                      : r.ss !== null && r.ss.kept
                        ? "replaced"
                        : "following";
            m.cat[cat][0]++;
            const M = est[r.frame].H;
            if (!M) {
                m.unjudgedSteps++;
                unj.push(r.frame);
                far.push({ tag, sched: p, arm, seed, loop: r.loop, frame: r.frame, cross: r.cross, cat, unjudged: true, inliers: r.stepInliers, H: r.Ht });
            } else {
                const d = against(r.Ht, M, pw, ph);
                if (m.maxET === null || d.eT > m.maxET.eT) m.maxET = { eT: d.eT, e: d.e, eV: d.eV, loop: r.loop, frame: r.frame, inliers: r.stepInliers };
                if (d.eT >= LIMIT) {
                    m.farSteps++;
                    farF.push(r.frame);
                    m.cat[cat][1]++;
                    if (!r.cross) {
                        m.farStepsNC++;
                        farFNC.push(r.frame);
                    }
                    far.push({ tag, sched: p, arm, seed, loop: r.loop, frame: r.frame, cross: r.cross, cat, unjudged: false, eT: d.eT, e: d.e, eV: d.eV, nV: d.nV, inliers: r.stepInliers, nin: est[r.frame].nin, H: r.Ht });
                }
            }
            if (board) {
                const b = judge(r.Ht, r.frame);
                m.board.accepted++;
                if (b.cls === "large") {
                    m.board.large++;
                    if (!r.cross) m.board.largeNC++;
                    bigF.push(r.frame);
                    far.push({ tag, sched: p, arm, seed, loop: r.loop, frame: r.frame, cross: r.cross, cat, large: true, eT: b.eT, e: b.e, r: b.r, lim: b.lim, inliers: r.stepInliers, H: r.Ht });
                } else if (b.cls === "undecided") {
                    m.board.undecided++;
                    if (b.e >= b.lim) m.board.undecidedAbove++;
                }
                if (m.board.maxET === null || b.eT > m.board.maxET.eT) m.board.maxET = { eT: b.eT, e: b.e, r: b.r, lim: b.lim, loop: r.loop, frame: r.frame, inliers: r.stepInliers, cls: b.cls };
            }
        }
        for (const k of ["heldLossNCFrames", "ssNCFrames", "ssNCOkFrames", "savedNCFrames"]) m[k] = uniq(m[k]);
        m.farFrames = uniq(farF);
        m.farFramesNC = uniq(farFNC);
        m.unjudgedFrames = uniq(unj);
        m.farDetectFrames = uniq(farD);
        if (board) m.board.largeFrames = uniq(bigF);
        // The most second starts in any one second of the loops' timeline: a window [t, t + 1 s), on the times in
        // whole microseconds, as the clips give them. (Subtracting the times as doubles put a frame exactly one
        // second later inside the window in three runs of arm B: the blind recount found it.)
        for (let i = 0, j = 0; i < ssTimes.length; i++) {
            while (Math.round(ssTimes[i] * 1e6) - Math.round(ssTimes[j] * 1e6) >= 1e6) j++;
            m.maxPerSecond = Math.max(m.maxPerSecond, i - j + 1);
        }
        runs.push(m);

        // Arm S's held losses, with both starts' errors against SIFT's estimate of the frame.
        if (arm === "S" || arm === "B" || arm === "Z" || arm === "W") {
            const poseAt = new Map(rows.filter((r) => r.state !== "LOST").map((r) => [r.k, r.Ht ?? r.H]));
            for (const r of C) {
                const isLoss = arm === "S" && r.held && r.loss !== null;
                const isSpecial = clip === "pinball-bench" && (r.frame === 191 || r.frame === 271) && r.step;
                if (!isLoss && !isSpecial) continue;
                const M = est[r.frame].H;
                const g = (H) => (M && Array.isArray(H) ? against(H, M, pw, ph) : null);
                // Where the row does not carry the two starting places (a step accepted with more than 13 inliers),
                // they are made again from the poses of the rows at prev and cur.
                const again = r.held ? predictionOf(poseAt.get(r.prev), poseAt.get(r.cur)) : null;
                if (again && Array.isArray(r.pred)) {
                    predRows++;
                    predGap = Math.max(predGap, against(again, r.pred, pw, ph).e);
                }
                const P = g(Array.isArray(r.pred) ? r.pred : r.pred === null ? again : null);
                const L = g(r.last ?? (r.held ? poseAt.get(r.cur) : null));
                const two = g(r.H2);
                const one = g(r.H1 ?? (r.ss === null && r.wi === null ? r.Ht : null));
                const row = {
                    tag,
                    sched: p,
                    arm,
                    seed,
                    loop: r.loop,
                    frame: r.frame,
                    cross: r.cross,
                    held: r.held,
                    state: r.state,
                    shipped: r.sh,
                    second: r.ss ?? r.wi,
                    secondRan: r.ss !== null,
                    nin: est[r.frame].nin,
                    nV: P ? P.nV : null,
                    eP: P ? P.eV : null,
                    eL: L ? L.eV : null,
                    ePw: P ? P.e : null,
                    eLw: L ? L.e : null,
                    e1T: one ? one.eT : null,
                    e2T: two ? two.eT : null,
                    keptT: r.state === "TRACK" && M ? against(r.Ht, M, pw, ph).eT : null,
                };
                if (isLoss) losses.push(row);
                if (isSpecial) special.push(row);
            }
        }
    }
    writeFileSync(U("out/read/runs.json"), JSON.stringify(runs));
    writeFileSync(U("out/read/saved.json"), JSON.stringify(saved));
    writeFileSync(U("out/read/losses.json"), JSON.stringify(losses));
    writeFileSync(U("out/read/far.json"), JSON.stringify(far));
    writeFileSync(U("out/read/special.json"), JSON.stringify(special));
    console.log(`runs read ${runs.length}, missing ${missing.length}${missing.length ? ": " + missing.slice(0, 12).join(" ") : ""}`);
    console.log(`saved locks ${saved.length}, S's held losses ${losses.length}, far or unjudged or large poses ${far.length}, rows at 191/271 ${special.length}`);
    console.log(`the prediction made again from the rows at prev and cur, against the one the row carries: at most ${predGap.toExponential(2)} px over the grid, on ${predRows} rows`);
}
