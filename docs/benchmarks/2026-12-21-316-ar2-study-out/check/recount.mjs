// A second pass over ../out/fits.jsonl, written differently from check.mjs, to catch a reading or a
// tallying mistake there. It reads nothing but fits.jsonl. Run from this folder:
//     node recount.mjs > recount.txt
//
// What differs from check.mjs:
//   - the file is read in fixed chunks and split on "\n" by hand (check.mjs uses readline);
//   - every count is kept in one Map keyed by a string (check.mjs filters arrays);
//   - the within-1 test is Math.hypot(ex, ey) <= 1 and the E test is 5 x count >= 4 x inliers;
//   - u_geom is a fourth, textbook computation: plain doubles, raw pixel coordinates, H8 held,
//     J^T W J inverted by Gauss-Jordan with partial pivoting;
//   - the thresholds come from an ascending sort of a Float64Array.
// It prints the rows of D, the rows of A and the three figures of C per share in the same text as
// check.mjs, so that the two outputs can be compared line for line (see the diff in the report).

import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(here, "..", "out", "fits.jsonl");
const SIZE = new Map([
    ["pinball", [512, 640]],
    ["alterra", [640, 480]],
    ["lake", [640, 480]],
    ["flowers", [640, 480]],
    ["tower", [480, 640]],
]);

const tally = new Map();
const add = (key) => tally.set(key, (tally.get(key) ?? 0) + 1);
const get = (key) => tally.get(key) ?? 0;
const rightU = { D: [], all: [] };
const largeFits = [];
let worstUg = 0;

function apply(M, x, y) {
    const w = M[6] * x + M[7] * y + M[8];
    return [(M[0] * x + M[1] * y + M[2]) / w, (M[3] * x + M[4] * y + M[5]) / w, w];
}

// u_geom the textbook way.
function uGeomTextbook(H, inl, W, Hh) {
    const rowsOf = (x, y) => {
        const [px, py, w] = apply(H, x, y);
        return [
            [x / w, y / w, 1 / w, 0, 0, 0, (-px * x) / w, (-px * y) / w],
            [0, 0, 0, x / w, y / w, 1 / w, (-py * x) / w, (-py * y) / w],
        ];
    };
    // [N | I], N = J^T W J
    const aug = [];
    for (let i = 0; i < 8; i++) {
        const row = new Array(16).fill(0);
        row[8 + i] = 1;
        aug.push(row);
    }
    for (const p of inl) {
        for (const r of rowsOf(p.sx, p.sy)) {
            for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) aug[i][j] += p.wt * r[i] * r[j];
        }
    }
    for (let c = 0; c < 8; c++) {
        let best = c;
        for (let i = c + 1; i < 8; i++) if (Math.abs(aug[i][c]) > Math.abs(aug[best][c])) best = i;
        if (aug[best][c] === 0) return Infinity;
        [aug[c], aug[best]] = [aug[best], aug[c]];
        const piv = aug[c][c];
        for (let j = 0; j < 16; j++) aug[c][j] /= piv;
        for (let i = 0; i < 8; i++) {
            if (i === c) continue;
            const f = aug[i][c];
            if (f === 0) continue;
            for (let j = 0; j < 16; j++) aug[i][j] -= f * aug[c][j];
        }
    }
    let sum = 0;
    for (let k = 0; k < 64; k++) {
        const gx = (((k % 8) + 0.5) / 8) * W - 0.5;
        const gy = ((Math.floor(k / 8) + 0.5) / 8) * Hh - 0.5;
        for (const r of rowsOf(gx, gy)) {
            for (let i = 0; i < 8; i++)
                for (let j = 0; j < 8; j++) sum += r[i] * aug[i][8 + j] * r[j];
        }
    }
    return Math.sqrt(sum / 64);
}

function take(text) {
    const o = JSON.parse(text);
    const sets = o.arm === "D" ? ["D", "all"] : ["all"];
    const largeP = o.cls === "large";
    const largeS = o.clsSens === "large";
    for (const s of sets) {
        add(`${s}|lines`);
        add(`${s}|cls|${o.cls}`);
        add(`${s}|clsSens|${o.clsSens}`);
        if (largeP || largeS) add(`${s}|either`);
        if (o.cls === "right") rightU[s].push(o.u === null ? Infinity : o.u);
    }
    if (!(largeP || largeS)) return;
    let within = 0;
    for (const p of o.inl) {
        const [tx, ty] = apply(o.Htrue, p.sx, p.sy);
        if (Math.hypot(p.dx - tx, p.dy - ty) <= 1) within++;
    }
    const cls = 5 * within >= 4 * o.inl.length ? "E" : "W";
    const [W, Hh] = SIZE.get(o.image);
    const ug = uGeomTextbook(o.H, o.inl, W, Hh);
    const rel = Math.abs(ug - o.ug) / o.ug;
    if (rel > worstUg) worstUg = rel;
    largeFits.push({ arm: o.arm, kind: o.kind, cls, u: o.rms * ug });
    const readings = ["either"];
    if (largeP) readings.push("primary");
    if (largeS) readings.push("sensitivity");
    for (const s of sets) {
        for (const reading of readings) {
            for (const img of [o.image, "all five"]) add(`${s}|${reading}|${img}|${cls}|${o.kind}`);
        }
    }
}

// ---- read in chunks, split on "\n" by hand
const hash = crypto.createHash("sha256");
const fd = fs.openSync(FILE, "r");
const chunk = Buffer.allocUnsafe(1 << 22);
let pending = Buffer.alloc(0);
let lines = 0;
let bytes = 0;
for (;;) {
    const got = fs.readSync(fd, chunk, 0, chunk.length, null);
    if (got === 0) break;
    bytes += got;
    const part = chunk.subarray(0, got);
    hash.update(part);
    let from = 0;
    for (;;) {
        const nl = part.indexOf(10, from);
        if (nl < 0) break;
        const piece = part.subarray(from, nl);
        const whole = pending.length > 0 ? Buffer.concat([pending, piece]) : piece;
        pending = Buffer.alloc(0);
        if (whole.length > 0) {
            lines++;
            take(whole.toString("utf8"));
        }
        from = nl + 1;
    }
    if (from < got) pending = Buffer.concat([pending, part.subarray(from)]);
}
fs.closeSync(fd);
if (pending.length > 0) {
    lines++;
    take(pending.toString("utf8"));
}

// ---- print, in the text of check.mjs
const padL = (s, w) => String(s).padStart(w);
const padR = (s, w) => String(s).padEnd(w);
const LABEL = { D: 'arm "D" alone', all: "all arms together" };
console.log(`bytes ${bytes}; lines ${lines}; SHA-256 ${hash.digest("hex")}`);
console.log(
    `largest relative difference of the textbook u_geom from the stored ug, over ${largeFits.length} large fits: ${worstUg.toExponential(3)}`,
);
for (const s of ["D", "all"]) {
    console.log(
        `  ${padR(LABEL[s], 20)}${padL(get(`${s}|lines`), 15)}${padL(get(`${s}|cls|right`), 10)}${padL(get(`${s}|cls|large`), 15)}${padL(get(`${s}|clsSens|large`), 19)}${padL(get(`${s}|either`), 14)}${padL(get(`${s}|cls|small`), 18)}`,
    );
}
const READING = {
    either: "either",
    primary: "primary (cls is large)",
    sensitivity: "sensitivity (clsSens is large)",
};
for (const s of ["D", "all"]) {
    for (const reading of ["either", "primary", "sensitivity"]) {
        console.log(`  ${LABEL[s]}; reading: ${READING[reading]}`);
        for (const img of [...SIZE.keys(), "all five"]) {
            const n = (cls, kind) => get(`${s}|${reading}|${img}|${cls}|${kind}`);
            const ep = n("E", "partial");
            const ef = n("E", "full");
            const wp = n("W", "partial");
            const wf = n("W", "full");
            console.log(
                `    ${padR(img, 12)}${padL(ep, 11)}${padL(ef, 9)}${padL(ep + ef, 7)}${padL(wp, 11)}${padL(wf, 9)}${padL(wp + wf, 7)}${padL(ep + ef + wp + wf, 8)}`,
            );
        }
    }
}
for (const s of ["D", "all"]) {
    const u = Float64Array.from(rightU[s]).sort();
    const N = u.length;
    const mine = largeFits.filter((f) => s === "all" || f.arm === "D");
    for (const share of [0, 0.001, 0.01]) {
        const idx = Math.floor(share * N);
        const t = u[N - 1 - idx];
        let above = 0;
        for (let i = N - 1; i >= 0 && u[i] > t; i--) above++;
        const cell = new Map();
        let refused = 0;
        for (const f of mine) {
            if (!(f.u > t)) continue;
            refused++;
            const k = `${f.cls} ${f.kind}`;
            cell.set(k, (cell.get(k) ?? 0) + 1);
        }
        const c = (k) => cell.get(k) ?? 0;
        console.log(`    s = ${share}: index floor(s x N) = ${idx}; t = ${t}`);
        console.log(`      right fits refused: ${above} of ${N}`);
        console.log(
            `      large fits refused: ${refused} of ${mine.length}: E partial ${c("E partial")}, E full ${c("E full")}, W partial ${c("W partial")}, W full ${c("W full")}`,
        );
    }
}
