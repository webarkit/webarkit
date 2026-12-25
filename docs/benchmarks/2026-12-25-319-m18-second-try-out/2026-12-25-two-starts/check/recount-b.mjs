// recount-b.mjs — an independent recount, part B: the wrong poses, the mirrored
// frames and the safety part of the rule in 00-fissato.md.
//
// It reads only the saved rows and the two documents that say what they are:
//   ../00-fissato.md, ../README-rows.md               (hashed, not parsed)
//   ../out/runs/*.frames.jsonl, *.steps.jsonl, *.summary.json
//   ../out/sift/<clip>.json, ../out/mirror/<clip>.every.s1.mirror.jsonl
//   ../../2026-12-24-316-exit-reading/out/s3-reference.json
// It writes recount-b.txt, recount-b.json and recount-b-extra.json beside itself.
// It runs no tracker, decodes no video, opens no image.
//
// Usage: node --max-old-space-size=8192 recount-b.mjs [--no-steps]
//   --no-steps  skip the cross-check of the *.steps.jsonl rows against the frame rows

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const RUNS = path.join(ROOT, "out", "runs");
const SIFT = path.join(ROOT, "out", "sift");
const MIRROR = path.join(ROOT, "out", "mirror");
const REFERENCE = path.resolve(ROOT, "..", "2026-12-24-316-exit-reading", "out", "s3-reference.json");
const WITH_STEPS = !process.argv.includes("--no-steps");

// ---------------------------------------------------------------------------
// What README-rows.md and 00-fissato.md fix
// ---------------------------------------------------------------------------

// README-rows.md, "The runs": frames a loop and the processing size.
const CLIPS = {
    "pinball-bench": { frames: 298, size: [480, 270] },
    "pinball-bench-table": { frames: 267, size: [203, 360] },
    "pinball-fast": { frames: 898, size: [480, 270] },
    "pinball-fast-locked": { frames: 905, size: [480, 270] },
    "pinball-distance": { frames: 1486, size: [480, 270] },
    "pinball-edge": { frames: 1136, size: [480, 270] },
    exit: { frames: 2118, size: [480, 270] },
    "exit-board": { frames: 490, size: [480, 270] },
    "pinball-static": { frames: 363, size: [203, 360] },
    "pinball-tilt-cross": { frames: 417, size: [203, 360] },
    "pinball-tilt-mid": { frames: 657, size: [203, 360] },
    "pinball-tilt-sweep": { frames: 868, size: [203, 360] },
};
const SIX = [
    "pinball-bench",
    "pinball-bench-table",
    "pinball-fast",
    "pinball-fast-locked",
    "pinball-distance",
    "pinball-edge",
];
const EIGHT = [...SIX, "exit", "exit-board"];
const QUIET = ["pinball-static", "pinball-tilt-cross", "pinball-tilt-mid", "pinball-tilt-sweep"];
const TAG_ORDER = [...EIGHT, ...QUIET, "pinball-bench-table@41"];
const SCHED_ORDER = ["every", "D15", "D25"];
const ARM_ORDER = ["S", "Z", "W", "Zx", "Wx", "Sp", "B", "Z0"];
const RULE_ARMS = ["Z", "W", "Zx", "Wx"]; // Z and W decide; Zx and Wx are beside
const RULE_SCHEDS = ["D15", "D25"];
const LOOPS = 6;
const COUNTED_FIRST = 1; // loops 1 to 4 of six (indices 0 to 5) are counted
const COUNTED_LAST = 4;
const LIMIT_TARGET_PX = 5 / 0.45; // 11.11… target px
const W_INLIERS = 13; // W's "accepted with 13 inliers or fewer"

const isCounted = (loop) => loop >= COUNTED_FIRST && loop <= COUNTED_LAST;
const clipOfTag = (tag) => tag.split("@")[0];
const seedsOf = (tag) => (QUIET.includes(tag) ? [1] : [1, 2, 3, 4, 5, 6, 7, 8]);

// ---------------------------------------------------------------------------
// The distances, from README-rows.md "The distances, in formulas"
// ---------------------------------------------------------------------------

// The grid: the 64 points ((i + 0.5)·64 − 0.5, (j + 0.5)·80 − 0.5), i and j from 0 to 7.
const GRID = [];
for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) GRID.push([(i + 0.5) * 64 - 0.5, (j + 0.5) * 80 - 0.5]);
}
const CENTRE = [255.5, 319.5];

// A homography maps (x, y) to ((h0·x + h1·y + h2) / w, (h3·x + h4·y + h5) / w), w = h6·x + h7·y + h8.
function put(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w, w];
}

// e of a pose H against an estimate M: the square root of the mean, over the 64
// points, of the squared distance between where H and M put the point.
function errRms(H, M) {
    let sum = 0;
    let badW = 0;
    for (const [x, y] of GRID) {
        const a = put(H, x, y);
        const b = put(M, x, y);
        if (!(a[2] > 0) || !(b[2] > 0)) badW++;
        const dx = a[0] - b[0];
        const dy = a[1] - b[1];
        sum += dx * dx + dy * dy;
    }
    return { e: Math.sqrt(sum / GRID.length), badW };
}

// The scale of M: the square root of the absolute determinant of the Jacobian
// of M's map at the target's centre.
function scaleAtCentre(M) {
    const [x, y] = CENTRE;
    const [u, v, w] = put(M, x, y);
    const ux = (M[0] - u * M[6]) / w;
    const uy = (M[1] - u * M[7]) / w;
    const vx = (M[3] - v * M[6]) / w;
    const vy = (M[4] - v * M[7]) / w;
    return Math.sqrt(Math.abs(ux * vy - uy * vx));
}

function selfTest() {
    const near = (a, b, tol, what) => {
        if (!(Math.abs(a - b) <= tol)) throw new Error(`self-test: ${what}: ${a} against ${b}`);
    };
    if (GRID.length !== 64) throw new Error("self-test: the grid has not 64 points");
    near(GRID[0][0], 31.5, 0, "first grid x");
    near(GRID[0][1], 39.5, 0, "first grid y");
    near(GRID[63][0], 479.5, 0, "last grid x");
    near(GRID[63][1], 599.5, 0, "last grid y");
    near(GRID.reduce((s, p) => s + p[0], 0) / 64, CENTRE[0], 1e-12, "grid mean x");
    near(GRID.reduce((s, p) => s + p[1], 0) / 64, CENTRE[1], 1e-12, "grid mean y");
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    near(errRms(I, I).e, 0, 0, "e of a pose against itself");
    near(errRms([1, 0, 3, 0, 1, 4, 0, 0, 1], I).e, 5, 1e-12, "e of a shift by (3, 4)");
    near(scaleAtCentre([0.25, 0, 7, 0, 0.25, -3, 0, 0, 1]), 0.25, 1e-15, "scale of a scaling");
    near(scaleAtCentre([0.5, 0.25, 7, -0.125, 2, -3, 0, 0, 1]), Math.sqrt(1.03125), 1e-15, "scale of an affine map");
    near(scaleAtCentre([0.5, 0, 0, 0, 0.5, 0, 0, 0, 2]), 0.25, 1e-15, "scale under h8 = 2");
    // A projective map: the Jacobian's determinant is det(H) / w³, and it agrees with central differences.
    const P = [0.31, 0.03, 228.7, -0.0005, 0.32, 11.9, 0.00006, 0.00013, 0.9999];
    const det =
        P[0] * (P[4] * P[8] - P[5] * P[7]) - P[1] * (P[3] * P[8] - P[5] * P[6]) + P[2] * (P[3] * P[7] - P[4] * P[6]);
    const w = P[6] * CENTRE[0] + P[7] * CENTRE[1] + P[8];
    near(scaleAtCentre(P), Math.sqrt(Math.abs(det / (w * w * w))), 1e-14, "scale against det(H)/w^3");
    const h = 1e-3;
    const xp = put(P, CENTRE[0] + h, CENTRE[1]);
    const xm = put(P, CENTRE[0] - h, CENTRE[1]);
    const yp = put(P, CENTRE[0], CENTRE[1] + h);
    const ym = put(P, CENTRE[0], CENTRE[1] - h);
    const jx = [(xp[0] - xm[0]) / (2 * h), (xp[1] - xm[1]) / (2 * h)];
    const jy = [(yp[0] - ym[0]) / (2 * h), (yp[1] - ym[1]) / (2 * h)];
    near(scaleAtCentre(P), Math.sqrt(Math.abs(jx[0] * jy[1] - jy[0] * jx[1])), 1e-9, "scale against differences");
    // e is symmetric, and a pose 5/0.45 target px off under a scale of 0.45 is 5 frame px off.
    const A = [0.45, 0, 10, 0, 0.45, 20, 0, 0, 1];
    const B = [0.45, 0, 10 + 5, 0, 0.45, 20, 0, 0, 1];
    near(errRms(A, B).e, errRms(B, A).e, 0, "e symmetric");
    near(errRms(B, A).e / scaleAtCentre(A), LIMIT_TARGET_PX, 1e-12, "5 frame px at 0.45 is the limit");
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

function readJsonl(file) {
    const buf = fs.readFileSync(file);
    const text = buf.toString("utf8");
    const rows = [];
    let start = 0;
    while (start < text.length) {
        let end = text.indexOf("\n", start);
        if (end === -1) end = text.length;
        if (end > start) {
            const line = text.slice(start, end);
            if (line.trim().length) rows.push(JSON.parse(line));
        }
        start = end + 1;
    }
    return { rows, sha: sha256(buf), bytes: buf.length };
}

function readJson(file) {
    const buf = fs.readFileSync(file);
    return { json: JSON.parse(buf.toString("utf8")), sha: sha256(buf), bytes: buf.length };
}

const isH = (H) => Array.isArray(H) && H.length === 9 && H.every((v) => typeof v === "number" && Number.isFinite(v));
const sameH = (a, b) => isH(a) && isH(b) && a.every((v, i) => v === b[i]);

// Contradictions with README-rows.md, and anything missing: collected, counted by kind, a few examples kept.
const issues = new Map();
function issue(kind, example) {
    let it = issues.get(kind);
    if (!it) {
        it = { count: 0, examples: [] };
        issues.set(kind, it);
    }
    it.count++;
    if (it.examples.length < 5) it.examples.push(example);
}

// ---------------------------------------------------------------------------
// The estimates and the reference
// ---------------------------------------------------------------------------

function loadSift() {
    const sift = {};
    for (const clip of [...EIGHT, ...QUIET]) {
        const file = path.join(SIFT, `${clip}.json`);
        if (!fs.existsSync(file)) {
            issue("sift file missing", clip);
            continue;
        }
        const { json, sha } = readJson(file);
        const want = CLIPS[clip];
        if (!Array.isArray(json.frames) || json.frames.length !== want.frames) {
            issue("sift: frames differ from README-rows.md's frames a loop", `${clip}: ${json.frames?.length} against ${want.frames}`);
        }
        if (!Array.isArray(json.processing) || json.processing[0] !== want.size[0] || json.processing[1] !== want.size[1]) {
            issue("sift: processing size differs from README-rows.md", `${clip}: ${JSON.stringify(json.processing)}`);
        }
        const frames = [];
        let none = 0;
        let below12 = 0;
        json.frames.forEach((f, i) => {
            if (f.frame !== i) issue("sift: frames[i].frame is not i", `${clip} ${i}: ${f.frame}`);
            if (f.H === null) {
                none++;
                frames.push(null);
            } else if (isH(f.H)) {
                if (typeof f.nin === "number" && f.nin < 12) below12++;
                frames.push({ H: f.H, scale: scaleAtCentre(f.H), nin: f.nin });
            } else {
                issue("sift: H is neither null nor nine finite numbers", `${clip} ${i}`);
                none++;
                frames.push(null);
            }
        });
        if (below12) issue("sift: an estimate kept with fewer than 12 inliers", `${clip}: ${below12} frames`);
        sift[clip] = { frames, none, sha, count: json.frames.length };
    }
    return sift;
}

function loadReference() {
    const { json, sha } = readJson(REFERENCE);
    if (!Array.isArray(json.frames) || json.frames.length !== CLIPS["exit-board"].frames) {
        issue("reference: frames differ from exit-board's frames a loop", `${json.frames?.length}`);
    }
    const frames = json.frames.map((f, i) => {
        if (f.frame !== i) issue("reference: frames[i].frame is not i", `${i}: ${f.frame}`);
        if (!isH(f.R1)) {
            issue("reference: R1 is not nine finite numbers", `${i}`);
            return null;
        }
        if (typeof f.refErr !== "number" || !Number.isFinite(f.refErr) || f.refErr < 0) {
            issue("reference: refErr is not a number", `${i}`);
            return null;
        }
        const scale = scaleAtCentre(f.R1);
        return { R1: f.R1, refErr: f.refErr, scale, limit: LIMIT_TARGET_PX * scale };
    });
    return { frames, sha };
}

// ---------------------------------------------------------------------------
// One run's rows
// ---------------------------------------------------------------------------

const NAME = /^([^.]+)\.(every|D15|D25)\.([A-Za-z0-9]+)\.s(\d+)\.(frames|steps)\.jsonl$/;

// The closest any decision comes to its limit, to show that no count hangs on the order of the arithmetic.
const margins = {
    siftTargetPx: { min: Infinity, at: null }, // |e/scale − 5/0.45| over every judged step
    siftTargetPxRule: { min: Infinity, at: null }, // the same on the runs part 2 (b) reads: D15 and D25, S Z W Zx Wx, no '@', not exit-board
    boardLimit: { min: Infinity, at: null }, // |e − limit| over every exit-board step, frame px
    boardLargeEdge: { min: Infinity, at: null }, // |(e − limit) − refErr|
    boardUndecidedEdge: { min: Infinity, at: null }, // ||e − limit| − refErr|
};
function margin(which, value, at) {
    const m = margins[which];
    if (value < m.min) {
        m.min = value;
        m.at = at;
    }
}
let formDisagreements = 0; // steps where e/scale >= 5/0.45 and e >= (5/0.45)·scale differ

function countRun(tag, sched, arm, seed, rows, sift, reference) {
    const clip = clipOfTag(tag);
    const F = CLIPS[clip].frames;
    const where = `${tag}.${sched}.${arm}.s${seed}`;
    const est = sift[clip];
    const isBoard = clip === "exit-board";
    const inRule = !isBoard && !tag.includes("@") && RULE_SCHEDS.includes(sched) && (arm === "S" || RULE_ARMS.includes(arm));

    const rec = {
        tag,
        sched,
        arm,
        seed,
        accepted: 0,
        farSteps: 0,
        farFrames: [],
        farStepsNotCross: 0,
        unjudgedSteps: 0,
        board: isBoard ? { accepted: 0, large: 0, undecided: 0, maxTargetPx: null } : null,
    };
    const extra = {
        tag,
        sched,
        arm,
        seed,
        rows: rows.length,
        processedCounted: 0,
        trackAllLoops: 0,
        acceptedCross: 0,
        detections: 0,
        detectionsFar: 0,
        detectionsFarFrames: [],
        farFramesNotCross: [],
        unjudgedFrames: [],
        unjudgedStepsNotCross: 0,
        maxSiftTargetPx: null,
        maxSiftTargetPxAt: null,
        board: isBoard
            ? {
                  largeFrames: [],
                  largeNotCross: 0,
                  undecidedFrames: [],
                  undecidedAbove: 0,
                  undecidedBelow: 0,
                  atOrOverLimit: 0,
                  maxTargetPxAt: null,
                  largeSteps: [],
              }
            : null,
    };
    const far = new Set();
    const detFar = new Set();
    const farNotCross = new Set();
    const unjudged = new Set();
    const large = new Set();
    const undecided = new Set();

    let prevK = -1;
    const signature = crypto.createHash("sha256"); // which frames were processed, with what state and what pose
    rows.forEach((r, index) => {
        signature.update(`${r.k}|${r.state}|${Array.isArray(r.Ht) ? r.Ht.join(",") : ""}\n`);
        // --- the row against README-rows.md, on the fields this count uses
        if (r.clip !== `${clip}.mp4`) issue("row: clip is not the tag's clip", `${where} row ${index}: ${r.clip}`);
        if (r.arm !== arm || r.seed !== seed) issue("row: arm or seed is not the file's", `${where} row ${index}`);
        if (r.proc !== index) issue("row: proc is not the count of rows before it", `${where} row ${index}: ${r.proc}`);
        if (!Number.isInteger(r.loop) || r.loop < 0 || r.loop >= LOOPS) issue("row: loop outside 0 to 5", `${where} row ${index}`);
        if (!Number.isInteger(r.frame) || r.frame < 0 || r.frame >= F) issue("row: frame outside the clip", `${where} row ${index}`);
        if (r.k !== r.loop * F + r.frame) issue("row: k is not loop × frames a loop + frame", `${where} row ${index}`);
        if (!(r.k > prevK)) issue("row: k does not rise", `${where} row ${index}`);
        prevK = r.k;
        if (r.state !== "TRACK" && r.state !== "DETECT" && r.state !== "LOST") issue("row: unknown state", `${where} row ${index}: ${r.state}`);
        const track = r.state === "TRACK";
        if (track !== (r.Ht !== null)) issue("row: Ht present on a frame that is not TRACK, or absent on one that is", `${where} row ${index}`);
        if (track && !isH(r.Ht)) issue("row: Ht is not nine finite numbers", `${where} row ${index}`);
        if (track && (r.step !== true || r.loss !== null)) issue("row: a TRACK frame without an accepted step", `${where} row ${index}`);
        if (!track && r.step === true && r.loss === null) issue("row: a step with no loss on a frame that is not TRACK", `${where} row ${index}`);
        if (r.step === true && !r.sh) issue("row: a step without the shipped start's outcome", `${where} row ${index}`);
        if (r.step === true && track !== ((r.sh !== null && r.sh.ok === true) || (r.ss !== null && r.ss.ok === true))) issue("row: TRACK is not (the shipped or the second start accepted)", `${where} row ${index}`);
        if (r.ss !== null && r.ss.kept === true && r.ss.ok !== true) issue("row: a second start kept and not accepted", `${where} row ${index}`);
        if ((r.state === "DETECT") !== (r.H !== null)) issue("row: H present off a DETECT frame, or absent on one", `${where} row ${index}`);
        if (r.step === true) {
            if (r.cur === null) issue("row: a step without a lock (cur null)", `${where} row ${index}`);
            if (r.held !== (r.prev !== null)) issue("row: held is not (prev not null)", `${where} row ${index}`);
        } else {
            if (r.held !== null) issue("row: held not null where no step ran", `${where} row ${index}`);
            if (r.prev !== null || r.cur !== null) issue("row: prev or cur set where no step ran", `${where} row ${index}`);
            if (r.sh !== null || r.ss !== null) issue("row: sh or ss set where no step ran", `${where} row ${index}`);
        }
        const loopStart = r.loop * F;
        const cross = (r.prev !== null && r.prev < loopStart) || (r.cur !== null && r.cur < loopStart);
        if (r.cross !== cross) issue("row: cross is not (prev or cur before this loop's first frame)", `${where} row ${index}: cross ${r.cross}, prev ${r.prev}, cur ${r.cur}, k ${r.k}`);
        if ((arm === "S" || arm === "Sp") && r.ss !== null) issue("row: a second start in S or Sp", `${where} row ${index}`);
        if ((arm === "Zx" || arm === "Wx") && r.cross && r.ss !== null) issue("row: a second start across the loop in Zx or Wx", `${where} row ${index}`);
        if (r.ss !== null && r.held !== true) issue("row: a second start on a step that is not held", `${where} row ${index}`);
        if (track && r.ss && r.ss.kept === true && !sameH(r.Ht, r.H2)) issue("row: the kept second start's pose is not Ht", `${where} row ${index}`);
        if (track && r.ss && r.ss.kept !== true && r.H1 !== null && !sameH(r.Ht, r.H1)) issue("row: the kept shipped start's pose is not Ht", `${where} row ${index}`);
        if (track && r.ss && r.ss.kept !== true && !(r.sh && r.sh.ok === true)) issue("row: TRACK with neither start kept", `${where} row ${index}`);

        // --- the count
        if (track) extra.trackAllLoops++;
        if (!isCounted(r.loop)) return;
        extra.processedCounted++;
        // beside: a DETECT frame's pose against SIFT. It is no accepted step and enters no count of the rule.
        if (r.state === "DETECT" && isH(r.H)) {
            extra.detections++;
            const m = est ? est.frames[r.frame] : null;
            if (m && errRms(r.H, m.H).e / m.scale >= LIMIT_TARGET_PX) {
                extra.detectionsFar++;
                detFar.add(r.frame);
            }
        }
        if (!track || !isH(r.Ht)) return;

        rec.accepted++;
        if (r.cross) extra.acceptedCross++;

        // against SIFT's estimate of the frame
        const m = est ? est.frames[r.frame] : null;
        if (!m) {
            rec.unjudgedSteps++;
            unjudged.add(r.frame);
            if (!r.cross) extra.unjudgedStepsNotCross++;
        } else {
            const { e, badW } = errRms(r.Ht, m.H);
            if (badW) issue("distance: a grid point with w not above 0 (SIFT)", `${where} k ${r.k}`);
            if (!Number.isFinite(e)) issue("distance: e is not finite (SIFT)", `${where} k ${r.k}`);
            const eT = e / m.scale;
            const isFar = eT >= LIMIT_TARGET_PX;
            if (isFar !== e >= LIMIT_TARGET_PX * m.scale) formDisagreements++;
            margin("siftTargetPx", Math.abs(eT - LIMIT_TARGET_PX), `${where} k ${r.k}`);
            if (inRule) margin("siftTargetPxRule", Math.abs(eT - LIMIT_TARGET_PX), `${where} k ${r.k}`);
            if (extra.maxSiftTargetPx === null || eT > extra.maxSiftTargetPx) {
                extra.maxSiftTargetPx = eT;
                extra.maxSiftTargetPxAt = r.k;
            }
            if (isFar) {
                rec.farSteps++;
                far.add(r.frame);
                if (!r.cross) {
                    rec.farStepsNotCross++;
                    farNotCross.add(r.frame);
                }
            }
        }

        // exit-board: against the reference R1 of the frame
        if (isBoard) {
            const ref = reference.frames[r.frame];
            rec.board.accepted++;
            if (!ref) {
                issue("reference: no R1 for an accepted step's frame", `${where} k ${r.k}`);
                return;
            }
            const { e, badW } = errRms(r.Ht, ref.R1);
            if (badW) issue("distance: a grid point with w not above 0 (R1)", `${where} k ${r.k}`);
            if (!Number.isFinite(e)) issue("distance: e is not finite (R1)", `${where} k ${r.k}`);
            const eT = e / ref.scale;
            const over = e - ref.limit;
            const isLarge = e >= ref.limit && over >= ref.refErr;
            const isUndecided = Math.abs(over) < ref.refErr;
            if (eT >= LIMIT_TARGET_PX !== e >= ref.limit) formDisagreements++;
            margin("boardLimit", Math.abs(over), `${where} k ${r.k}`);
            margin("boardLargeEdge", Math.abs(over - ref.refErr), `${where} k ${r.k}`);
            margin("boardUndecidedEdge", Math.abs(Math.abs(over) - ref.refErr), `${where} k ${r.k}`);
            if (rec.board.maxTargetPx === null || eT > rec.board.maxTargetPx) {
                rec.board.maxTargetPx = eT;
                extra.board.maxTargetPxAt = r.k;
            }
            if (e >= ref.limit) extra.board.atOrOverLimit++;
            if (isLarge) {
                rec.board.large++;
                large.add(r.frame);
                if (!r.cross) extra.board.largeNotCross++;
                extra.board.largeSteps.push({ k: r.k, loop: r.loop, frame: r.frame, cross: r.cross, targetPx: eT, e, limit: ref.limit, refErr: ref.refErr });
            }
            if (isUndecided) {
                rec.board.undecided++;
                undecided.add(r.frame);
                if (over >= 0) extra.board.undecidedAbove++;
                else extra.board.undecidedBelow++;
            }
            if (isLarge && isUndecided) issue("board: a step both large and undecided", `${where} k ${r.k}`);
        }
    });

    const sorted = (set) => [...set].sort((a, b) => a - b);
    rec.farFrames = sorted(far);
    extra.signature = signature.digest("hex");
    extra.detectionsFarFrames = sorted(detFar);
    extra.farFramesNotCross = sorted(farNotCross);
    extra.unjudgedFrames = sorted(unjudged);
    if (isBoard) {
        extra.board.largeFrames = sorted(large);
        extra.board.undecidedFrames = sorted(undecided);
    }
    return { rec, extra };
}

// The *.steps.jsonl rows against the frame rows: one row per accepted TRACK step, the same pose.
function checkSteps(where, frameRows, stepRows, arm, seed) {
    const byK = new Map();
    for (const r of frameRows) if (r.state === "TRACK") byK.set(r.k, r);
    if (stepRows.length !== byK.size) issue("steps: not one row per accepted TRACK step", `${where}: ${stepRows.length} step rows, ${byK.size} TRACK frames`);
    for (const s of stepRows) {
        const r = byK.get(s.index);
        if (!r) {
            issue("steps: a step row with no TRACK frame at its index", `${where} index ${s.index}`);
            continue;
        }
        if (!sameH(s.H, r.Ht)) issue("steps: H is not the frame row's Ht", `${where} index ${s.index}`);
        if (s.loop !== r.loop || s.frame !== r.frame || s.cross !== r.cross) issue("steps: loop, frame or cross differ from the frame row", `${where} index ${s.index}`);
        if (s.arm !== arm || s.seed !== seed) issue("steps: arm or seed is not the file's", `${where} index ${s.index}`);
        const kept = r.ss && r.ss.kept === true ? "second" : "shipped";
        if (s.kept !== kept) issue("steps: kept differs from the frame row's ss.kept", `${where} index ${s.index}`);
    }
}

// ---------------------------------------------------------------------------
// The mirrored frames
// ---------------------------------------------------------------------------

function sameOutcome(a, b) {
    if (!a || !b) return false;
    return ["ok", "loss", "inliers", "observed", "attempted", "rms"].every((f) => a[f] === b[f]);
}

function countMirror(clip, heldOfS) {
    const file = path.join(MIRROR, `${clip}.every.s1.mirror.jsonl`);
    if (!fs.existsSync(file)) {
        issue("mirror file missing", clip);
        return null;
    }
    const { rows, sha } = readJsonl(file);
    const F = CLIPS[clip].frames;
    const out = {
        json: { states: 0, shipped: 0, second: 0, secondWhereShippedRefused: 0 },
        beside: {
            sha,
            rowsAllLoops: rows.length,
            crossStates: 0,
            realAccepted: 0,
            both: 0,
            shippedOnly: 0,
            secondOnly: 0,
            neither: 0,
            secondWhereShippedRefusedNotCross: 0,
            secondWhereShippedRefusedFrames: [],
            // W would run the second start where the shipped one is refused or accepted with 13 inliers or fewer
            wWouldRun: 0,
            wWouldRunSecondAccepted: 0,
            wSecondKeptOverShipped: 0, // shipped accepted with <= 13 inliers and the second accepted with more
            secondWhereRealRefused: 0,
            allLoops: { states: rows.length, shipped: 0, second: 0, secondWhereShippedRefused: 0 },
        },
    };
    const seen = new Set();
    for (const r of rows) {
        const where = `${clip} mirror k ${r.k}`;
        if (r.clip !== `${clip}.mp4`) issue("mirror: clip is not the file's", where);
        if (r.seed !== 1) issue("mirror: seed is not 1", where);
        if (r.k !== r.loop * F + r.frame) issue("mirror: k is not loop × frames a loop + frame", where);
        if (seen.has(r.k)) issue("mirror: two rows for one step", where);
        seen.add(r.k);
        for (const f of ["real", "m1", "m2"]) {
            if (!r[f] || typeof r[f].ok !== "boolean") issue("mirror: an outcome without ok", `${where} ${f}`);
        }
        if (heldOfS) {
            const s = heldOfS.get(r.k);
            if (!s) issue("mirror: a row that is no held step of S (every frame, seed 1)", where);
            else {
                if (!sameOutcome(r.real, s.sh)) issue("mirror: real is not S's shipped outcome on that frame", where);
                if (r.cross !== s.cross) issue("mirror: cross differs from S's row", where);
            }
        }
        const m1 = r.m1.ok === true;
        const m2 = r.m2.ok === true;
        if (m1) out.beside.allLoops.shipped++;
        if (m2) out.beside.allLoops.second++;
        if (m2 && !m1) out.beside.allLoops.secondWhereShippedRefused++;
        if (!isCounted(r.loop)) continue;
        out.json.states++;
        if (r.cross) out.beside.crossStates++;
        if (r.real.ok === true) out.beside.realAccepted++;
        if (m1) out.json.shipped++;
        if (m2) out.json.second++;
        if (m1 && m2) out.beside.both++;
        else if (m1) out.beside.shippedOnly++;
        else if (m2) out.beside.secondOnly++;
        else out.beside.neither++;
        if (m2 && !m1) {
            out.json.secondWhereShippedRefused++;
            if (!r.cross) out.beside.secondWhereShippedRefusedNotCross++;
            out.beside.secondWhereShippedRefusedFrames.push({ k: r.k, loop: r.loop, frame: r.frame, cross: r.cross, inliers: r.m2.inliers });
        }
        const wRuns = !m1 || r.m1.inliers <= W_INLIERS;
        if (wRuns) {
            out.beside.wWouldRun++;
            if (m2) out.beside.wWouldRunSecondAccepted++;
            if (m1 && m2 && r.m2.inliers > r.m1.inliers) out.beside.wSecondKeptOverShipped++;
        }
        if (m2 && r.real.ok !== true) out.beside.secondWhereRealRefused++;
    }
    if (heldOfS) {
        for (const k of heldOfS.keys()) if (!seen.has(k)) issue("mirror: a held step of S (every frame, seed 1) without a row", `${clip} k ${k}`);
    }
    return out;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
    selfTest();
    const t0 = Date.now();

    const docs = {
        "00-fissato.md": sha256(fs.readFileSync(path.join(ROOT, "00-fissato.md"))),
        "README-rows.md": sha256(fs.readFileSync(path.join(ROOT, "README-rows.md"))),
    };
    const sift = loadSift();
    const reference = loadReference();

    // The summaries: which runs were written, and the hashes of their rows.
    const names = fs.readdirSync(RUNS).sort();
    const summarised = new Map(); // "tag.sched.arm.sN" -> { framesSha256, stepsSha256, processed, states, acceptedSteps }
    let summaries = 0;
    for (const name of names) {
        if (!name.endsWith(".summary.json")) continue;
        summaries++;
        const [tag, sched] = name.split(".");
        const { json } = readJson(path.join(RUNS, name));
        if (json.fault !== null && json.fault !== undefined) issue("summary: a run with a fault set", name);
        if (json.loops !== LOOPS) issue("summary: loops is not 6", name);
        if (!json.counted || json.counted.firstLoop !== COUNTED_FIRST || json.counted.loopCount !== COUNTED_LAST - COUNTED_FIRST + 1) issue("summary: counted loops are not 1 to 4", name);
        if (!json.clip || json.clip.framesPerLoop !== CLIPS[clipOfTag(tag)]?.frames) issue("summary: frames a loop differ from README-rows.md", name);
        if (!json.schedule || json.schedule.name !== sched) issue("summary: schedule is not the file's", name);
        for (const run of json.runs ?? []) {
            if (typeof run.arm !== "string") {
                if (run.globalRandomReads !== undefined && run.globalRandomReads !== 0) issue("summary: a read of the global Math.random", `${name} seed ${run.seed}`);
                continue;
            }
            const key = `${tag}.${sched}.${run.arm}.s${run.seed}`;
            if (summarised.has(key)) issue("summary: a run listed twice", key);
            summarised.set(key, run);
        }
    }

    const runFiles = new Map(); // key -> { frames: name, steps: name }
    for (const name of names) {
        const m = NAME.exec(name);
        if (!m) {
            if (!name.endsWith(".summary.json")) issue("runs: a file with an unexpected name", name);
            continue;
        }
        const key = `${m[1]}.${m[2]}.${m[3]}.s${m[4]}`;
        if (!runFiles.has(key)) runFiles.set(key, { tag: m[1], sched: m[2], arm: m[3], seed: Number(m[4]) });
        runFiles.get(key)[m[5]] = name;
    }
    for (const key of summarised.keys()) if (!runFiles.has(key)) issue("runs: a summarised run without its rows", key);
    for (const [key, f] of runFiles) {
        if (!summarised.has(key)) issue("runs: rows without a summary entry", key);
        if (!f.frames) issue("runs: no frames file", key);
        if (!f.steps) issue("runs: no steps file", key);
    }

    // The runs the brief and the note name, which the rule and the listing need.
    const expected = [];
    for (const tag of EIGHT) {
        for (const sched of RULE_SCHEDS) {
            for (const arm of ["S", "Z", "W", "Zx", "Wx", "Sp"]) for (const seed of seedsOf(tag)) expected.push(`${tag}.${sched}.${arm}.s${seed}`);
            expected.push(`${tag}.${sched}.B.s1`);
        }
        for (const arm of ["S", "Z", "W", "B"]) expected.push(`${tag}.every.${arm}.s1`);
    }
    for (const tag of QUIET) {
        for (const sched of RULE_SCHEDS) for (const arm of ["S", "Z", "W", "Zx", "Wx", "Sp"]) expected.push(`${tag}.${sched}.${arm}.s1`);
        for (const arm of ["S", "Z", "W"]) expected.push(`${tag}.every.${arm}.s1`);
    }
    for (const key of expected) if (!runFiles.has(key)) issue("runs: an expected run is missing", key);

    const order = (a, b) =>
        TAG_ORDER.indexOf(a.tag) - TAG_ORDER.indexOf(b.tag) ||
        SCHED_ORDER.indexOf(a.sched) - SCHED_ORDER.indexOf(b.sched) ||
        ARM_ORDER.indexOf(a.arm) - ARM_ORDER.indexOf(b.arm) ||
        a.seed - b.seed;
    const todo = [...runFiles.values()].filter((f) => f.frames).sort(order);
    for (const f of todo) {
        if (!TAG_ORDER.includes(f.tag)) issue("runs: an unknown tag", f.tag);
        if (!ARM_ORDER.includes(f.arm)) issue("runs: an unknown arm", f.arm);
    }

    const records = []; // { rec, extra }
    const heldOfS = new Map(); // clip -> Map(k -> { sh, cross }) for the every-frame, seed 1 run of S
    let bytes = 0;
    let hashChecked = 0;
    let stepFilesChecked = 0;
    todo.forEach((f, i) => {
        const key = `${f.tag}.${f.sched}.${f.arm}.s${f.seed}`;
        const { rows, sha, bytes: b } = readJsonl(path.join(RUNS, f.frames));
        bytes += b;
        const sum = summarised.get(key);
        if (sum) {
            hashChecked++;
            if (sum.framesSha256 !== sha) issue("runs: the frames file's SHA-256 is not the summary's", key);
            if (sum.processed !== rows.length) issue("runs: the rows are not the summary's processed frames", `${key}: ${rows.length} against ${sum.processed}`);
            const track = rows.reduce((n, r) => n + (r.state === "TRACK" ? 1 : 0), 0);
            if (sum.states && sum.states.TRACK !== track) issue("runs: TRACK rows are not the summary's", `${key}: ${track} against ${sum.states.TRACK}`);
        }
        if (!CLIPS[clipOfTag(f.tag)]) return;
        const out = countRun(f.tag, f.sched, f.arm, f.seed, rows, sift, reference);
        records.push(out);
        if (f.sched === "every" && f.arm === "S" && f.seed === 1 && !f.tag.includes("@")) {
            const held = new Map();
            for (const r of rows) if (r.held === true) held.set(r.k, { sh: r.sh, cross: r.cross });
            heldOfS.set(f.tag, held);
        }
        if (WITH_STEPS && f.steps) {
            const st = readJsonl(path.join(RUNS, f.steps));
            bytes += st.bytes;
            stepFilesChecked++;
            if (sum && sum.stepsSha256 !== st.sha) issue("runs: the steps file's SHA-256 is not the summary's", key);
            checkSteps(key, rows, st.rows, f.arm, f.seed);
        }
        if ((i + 1) % 50 === 0 || i + 1 === todo.length) process.stderr.write(`  ${i + 1} of ${todo.length} runs, ${(bytes / 1e9).toFixed(2)} GB, ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
    });

    // ---- the mirrored frames
    const mirror = {};
    const mirrorBeside = {};
    for (const clip of EIGHT) {
        const m = countMirror(clip, heldOfS.get(clip) ?? null);
        if (!m) continue;
        mirror[clip] = m.json;
        mirrorBeside[clip] = m.beside;
        if (!heldOfS.has(clip)) issue("mirror: no every-frame, seed 1 run of S to check the rows against", clip);
    }
    const mirrorSum = (pick) => EIGHT.reduce((n, clip) => n + (mirror[clip] ? pick(clip) : 0), 0);
    const mirrorExtraAll = mirrorSum((clip) => mirror[clip].secondWhereShippedRefused);
    const mirrorExtraNotCross = mirrorSum((clip) => mirrorBeside[clip].secondWhereShippedRefusedNotCross);

    // ---- the safety part
    const byKey = new Map();
    for (const o of records) byKey.set(`${o.rec.tag}.${o.rec.sched}.${o.rec.arm}.s${o.rec.seed}`, o);
    const get = (tag, sched, arm, seed) => byKey.get(`${tag}.${sched}.${arm}.s${seed}`) ?? null;
    const FAR_CLIPS = [...SIX, "exit", ...QUIET]; // every clip run but exit-board

    const safety = {};
    const safetyBeside = {};
    for (const arm of RULE_ARMS) {
        safety[arm] = {};
        safetyBeside[arm] = {};
        for (const sched of RULE_SCHEDS) {
            let large = 0;
            let largeNotCross = 0;
            let undecided = 0;
            const largePerSeed = [];
            for (const seed of seedsOf("exit-board")) {
                const o = get("exit-board", sched, arm, seed);
                if (!o) {
                    issue("safety: an exit-board run is missing", `${arm} ${sched} seed ${seed}`);
                    continue;
                }
                large += o.rec.board.large;
                largeNotCross += o.extra.board.largeNotCross;
                undecided += o.rec.board.undecided;
                largePerSeed.push(o.rec.board.large);
            }
            const more = [];
            const moreDetail = [];
            const moreAgainstSp = [];
            const moreNotCross = [];
            const fewer = [];
            const newFrames = [];
            const unionRows = [];
            let pairs = 0;
            let unjudgedMore = 0;
            for (const clip of FAR_CLIPS) {
                const unionArm = new Set();
                const unionS = new Set();
                for (const seed of seedsOf(clip)) {
                    const a = get(clip, sched, arm, seed);
                    const s = get(clip, sched, "S", seed);
                    if (!a || !s) {
                        issue("safety: a run is missing", `${clip} ${sched} ${arm} or S, seed ${seed}`);
                        continue;
                    }
                    pairs++;
                    const na = a.rec.farFrames.length;
                    const ns = s.rec.farFrames.length;
                    if (na > ns) {
                        more.push(`${clip} seed ${seed}: ${arm} ${na} > S ${ns}`);
                        moreDetail.push(`${clip} seed ${seed}: ${arm} on frames ${a.rec.farFrames.join(" ")}; S on frames ${s.rec.farFrames.join(" ") || "none"}`);
                    }
                    const p = get(clip, sched, "Sp", seed);
                    if (!p) issue("safety: an Sp run is missing", `${clip} ${sched} seed ${seed}`);
                    else if (na > p.rec.farFrames.length) moreAgainstSp.push(`${clip} seed ${seed}: ${arm} ${na} > Sp ${p.rec.farFrames.length}`);
                    if (na < ns) fewer.push(`${clip} seed ${seed}: ${arm} ${na} < S ${ns}`);
                    const nax = a.extra.farFramesNotCross.length;
                    const nsx = s.extra.farFramesNotCross.length;
                    if (nax > nsx) moreNotCross.push(`${clip} seed ${seed}: ${arm} ${nax} > S ${nsx}`);
                    const inS = new Set(s.rec.farFrames);
                    const fresh = a.rec.farFrames.filter((f) => !inS.has(f));
                    if (fresh.length) newFrames.push(`${clip} seed ${seed}: ${fresh.join(" ")}`);
                    if (a.extra.unjudgedFrames.length > s.extra.unjudgedFrames.length) unjudgedMore++;
                    for (const f of a.rec.farFrames) unionArm.add(f);
                    for (const f of s.rec.farFrames) unionS.add(f);
                }
                unionRows.push({ clip, arm: unionArm.size, S: unionS.size, more: unionArm.size > unionS.size, fresh: [...unionArm].filter((f) => !unionS.has(f)).sort((x, y) => x - y) });
            }
            // Z and W: the second start is tried on every held state. Zx and Wx run none across the loop.
            const mirrorExtra = arm === "Zx" || arm === "Wx" ? mirrorExtraNotCross : mirrorExtraAll;
            safety[arm][sched] = { large, more, mirrorExtra, holds: large === 0 && more.length === 0 && mirrorExtra === 0 };
            safetyBeside[arm][sched] = {
                pairs,
                largePerSeed,
                largeNotCross,
                undecided,
                fewer,
                moreDetail,
                moreAgainstSp,
                moreNotCross,
                newFrames,
                unionRows,
                unjudgedMore,
                mirrorExtraAllStates: mirrorExtraAll,
                mirrorExtraNotCross,
                holdsWithoutCross: largeNotCross === 0 && moreNotCross.length === 0 && mirrorExtraNotCross === 0,
                holdsIfNoNewFrame: large === 0 && newFrames.length === 0 && mirrorExtra === 0,
                holdsOnUnion: large === 0 && unionRows.every((u) => !u.more) && mirrorExtra === 0,
            };
        }
    }

    // ---- choices
    const otherReadings = [];
    for (const arm of RULE_ARMS) {
        for (const sched of RULE_SCHEDS) {
            const h = safety[arm][sched].holds;
            const b = safetyBeside[arm][sched];
            if (b.holdsOnUnion !== h) otherReadings.push(`${arm} ${sched} ${b.holdsOnUnion ? "would hold" : "would not hold"} on the union of the seeds`);
            if (b.holdsIfNoNewFrame !== h) otherReadings.push(`${arm} ${sched} ${b.holdsIfNoNewFrame ? "would hold" : "would not hold"} under 'no far frame that S lacks'`);
        }
    }
    const unjudgedTotal = records.reduce((n, o) => n + o.rec.unjudgedSteps, 0);
    const choices = [
        "exit-board runs carry the SIFT count too (farSteps, farFrames, farStepsNotCross, unjudgedSteps are against out/sift/exit-board.json): 00-fissato.md gives that count beside and it decides nothing; the alternative is to leave those four fields empty on exit-board runs. The reference count is in `board`.",
        "Runs whose tag has an '@' are left out of `runs`, `mirror` and `safety`; they are counted the same way into recount-b-extra.json (`besideRuns`) and listed in recount-b.txt. The alternative is to list them in `runs`.",
        `Large and undecided are computed in frame px as README-rows.md writes them (limit = (5/0.45) × the scale of R1; large: e >= limit and e − limit >= refErr; undecided: |e − limit| < refErr). 00-fissato.md states the first condition in target px (e ÷ scale >= 11.11); the two forms were both evaluated on every step and differ on ${formDisagreements}.`,
        `mirrorExtra for Zx and Wx counts the mirrored states where the shipped start is refused and the second start accepted, leaving out the states across the loop (${mirrorExtraNotCross}), because Zx and Wx run no second start there, so those acceptances are not the arm's; the alternative is the count on every held state, as for Z and W (${mirrorExtraAll}). ${mirrorExtraNotCross === mirrorExtraAll ? "The two are equal here" : "The two differ here"}; holds for Zx and Wx ${(mirrorExtraNotCross === 0) === (mirrorExtraAll === 0) ? "does not depend on the choice" : "DEPENDS on the choice"}.`,
        "In the mirrored part, 'the shipped start is refused' is read on the mirrored frame (m1.ok false), not on the frame itself (`real`); the alternative, the second start accepted on the mirrored frame where the shipped start was refused on the real frame, is given beside in recount-b.txt.",
        "Every arm, Zx and Wx too, is compared with S on the same seed; the alternative baseline is Sp, and the same comparison against Sp is given beside for every arm in recount-b.txt. It decides nothing.",
        "An accepted step is a row with state TRACK (its pose is Ht); a DETECT frame's pose (H) is not counted, far or not.",
        "Beside only: a DETECT frame's pose (field H) is measured against SIFT as if it were in Ht's units (target px to frame px at the processing size); README-rows.md does not say so. The count ('det far' in recount-b.txt) enters nothing.",
        `The far-pose condition compares counts of distinct far frames (clip, frame index) per clip, schedule and seed: the arm's count against S's. The alternative readings are given beside for each arm and schedule in recount-b.txt: the same on the union of the seeds, and 'no far frame that S lacks on the same seed'. Cells whose outcome would change under one of them: ${otherReadings.length ? otherReadings.join("; ") : "none"}.`,
        `An accepted step on a frame without a SIFT estimate would be unjudged and enter neither side of that comparison; every frame of every clip has an estimate, so the unjudged steps are ${unjudgedTotal} in all.`,
        "The far-pose condition is applied to the six clips and exit with seeds 1 to 8 and to the four quiet clips with seed 1, on D15 and D25 only; the every-frame runs, B, Z0 and Sp enter the listing and not the rule.",
        "The steps across the loop are taken from the row's `cross` field, checked on every row against prev, cur and the loop's first frame.",
        "The scale of an estimate is computed from the analytic partial derivatives of the map at (255.5, 319.5), not by finite differences.",
        "`large` in `safety` is the total of large accepted steps on the counted loops over seeds 1 to 8 (steps, not distinct frames); undecided steps are not large and are given beside.",
    ];

    // ---- write
    const ruleRuns = records.filter((o) => !o.rec.tag.includes("@")).map((o) => o.rec);
    const besideRuns = records.filter((o) => o.rec.tag.includes("@"));
    const json = { runs: ruleRuns, mirror, safety, choices };
    fs.writeFileSync(path.join(HERE, "recount-b.json"), JSON.stringify(json, null, 1) + "\n");

    const issuesOut = [...issues].map(([kind, it]) => ({ kind, count: it.count, examples: it.examples }));
    const extraJson = {
        docs,
        inputs: {
            runFiles: todo.length,
            summaries,
            hashChecked,
            stepFilesChecked,
            bytes,
            referenceSha256: reference.sha,
            sift: Object.fromEntries(Object.entries(sift).map(([clip, s]) => [clip, { sha256: s.sha, frames: s.count, withoutEstimate: s.none }])),
            mirror: Object.fromEntries(Object.entries(mirrorBeside).map(([clip, m]) => [clip, { sha256: m.sha, rows: m.rowsAllLoops }])),
        },
        issues: issuesOut,
        margins,
        formDisagreements,
        runsExtra: records.filter((o) => !o.rec.tag.includes("@")).map((o) => o.extra),
        besideRuns: besideRuns.map((o) => ({ ...o.rec, extra: o.extra })),
        mirrorBeside,
        safetyBeside,
    };
    fs.writeFileSync(path.join(HERE, "recount-b-extra.json"), JSON.stringify(extraJson, null, 1) + "\n");

    fs.writeFileSync(path.join(HERE, "recount-b.txt"), report({ docs, sift, reference, todo, summaries, hashChecked, stepFilesChecked, bytes, issuesOut, records, mirror, mirrorBeside, safety, safetyBeside, choices, get, FAR_CLIPS, mirrorExtraAll, mirrorExtraNotCross }));
    process.stderr.write(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s; ${issuesOut.length} kinds of issue\n`);
}

// ---------------------------------------------------------------------------
// The readable report
// ---------------------------------------------------------------------------

function report(d) {
    const L = [];
    const pad = (v, n) => String(v).padStart(n);
    const padE = (v, n) => String(v).padEnd(n);
    const fx = (v, n = 3) => (v === null || v === undefined ? "–" : v.toFixed(n));
    const list = (a) => (a.length ? a.join(" ") : "–");

    L.push("RECOUNT B: the wrong poses, the mirrored frames and the safety part");
    L.push("An independent count from the saved rows. Definitions: 00-fissato.md section 2 and README-rows.md.");
    L.push("Counted loops: 1 to 4 of six. An accepted step: a row with state TRACK, its pose the field Ht.");
    L.push(`Limit: 5 / 0.45 = ${LIMIT_TARGET_PX} target px.`);
    L.push("");

    L.push("0. INPUTS AND ROW CHECKS");
    L.push(`   00-fissato.md   sha256 ${d.docs["00-fissato.md"]}`);
    L.push(`   README-rows.md  sha256 ${d.docs["README-rows.md"]}`);
    L.push(`   s3-reference.json sha256 ${d.reference.sha} (490 frames, each with R1 and refErr)`);
    L.push(`   runs: ${d.todo.length} frames files read (${(d.bytes / 1e9).toFixed(2)} GB with the steps files), ${d.summaries} summaries;`);
    L.push(`         ${d.hashChecked} frames files hashed against their summary's framesSha256; ${d.stepFilesChecked} steps files read and checked row by row against the frame rows.`);
    L.push("   SIFT estimates, frames without one (fewer than 12 inliers):");
    for (const [clip, s] of Object.entries(d.sift)) L.push(`      ${padE(clip, 22)} ${pad(s.none, 5)} of ${pad(s.count, 5)}`);
    L.push(`   closest approach of any decision to its limit (so that no count hangs on the order of the arithmetic):`);
    L.push(`      |e/scale − 11.11| against SIFT, least over every judged step: ${margins.siftTargetPx.min} target px at ${margins.siftTargetPx.at}`);
    L.push(`      the same on the runs that part 2 (b) reads (D15 and D25; S, Z, W, Zx, Wx):  ${margins.siftTargetPxRule.min} target px at ${margins.siftTargetPxRule.at}`);
    L.push(`      |e − limit| against R1, least over every exit-board step:      ${margins.boardLimit.min} frame px at ${margins.boardLimit.at}`);
    L.push(`      |(e − limit) − refErr|, the edge of large:                     ${margins.boardLargeEdge.min} frame px at ${margins.boardLargeEdge.at}`);
    L.push(`      ||e − limit| − refErr|, the edge of undecided:                 ${margins.boardUndecidedEdge.min} frame px at ${margins.boardUndecidedEdge.at}`);
    L.push(`      steps on which "e/scale >= 5/0.45" and "e >= (5/0.45)·scale" differ: ${formDisagreements}`);
    L.push("   beside: arm S on D15 against arm S on D25, seeds whose processed frames, states and poses are all the same (the two schedules then give S one run):");
    for (const clip of [...EIGHT, ...QUIET]) {
        const same = seedsOf(clip).filter((seed) => {
            const a = d.get(clip, "D15", "S", seed);
            const b = d.get(clip, "D25", "S", seed);
            return a && b && a.extra.signature === b.extra.signature;
        });
        L.push(`      ${padE(clip, 22)} ${same.length} of ${seedsOf(clip).length}`);
    }
    if (d.issuesOut.length === 0) {
        L.push("   contradictions with README-rows.md, missing files: none found by the checks in recount-b.mjs.");
    } else {
        L.push("   CONTRADICTIONS OR MISSING FILES:");
        for (const it of d.issuesOut) {
            L.push(`      ${it.kind}: ${it.count}`);
            for (const ex of it.examples) L.push(`         e.g. ${ex}`);
        }
    }
    L.push("");

    // 1
    L.push("1. EXIT-BOARD: every accepted step on the counted loops against the reference R1 of its frame");
    L.push("   large: e >= limit and e − limit >= refErr.  undecided: |e − limit| < refErr.  limit = (5/0.45) × the scale of R1, frame px.");
    L.push("   max: the largest e ÷ scale of R1, target px, and the timeline index k of that step.");
    L.push("   beside: 'at/over' = steps with e >= limit (large or undecided-above); 'und+'/'und−' = undecided at or above / below the limit.");
    L.push("");
    L.push("   sched arm seed accepted large undecided        max px     at k | at/over und+ und−  large frames");
    for (const o of d.records) {
        if (o.rec.tag !== "exit-board") continue;
        const b = o.rec.board;
        const x = o.extra.board;
        L.push(`   ${padE(o.rec.sched, 5)} ${padE(o.rec.arm, 3)} ${pad(o.rec.seed, 4)} ${pad(b.accepted, 8)} ${pad(b.large, 5)} ${pad(b.undecided, 9)} ${pad(fx(b.maxTargetPx, 6), 13)} ${pad(x.maxTargetPxAt ?? "–", 8)} | ${pad(x.atOrOverLimit, 7)} ${pad(x.undecidedAbove, 4)} ${pad(x.undecidedBelow, 4)}  ${list(x.largeFrames)}`);
    }
    L.push("");
    const anyLarge = d.records.filter((o) => o.rec.tag === "exit-board" && o.rec.board.large > 0);
    if (anyLarge.length) {
        L.push("   every large step (k, loop, frame, across the loop, target px, e, limit, refErr):");
        for (const o of anyLarge) {
            for (const s of o.extra.board.largeSteps) L.push(`      ${o.rec.sched} ${o.rec.arm} s${o.rec.seed}: k ${s.k} loop ${s.loop} frame ${s.frame} cross ${s.cross} ${fx(s.targetPx, 4)} px (e ${fx(s.e, 4)}, limit ${fx(s.limit, 4)}, refErr ${fx(s.refErr, 4)})`);
        }
    } else {
        L.push("   no run of exit-board has a large step.");
    }
    L.push("");

    // 2
    L.push("2. THE OTHER CLIPS: every accepted step on the counted loops against SIFT's estimate of its frame");
    L.push("   far: e ÷ the scale of the estimate >= 5/0.45 target px.  unjudged: the frame has no estimate.");
    L.push("   'far¬x' = far steps leaving out the steps across the loop;  'fr' = distinct far frames;  'fr¬x' = the same leaving out the steps across the loop.");
    L.push("   beside: 'det' = DETECT frames on the counted loops; 'det far' = those whose pose (H) is far from SIFT's estimate. They are no accepted steps and enter no count of the rule.");
    L.push("   exit-board is listed last: its SIFT count is beside and decides nothing.");
    L.push("");
    const line = (o) =>
        `   ${padE(o.rec.tag, 22)} ${padE(o.rec.sched, 5)} ${padE(o.rec.arm, 3)} ${pad(o.rec.seed, 4)} ${pad(o.rec.accepted, 8)} ${pad(o.rec.farSteps, 5)} ${pad(o.rec.farStepsNotCross, 5)} ${pad(o.rec.farFrames.length, 4)} ${pad(o.extra.farFramesNotCross.length, 5)} ${pad(o.rec.unjudgedSteps, 8)} ${pad(fx(o.extra.maxSiftTargetPx, 3), 12)} ${pad(o.extra.detections, 5)} ${pad(o.extra.detectionsFar, 7)}  ${list(o.rec.farFrames)}`;
    const head = "   clip                   sched arm seed accepted   far far¬x   fr  fr¬x unjudged       max px   det det far  distinct far frames";
    L.push(head);
    for (const o of d.records) if (o.rec.tag !== "exit-board" && !o.rec.tag.includes("@")) L.push(line(o));
    L.push("");
    L.push("   exit-board against SIFT (beside):");
    L.push(head);
    for (const o of d.records) if (o.rec.tag === "exit-board") L.push(line(o));
    L.push("");
    L.push("   pinball-bench-table@41 (a sensitivity beside, left out of the rule and of recount-b.json's runs):");
    L.push(head);
    for (const o of d.records) if (o.rec.tag.includes("@")) L.push(line(o));
    for (const sched of RULE_SCHEDS) {
        for (const arm of RULE_ARMS) {
            const more = [];
            for (const seed of seedsOf("pinball-bench-table")) {
                const a = d.get("pinball-bench-table@41", sched, arm, seed);
                const b = d.get("pinball-bench-table@41", sched, "S", seed);
                if (!a || !b) more.push(`seed ${seed}: a run is missing`);
                else if (a.rec.farFrames.length > b.rec.farFrames.length) more.push(`seed ${seed}: ${arm} ${a.rec.farFrames.length} > S ${b.rec.farFrames.length}`);
            }
            L.push(`   beside, pinball-bench-table@41 ${sched} ${arm}: seeds with more distinct far frames than S at 41 ms: ${more.length ? more.join("; ") : "none"}`);
        }
    }
    L.push("");
    const unj = d.records.filter((o) => o.rec.unjudgedSteps > 0);
    L.push(`   runs with unjudged steps: ${unj.length}`);
    for (const o of unj) L.push(`      ${o.rec.tag} ${o.rec.sched} ${o.rec.arm} s${o.rec.seed}: ${o.rec.unjudgedSteps} steps on frames ${list(o.extra.unjudgedFrames)}`);
    L.push("");

    // 3
    L.push("3. THE MIRRORED FRAMES, per clip, on the counted loops (every frame, seed 1, the held steps of S)");
    L.push("   states: held states;  shipped: m1 accepted;  second: m2 accepted;  2nd∧¬ship: m2 accepted where m1 is refused.");
    L.push("   beside: 'cross' = states across the loop;  '¬x' = 2nd∧¬ship leaving those out;  'W runs' = states where m1 is refused or accepted with 13 inliers or fewer, and m2 accepted among them;");
    L.push("           'real ok' = the shipped start accepted on the frame itself;  '2nd∧¬real' = m2 accepted where the shipped start was refused on the frame itself.");
    L.push("");
    L.push("   clip                    states shipped second 2nd∧¬ship | cross   ¬x  W runs  W 2nd ok  real ok 2nd∧¬real  all-loops: states shipped second 2nd∧¬ship");
    const tot = { states: 0, shipped: 0, second: 0, secondWhereShippedRefused: 0 };
    for (const clip of EIGHT) {
        const m = d.mirror[clip];
        const b = d.mirrorBeside[clip];
        if (!m) {
            L.push(`   ${padE(clip, 22)} MISSING`);
            continue;
        }
        for (const f of Object.keys(tot)) tot[f] += m[f];
        L.push(`   ${padE(clip, 22)} ${pad(m.states, 7)} ${pad(m.shipped, 7)} ${pad(m.second, 6)} ${pad(m.secondWhereShippedRefused, 9)} | ${pad(b.crossStates, 5)} ${pad(b.secondWhereShippedRefusedNotCross, 4)} ${pad(b.wWouldRun, 7)} ${pad(b.wWouldRunSecondAccepted, 9)} ${pad(b.realAccepted, 8)} ${pad(b.secondWhereRealRefused, 9)}  ${pad(b.allLoops.states, 17)} ${pad(b.allLoops.shipped, 7)} ${pad(b.allLoops.second, 6)} ${pad(b.allLoops.secondWhereShippedRefused, 9)}`);
    }
    L.push(`   ${padE("the eight", 22)} ${pad(tot.states, 7)} ${pad(tot.shipped, 7)} ${pad(tot.second, 6)} ${pad(tot.secondWhereShippedRefused, 9)}`);
    for (const clip of EIGHT) {
        const b = d.mirrorBeside[clip];
        if (!b || !b.secondWhereShippedRefusedFrames.length) continue;
        L.push(`   ${clip}: the second start accepted where the shipped is refused, on the mirrored frame:`);
        for (const s of b.secondWhereShippedRefusedFrames) L.push(`      k ${s.k} loop ${s.loop} frame ${s.frame} cross ${s.cross} inliers ${s.inliers}`);
    }
    if (tot.shipped === 0 && tot.second === 0) L.push("   Both are 0: the test passes but shows little (00-fissato.md, 'Che cosa contare' 4).");
    L.push("");

    // 4
    L.push("4. THE RULE'S PART 2 (SAFETY), per arm and schedule, as 00-fissato.md section 2 reads it");
    L.push("   (a) exit-board: no accepted step of the arm is large, with any seed, on the counted loops.");
    L.push("   (b) far poses: on every clip run but exit-board (the six and exit, seeds 1 to 8; the four quiet, seed 1), per seed,");
    L.push("       the arm's distinct far frames are not more than S's with the same seed. The steps across the loop are kept in.");
    L.push("   (c) mirrored: no state where the shipped start is refused and the second start accepted.");
    L.push("   Z and W decide; Zx and Wx are beside and decide nothing.");
    L.push("");
    for (const arm of RULE_ARMS) {
        for (const sched of RULE_SCHEDS) {
            const s = d.safety[arm][sched];
            const b = d.safetyBeside[arm][sched];
            L.push(`   ${arm} on ${sched}: ${s.holds ? "HOLDS" : "DOES NOT HOLD"}${arm === "Zx" || arm === "Wx" ? "  (beside)" : ""}`);
            L.push(`      (a) large steps on exit-board over the seeds: ${s.large}  (per seed: ${b.largePerSeed.join(" ")}; undecided steps: ${b.undecided})  ${s.large === 0 ? "ok" : "FAILS"}`);
            L.push(`      (b) pairs of clip and seed compared: ${b.pairs}; with more distinct far frames than S: ${s.more.length}  ${s.more.length === 0 ? "ok" : "FAILS"}`);
            s.more.forEach((m, n) => {
                L.push(`             ${m}`);
                L.push(`                ${b.moreDetail[n]}`);
            });
            L.push(`      (c) mirrored acceptances beyond the shipped start's: ${s.mirrorExtra}  ${s.mirrorExtra === 0 ? "ok" : "FAILS"}`);
            L.push(`      beside: pairs with fewer distinct far frames than S: ${b.fewer.length}${b.fewer.length ? ": " + b.fewer.join("; ") : ""}`);
            L.push(`      beside: far frames of the arm that S does not have on the same seed: ${b.newFrames.length ? b.newFrames.join("; ") : "none"}`);
            L.push(`      beside: on the union of the seeds, clips with more distinct far frames than S: ${b.unionRows.filter((u) => u.more).map((u) => `${u.clip} ${u.arm} > ${u.S}`).join("; ") || "none"}`);
            L.push(`      beside: pairs where the arm has more distinct unjudged frames than S: ${b.unjudgedMore}`);
            L.push(`      beside, other readings of (b): on the union of the seeds → ${b.holdsOnUnion ? "holds" : "does not hold"}; no far frame that S lacks on the same seed → ${b.holdsIfNoNewFrame ? "holds" : "does not hold"}`);
            L.push(`      beside, leaving out the steps across the loop: large ${b.largeNotCross}; pairs with more ${b.moreNotCross.length}${b.moreNotCross.length ? " (" + b.moreNotCross.join("; ") + ")" : ""}; mirrored ${b.mirrorExtraNotCross} → ${b.holdsWithoutCross ? "holds" : "does not hold"}${b.holdsWithoutCross === s.holds ? " (the same outcome)" : " (THE OUTCOME CHANGES)"}`);
            if (arm === "Zx" || arm === "Wx") L.push(`      beside: the mirrored count on every held state, as for Z and W: ${b.mirrorExtraAllStates}`);
            L.push(`      beside, against Sp in place of S: pairs with more distinct far frames: ${b.moreAgainstSp.length}${b.moreAgainstSp.length ? " (" + b.moreAgainstSp.join("; ") + ")" : ""}`);
            L.push("");
        }
    }
    for (const arm of ["Z", "W"]) {
        const both = RULE_SCHEDS.every((sched) => d.safety[arm][sched].holds);
        L.push(`   ${arm}: safety on both D15 and D25: ${both ? "yes" : "no"}`);
    }
    for (const arm of ["Zx", "Wx"]) {
        const both = RULE_SCHEDS.every((sched) => d.safety[arm][sched].holds);
        L.push(`   ${arm} (beside): safety on both D15 and D25: ${both ? "yes" : "no"}`);
    }
    L.push("");

    L.push("   Distinct far frames per clip, schedule and seed (the counts that (b) compares; B and Z0 have seed 1 only):");
    L.push("   clip                   sched seed     S     Z     W    Zx    Wx    Sp     B    Z0");
    const cell = (o) => (o ? pad(o.rec.farFrames.length, 5) : pad("", 5));
    for (const clip of d.FAR_CLIPS) {
        for (const sched of RULE_SCHEDS) {
            for (const seed of seedsOf(clip)) {
                L.push(`   ${padE(clip, 22)} ${padE(sched, 5)} ${pad(seed, 4)} ${ARM_ORDER.map((arm) => cell(d.get(clip, sched, arm, seed))).join(" ")}`);
            }
        }
    }
    L.push("");
    L.push("   The same on the every-frame runs (seed 1; beside: the rule is on D15 and D25), with the frames:");
    L.push("   clip                   sched seed     S     Z     W     B   frames of S | Z | W | B");
    for (const clip of d.FAR_CLIPS) {
        const runs = ["S", "Z", "W", "B"].map((arm) => d.get(clip, "every", arm, 1));
        L.push(`   ${padE(clip, 22)} ${padE("every", 5)} ${pad(1, 4)} ${runs.map(cell).join(" ")}   ${runs.map((o) => (o ? list(o.rec.farFrames) : "?")).join(" | ")}`);
    }
    L.push("");

    L.push("CHOICES");
    d.choices.forEach((c, i) => L.push(`   ${i + 1}. ${c}`));
    L.push("");
    return L.join("\n");
}

main();
