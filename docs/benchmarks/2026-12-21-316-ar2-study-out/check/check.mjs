// Independent recomputation of a few figures from ONE file: ../out/fits.jsonl.
// Nothing else is read. Plain Node, no packages. Run from this folder:
//     node check.mjs > output.txt
//
// What is recomputed, each from the definitions the checker was given and from nothing else:
//   A. the count of inliers within 1 px of their true place (Htrue), and from it the E and W classes
//      of every large fit;
//   B. u_geom, and u = rms x u_geom, of every large fit and of every right fit marked sample: true;
//   C. the curve of u as a verdict at three shares of right fits refused;
//   D. plain counts.
//
// u_geom is computed three ways here, all written for this check:
//   (1) "QR": plain doubles; coordinates normalised on the inliers (source) and on their places under
//       H (frame); the eight parameters are an orthonormal basis of the complement of H as a 9-vector
//       (Householder reflector); the weighted Jacobian is reduced by Householder QR and the grid rows
//       are propagated through R. This is the value reported as "mine".
//   (2) "DD": double-double arithmetic (about 31 digits); raw pixel coordinates, no normalisation;
//       the eight parameters are H0..H7 with H8 held; normal equations J^T W J, LDL^T, grid rows
//       through it.
//   (3) "FD": as (2) but the Jacobian is taken by central differences of the positions themselves
//       (in double-double), and with another parametrisation (the largest of H0..H7 held, H8 free).
//       It does not use the derivative formulas, so it checks them.
// (1) against (2) checks the algebra and the conditioning; (2) against (3) checks the derivatives
// and that the choice of parameters does not matter.
//
// Negative controls: CHECK_NEGATIVE=<name> alters ONE definition on purpose, to show that the
// comparisons below can fail. The output says so in its second line. Names: grid-no-half (the grid
// without its - 0.5), unit-weights (every wt taken as 1 in u_geom), radius-0.9 (within 0.9 px in
// place of within 1 px). Without the variable nothing is altered.

import fs from "node:fs";
import crypto from "node:crypto";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(here, "..", "out", "fits.jsonl");

const NEGATIVE = process.env.CHECK_NEGATIVE ?? "none";
if (!["none", "grid-no-half", "unit-weights", "radius-0.9"].includes(NEGATIVE)) {
    throw new Error(`CHECK_NEGATIVE: unknown name ${NEGATIVE}`);
}
const GRID_OFFSET = NEGATIVE === "grid-no-half" ? 0 : 0.5;
const RADIUS = NEGATIVE === "radius-0.9" ? 0.9 : 1;
const wtOf = NEGATIVE === "unit-weights" ? () => 1 : (p) => p.wt;

const SIZES = {
    pinball: [512, 640],
    alterra: [640, 480],
    lake: [640, 480],
    flowers: [640, 480],
    tower: [480, 640],
};
const IMAGES = Object.keys(SIZES);
const KINDS = ["partial", "full"];
const ARM_SETS = ["D", "all"];
const ARM_SET_LABEL = { D: 'arm "D" alone', all: "all arms together" };

// The grid of an image W x Hh, in target px: point k of 64.
function gridPoint(k, W, Hh) {
    return [
        (((k % 8) + 0.5) / 8) * W - GRID_OFFSET,
        ((Math.floor(k / 8) + 0.5) / 8) * Hh - GRID_OFFSET,
    ];
}

// ---------------------------------------------------------------------------------------------
// double-double arithmetic (Dekker, Knuth; the forms used by the QD library). A value is [hi, lo].
// ---------------------------------------------------------------------------------------------
const SPLITTER = 134217729; // 2^27 + 1

function twoProd(a, b) {
    const p = a * b;
    let t = SPLITTER * a;
    const ah = t - (t - a);
    const al = a - ah;
    t = SPLITTER * b;
    const bh = t - (t - b);
    const bl = b - bh;
    return [p, ah * bh - p + ah * bl + al * bh + al * bl];
}
function quickTwoSum(a, b) {
    const s = a + b;
    return [s, b - (s - a)];
}
function ddAdd(a, b) {
    const s = a[0] + b[0];
    const bb = s - a[0];
    let e = a[0] - (s - bb) + (b[0] - bb);
    const t = a[1] + b[1];
    const tb = t - a[1];
    const te = a[1] - (t - tb) + (b[1] - tb);
    e += t;
    const s1 = s + e;
    let e1 = e - (s1 - s);
    e1 += te;
    const s2 = s1 + e1;
    return [s2, e1 - (s2 - s1)];
}
function ddNeg(a) {
    return [-a[0], -a[1]];
}
function ddSub(a, b) {
    return ddAdd(a, [-b[0], -b[1]]);
}
function ddMul(a, b) {
    const p = twoProd(a[0], b[0]);
    return quickTwoSum(p[0], p[1] + (a[0] * b[1] + a[1] * b[0]));
}
function ddMulD(a, d) {
    const p = twoProd(a[0], d);
    return quickTwoSum(p[0], p[1] + a[1] * d);
}
function ddDiv(a, b) {
    const q1 = a[0] / b[0];
    let r = ddSub(a, ddMulD(b, q1));
    const q2 = r[0] / b[0];
    r = ddSub(r, ddMulD(b, q2));
    const q3 = r[0] / b[0];
    return ddAdd(quickTwoSum(q1, q2), [q3, 0]);
}
function ddSqrt(a) {
    if (a[0] === 0 && a[1] === 0) return [0, 0];
    if (!(a[0] > 0)) return [NaN, NaN];
    const x = 1 / Math.sqrt(a[0]);
    const ax = a[0] * x;
    const diff = ddSub(a, twoProd(ax, ax));
    return ddAdd([ax, 0], [diff[0] * (x * 0.5), 0]);
}
const DD0 = [0, 0];
const DD1 = [1, 0];
const ddNum = (a) => a[0] + a[1];

// ---------------------------------------------------------------------------------------------
// A. inliers within 1 px of their true place
// ---------------------------------------------------------------------------------------------
function within1(Htrue, inl) {
    let count = 0; // distance = sqrt(ex^2 + ey^2) <= 1 : the count used everywhere below
    let countHypot = 0; // the same test with Math.hypot
    let countSquared = 0; // the same test as ex^2 + ey^2 <= 1
    let nearest = Infinity; // smallest |distance - 1| among the inliers
    let dTdiff = 0; // largest |my distance - the inlier's stored dT|
    let dTmissing = 0;
    for (const p of inl) {
        const w = Htrue[6] * p.sx + Htrue[7] * p.sy + Htrue[8];
        const tx = (Htrue[0] * p.sx + Htrue[1] * p.sy + Htrue[2]) / w;
        const ty = (Htrue[3] * p.sx + Htrue[4] * p.sy + Htrue[5]) / w;
        const ex = p.dx - tx;
        const ey = p.dy - ty;
        const d2 = ex * ex + ey * ey;
        const d = Math.sqrt(d2);
        if (d <= RADIUS) count++;
        if (Math.hypot(ex, ey) <= RADIUS) countHypot++;
        if (d2 <= RADIUS * RADIUS) countSquared++;
        const gap = Math.abs(d - RADIUS);
        if (gap < nearest) nearest = gap;
        if (typeof p.dT === "number") {
            const dd = Math.abs(d - p.dT);
            if (dd > dTdiff) dTdiff = dd;
        } else dTmissing++;
    }
    return { count, countHypot, countSquared, nearest, dTdiff, dTmissing };
}

// ---------------------------------------------------------------------------------------------
// B (1). u_geom by Householder QR in plain doubles
// ---------------------------------------------------------------------------------------------
// One row of the 2 x 9 Jacobian of a point's place with respect to the nine entries of the
// homography, in the normalised coordinates. which = 0: the x row; 1: the y row. pn is the
// normalised x or y of the place, iw = 1 / w.
function row9(r, which, xn, yn, pn, iw) {
    const a = xn * iw;
    const b = yn * iw;
    if (which === 0) {
        r[0] = a;
        r[1] = b;
        r[2] = iw;
        r[3] = 0;
        r[4] = 0;
        r[5] = 0;
    } else {
        r[0] = 0;
        r[1] = 0;
        r[2] = 0;
        r[3] = a;
        r[4] = b;
        r[5] = iw;
    }
    r[6] = -pn * a;
    r[7] = -pn * b;
    r[8] = -pn * iw;
}

const selfCheck = { nullResidual: 0, condRatio: 0 };

function uGeomQR(H, inl, W, Hh) {
    const n = inl.length;
    if (n < 4) return Infinity;
    const px = new Float64Array(n);
    const py = new Float64Array(n);
    const iws = new Float64Array(n);
    let mx = 0;
    let my = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < n; i++) {
        const sx = inl[i].sx;
        const sy = inl[i].sy;
        const w = H[6] * sx + H[7] * sy + H[8];
        px[i] = (H[0] * sx + H[1] * sy + H[2]) / w;
        py[i] = (H[3] * sx + H[4] * sy + H[5]) / w;
        iws[i] = 1 / w;
        mx += sx;
        my += sy;
        cx += px[i];
        cy += py[i];
    }
    mx /= n;
    my /= n;
    cx /= n;
    cy /= n;
    let vs = 0;
    let vd = 0;
    for (let i = 0; i < n; i++) {
        vs += (inl[i].sx - mx) ** 2 + (inl[i].sy - my) ** 2;
        vd += (px[i] - cx) ** 2 + (py[i] - cy) ** 2;
    }
    const ss = Math.sqrt(vs / (2 * n)); // source scale: mean squared distance from the centroid = 2
    const sd = Math.sqrt(vd / (2 * n)); // frame scale, isotropic
    if (!(ss > 0) || !(sd > 0)) return Infinity;

    // The homography between the normalised coordinates, H' = Td H Ts^-1, as a unit 9-vector.
    // It is used only to choose the eight parameters (any basis that, with H', spans the nine
    // entries is valid), so its rounding does not enter the result to first order.
    const a = [
        ss * H[0],
        ss * H[1],
        H[0] * mx + H[1] * my + H[2],
        ss * H[3],
        ss * H[4],
        H[3] * mx + H[4] * my + H[5],
        ss * H[6],
        ss * H[7],
        H[6] * mx + H[7] * my + H[8],
    ];
    const hn = [
        (a[0] - cx * a[6]) / sd,
        (a[1] - cx * a[7]) / sd,
        (a[2] - cx * a[8]) / sd,
        (a[3] - cy * a[6]) / sd,
        (a[4] - cy * a[7]) / sd,
        (a[5] - cy * a[8]) / sd,
        a[6],
        a[7],
        a[8],
    ];
    let norm = 0;
    for (let k = 0; k < 9; k++) norm += hn[k] * hn[k];
    norm = Math.sqrt(norm);
    let piv = 0;
    for (let k = 0; k < 9; k++) {
        hn[k] /= norm;
        if (Math.abs(hn[k]) > Math.abs(hn[piv])) piv = k;
    }
    // Householder reflector P = I - beta v v^T with P hn = -+ e_piv. The other eight columns of P
    // are an orthonormal basis of the complement of hn: they are the eight parameters.
    const v = hn.slice();
    v[piv] += hn[piv] >= 0 ? 1 : -1;
    let vv = 0;
    for (let k = 0; k < 9; k++) vv += v[k] * v[k];
    const beta = 2 / vv;
    const keep = [];
    for (let k = 0; k < 9; k++) if (k !== piv) keep.push(k);

    const m = 2 * n;
    const A = new Float64Array(m * 8);
    const r = new Float64Array(9);
    const r8 = new Float64Array(8);
    const project = () => {
        let dot = 0;
        let rr = 0;
        for (let k = 0; k < 9; k++) {
            dot += r[k] * v[k];
            rr += r[k] * r[k];
        }
        const f = beta * dot;
        for (let j = 0; j < 8; j++) r8[j] = r[keep[j]] - f * v[keep[j]];
        // the component along H' must vanish: a point's place does not change when H is scaled
        const dropped = Math.abs(r[piv] - f * v[piv]) / Math.sqrt(rr);
        if (dropped > selfCheck.nullResidual) selfCheck.nullResidual = dropped;
    };
    for (let i = 0; i < n; i++) {
        const xn = (inl[i].sx - mx) / ss;
        const yn = (inl[i].sy - my) / ss;
        const sq = Math.sqrt(wtOf(inl[i]));
        for (let which = 0; which < 2; which++) {
            row9(r, which, xn, yn, which === 0 ? (px[i] - cx) / sd : (py[i] - cy) / sd, iws[i]);
            project();
            const base = (2 * i + which) * 8;
            for (let j = 0; j < 8; j++) A[base + j] = sq * r8[j];
        }
    }

    // Householder QR of A (m x 8); only R is kept.
    const R = new Float64Array(64);
    for (let k = 0; k < 8; k++) {
        let nrm = 0;
        for (let i = k; i < m; i++) nrm += A[i * 8 + k] * A[i * 8 + k];
        nrm = Math.sqrt(nrm);
        if (!(nrm > 0)) return Infinity;
        const akk = A[k * 8 + k];
        const alpha = akk >= 0 ? -nrm : nrm;
        A[k * 8 + k] = akk - alpha;
        let vtv = 0;
        for (let i = k; i < m; i++) vtv += A[i * 8 + k] * A[i * 8 + k];
        for (let j = k + 1; j < 8; j++) {
            let dot = 0;
            for (let i = k; i < m; i++) dot += A[i * 8 + k] * A[i * 8 + j];
            const f = (2 * dot) / vtv;
            for (let i = k; i < m; i++) A[i * 8 + j] -= f * A[i * 8 + k];
        }
        R[k * 8 + k] = alpha;
        for (let j = k + 1; j < 8; j++) R[k * 8 + j] = A[k * 8 + j];
    }
    let dmax = 0;
    let dmin = Infinity;
    for (let k = 0; k < 8; k++) {
        const d = Math.abs(R[k * 8 + k]);
        if (d > dmax) dmax = d;
        if (d < dmin) dmin = d;
    }
    if (!(dmin > 0)) return Infinity;
    if (dmax / dmin > selfCheck.condRatio) selfCheck.condRatio = dmax / dmin;

    // The covariance of the parameters is (R^T R)^-1. For a grid row g (1 x 8), g Cov g^T = |y|^2
    // with R^T y = g^T. The sum over the two rows of a point is sigma_x^2 + sigma_y^2 there.
    let total = 0;
    const y = new Float64Array(8);
    for (let g = 0; g < 64; g++) {
        const [gx, gy] = gridPoint(g, W, Hh);
        const w = H[6] * gx + H[7] * gy + H[8];
        const qx = (H[0] * gx + H[1] * gy + H[2]) / w;
        const qy = (H[3] * gx + H[4] * gy + H[5]) / w;
        const iw = 1 / w;
        const xn = (gx - mx) / ss;
        const yn = (gy - my) / ss;
        for (let which = 0; which < 2; which++) {
            row9(r, which, xn, yn, which === 0 ? (qx - cx) / sd : (qy - cy) / sd, iw);
            project();
            for (let j = 0; j < 8; j++) {
                let s = r8[j];
                for (let i = 0; i < j; i++) s -= R[i * 8 + j] * y[i];
                y[j] = s / R[j * 8 + j];
                total += y[j] * y[j];
            }
        }
    }
    // Both the inliers' rows and the grid rows are in frame units divided by sd, and the noise is
    // one frame px: the two factors sd cancel, so this is in frame px.
    return Math.sqrt(total / 64);
}

// ---------------------------------------------------------------------------------------------
// B (2), (3). u_geom in double-double, raw pixel coordinates, normal equations
// ---------------------------------------------------------------------------------------------
function posDD(h, x, y) {
    const X = ddAdd(ddAdd(ddMulD(h[0], x), ddMulD(h[1], y)), h[2]);
    const Y = ddAdd(ddAdd(ddMulD(h[3], x), ddMulD(h[4], y)), h[5]);
    const w = ddAdd(ddAdd(ddMulD(h[6], x), ddMulD(h[7], y)), h[8]);
    return [ddDiv(X, w), ddDiv(Y, w), w];
}
// Analytic rows, the entry `held` left out: two arrays of 8 double-doubles.
function rowsAnalyticDD(h, x, y, held) {
    const [px, py, w] = posDD(h, x, y);
    const iw = ddDiv(DD1, w);
    const xw = ddMulD(iw, x);
    const yw = ddMulD(iw, y);
    const fx = [
        xw,
        yw,
        iw,
        DD0,
        DD0,
        DD0,
        ddNeg(ddMul(px, xw)),
        ddNeg(ddMul(px, yw)),
        ddNeg(ddMul(px, iw)),
    ];
    const fy = [
        DD0,
        DD0,
        DD0,
        xw,
        yw,
        iw,
        ddNeg(ddMul(py, xw)),
        ddNeg(ddMul(py, yw)),
        ddNeg(ddMul(py, iw)),
    ];
    const rx = [];
    const ry = [];
    for (let k = 0; k < 9; k++) {
        if (k === held) continue;
        rx.push(fx[k]);
        ry.push(fy[k]);
    }
    return [rx, ry];
}
// Rows by central differences of the positions, the entry `held` left out.
function rowsFiniteDD(h, x, y, held) {
    const rx = [];
    const ry = [];
    for (let k = 0; k < 9; k++) {
        if (k === held) continue;
        const delta = 2 ** -40 * Math.max(Math.abs(h[k][0]), 2 ** -20);
        const hp = h.slice();
        const hm = h.slice();
        hp[k] = ddAdd(h[k], [delta, 0]);
        hm[k] = ddAdd(h[k], [-delta, 0]);
        const p = posDD(hp, x, y);
        const q = posDD(hm, x, y);
        const step = [2 * delta, 0];
        rx.push(ddDiv(ddSub(p[0], q[0]), step));
        ry.push(ddDiv(ddSub(p[1], q[1]), step));
    }
    return [rx, ry];
}
function uGeomDD(H, inl, W, Hh, rowsFn, held) {
    const h = H.map((x) => [x, 0]);
    const M = [];
    for (let a = 0; a < 8; a++) M.push(new Array(8).fill(DD0));
    for (const p of inl) {
        const [rx, ry] = rowsFn(h, p.sx, p.sy, held);
        const wt = wtOf(p);
        for (let a = 0; a < 8; a++) {
            for (let b = a; b < 8; b++) {
                const t = ddAdd(ddMul(rx[a], rx[b]), ddMul(ry[a], ry[b]));
                M[a][b] = ddAdd(M[a][b], ddMulD(t, wt));
            }
        }
    }
    // LDL^T of the symmetric M (upper triangle filled): Lo unit lower triangular, D diagonal.
    const Lo = [];
    for (let a = 0; a < 8; a++) Lo.push(new Array(8).fill(DD0));
    const D = new Array(8).fill(DD0);
    for (let j = 0; j < 8; j++) {
        let d = M[j][j];
        for (let k = 0; k < j; k++) d = ddSub(d, ddMul(ddMul(Lo[j][k], Lo[j][k]), D[k]));
        if (!(d[0] > 0)) return Infinity;
        D[j] = d;
        for (let i = j + 1; i < 8; i++) {
            let s = M[j][i];
            for (let k = 0; k < j; k++) s = ddSub(s, ddMul(ddMul(Lo[i][k], Lo[j][k]), D[k]));
            Lo[i][j] = ddDiv(s, d);
        }
    }
    let total = DD0;
    for (let g = 0; g < 64; g++) {
        const [gx, gy] = gridPoint(g, W, Hh);
        const rows = rowsFn(h, gx, gy, held);
        for (const row of rows) {
            const z = new Array(8);
            for (let i = 0; i < 8; i++) {
                let s = row[i];
                for (let k = 0; k < i; k++) s = ddSub(s, ddMul(Lo[i][k], z[k]));
                z[i] = s;
                total = ddAdd(total, ddDiv(ddMul(s, s), D[i]));
            }
        }
    }
    return ddNum(ddSqrt(ddMulD(total, 1 / 64)));
}

// ---------------------------------------------------------------------------------------------
// read the file
// ---------------------------------------------------------------------------------------------
const counts = {};
for (const s of ARM_SETS) {
    counts[s] = { lines: 0, right: 0, largePrimary: 0, largeSens: 0, largeEither: 0, small: 0 };
}
const whole = { uNull: 0, ugNull: 0, uBad: 0, ugBad: 0, rmsBad: 0, uNotProduct: 0 };
const arms = new Map();
const rights = []; // every right fit: its stored u and where it is
const large = [];
const sampled = [];
const oddities = new Map();
const odd = (k) => oddities.set(k, (oddities.get(k) ?? 0) + 1);
const numOrInf = (v) => (v === null ? Infinity : v);
const positive = (v) => typeof v === "number" && v > 0 && Number.isFinite(v);

const hash = crypto.createHash("sha256");
let bytes = 0;
const stream = fs.createReadStream(FILE);
stream.on("data", (chunk) => {
    hash.update(chunk);
    bytes += chunk.length;
});
const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
let lines = 0;
let emptyLines = 0;
const startedAt = Date.now();
for await (const line of rl) {
    if (line.length === 0) {
        emptyLines++;
        continue;
    }
    lines++;
    const o = JSON.parse(line);
    arms.set(o.arm, (arms.get(o.arm) ?? 0) + 1);
    if (!(o.image in SIZES)) odd(`image not one of the five: ${o.image}`);
    if (!KINDS.includes(o.kind)) odd(`kind neither partial nor full: ${o.kind}`);
    for (const k of ["cls", "clsSens"]) {
        if (!["right", "small", "large"].includes(o[k])) {
            odd(`${k} not right, small or large: ${o[k]}`);
        }
    }
    if (o.u === null) whole.uNull++;
    else if (!positive(o.u)) whole.uBad++;
    if (o.ug === null) whole.ugNull++;
    else if (!positive(o.ug)) whole.ugBad++;
    if (!positive(o.rms)) whole.rmsBad++;
    if (o.u !== null && o.ug !== null && o.u !== o.rms * o.ug) whole.uNotProduct++;
    const isRight = o.cls === "right";
    const isLargeP = o.cls === "large";
    const isLargeS = o.clsSens === "large";
    const isLarge = isLargeP || isLargeS;
    if (isRight !== (o.clsSens === "right")) odd("right in one reading and not in the other");
    for (const s of o.arm === "D" ? ARM_SETS : ["all"]) {
        const c = counts[s];
        c.lines++;
        if (isRight) c.right++;
        if (o.cls === "small") c.small++;
        if (isLargeP) c.largePrimary++;
        if (isLargeS) c.largeSens++;
        if (isLarge) c.largeEither++;
    }
    if (isRight) {
        rights.push({
            u: numOrInf(o.u),
            line: lines,
            image: o.image,
            arm: o.arm,
            kind: o.kind,
            scale: o.scale,
        });
    }
    const hasGeom = Array.isArray(o.H) && Array.isArray(o.Htrue) && Array.isArray(o.inl);
    if (isLarge && !hasGeom) odd("large fit without H, Htrue or inl");
    if (o.sample === true && !hasGeom) odd("sample: true without H, Htrue or inl");
    if (o.sample === true && !isRight) odd("sample: true on a fit that is not right");
    if (o.sample !== undefined && o.sample !== true) {
        odd(`sample present and not true: ${o.sample}`);
    }
    if (hasGeom && !isLarge && o.sample !== true) {
        odd("H, Htrue and inl on a fit neither large nor sampled");
    }
    if (!hasGeom || !(isLarge || o.sample === true)) continue;

    if (o.H.length !== 9 || o.Htrue.length !== 9) odd("H or Htrue not 9 numbers");
    if (o.inl.length !== o.inliers) odd("inl.length differs from inliers");
    for (const p of o.inl) {
        for (const k of ["sx", "sy", "dx", "dy", "wt"]) {
            if (typeof p[k] !== "number" || !Number.isFinite(p[k])) {
                odd(`inlier ${k} not a finite number`);
            }
        }
        if (!(p.wt > 0)) odd("inlier wt not > 0");
    }
    const [W, Hh] = SIZES[o.image];
    const w1 = within1(o.Htrue, o.inl);
    const n = o.inl.length;
    const ugQR = uGeomQR(o.H, o.inl, W, Hh);
    const ugDD = uGeomDD(o.H, o.inl, W, Hh, rowsAnalyticDD, 8);
    let held = 0;
    for (let k = 1; k < 8; k++) if (Math.abs(o.H[k]) > Math.abs(o.H[held])) held = k;
    const ugFD = uGeomDD(o.H, o.inl, W, Hh, rowsFiniteDD, held);

    // not asked: the RMS of the inliers' residuals under H, four ways, against the stored rms
    let sumD2 = 0;
    let sumWD2 = 0;
    let sumWt = 0;
    for (const p of o.inl) {
        const w = o.H[6] * p.sx + o.H[7] * p.sy + o.H[8];
        const ex = p.dx - (o.H[0] * p.sx + o.H[1] * p.sy + o.H[2]) / w;
        const ey = p.dy - (o.H[3] * p.sx + o.H[4] * p.sy + o.H[5]) / w;
        sumD2 += ex * ex + ey * ey;
        sumWD2 += p.wt * (ex * ex + ey * ey);
        sumWt += p.wt;
    }
    const rmsCand = [
        Math.sqrt(sumD2 / n),
        Math.sqrt(sumWD2 / sumWt),
        Math.sqrt(sumD2 / (2 * n)),
        Math.sqrt(sumWD2 / (2 * sumWt)),
    ];
    const rec = {
        line: lines,
        image: o.image,
        arm: o.arm,
        kind: o.kind,
        scale: o.scale,
        cls: o.cls,
        clsSens: o.clsSens,
        inliers: o.inliers,
        n,
        within1Stored: o.within1,
        w1,
        isE: w1.count / n >= 0.8,
        isEint: 5 * w1.count >= 4 * n,
        rms: o.rms,
        ugStored: numOrInf(o.ug),
        uStored: numOrInf(o.u),
        ugNull: o.ug === null,
        uNull: o.u === null,
        ugQR,
        ugDD,
        ugFD,
        uMine: o.rms * ugQR, // the stored rms x my u_geom
        uOwn: rmsCand[1] * ugQR, // nothing stored: my weighted rms x my u_geom
        rmsCand,
        sumWt,
        sumWStored: o.sumW,
        h8: o.H[8],
        hKey: o.H.join(","),
    };
    if (isLarge) large.push(rec);
    else sampled.push(rec);
}
const sha = hash.digest("hex");
process.stderr.write(`read and recomputed in ${((Date.now() - startedAt) / 1000).toFixed(1)} s\n`);

// ---------------------------------------------------------------------------------------------
// output
// ---------------------------------------------------------------------------------------------
const padL = (s, w) => String(s).padStart(w);
const padR = (s, w) => String(s).padEnd(w);
const sci = (x) => (x === 0 ? "0" : Number.isFinite(x) ? x.toExponential(3) : String(x));

console.log(
    "INDEPENDENT CHECK OF fits.jsonl  (check/check.mjs; reads that one file and nothing else)",
);
console.log(
    NEGATIVE === "none"
        ? "definitions altered for a negative control (CHECK_NEGATIVE): none"
        : `NEGATIVE CONTROL: ONE DEFINITION IS ALTERED ON PURPOSE (CHECK_NEGATIVE=${NEGATIVE}). THESE ARE NOT THE CHECK'S FIGURES.`,
);
console.log("");
console.log("INPUT");
console.log(`  file                       ${FILE.replaceAll("\\", "/")}`);
console.log(`  bytes read                 ${bytes}`);
console.log(`  bytes on disk              ${fs.statSync(FILE).size}`);
console.log(`  SHA-256 of the bytes read  ${sha}`);
console.log(`  lines (non-empty)          ${lines}`);
console.log(`  empty lines                ${emptyLines}`);
console.log(`  arms (${arms.size})                  ${[...arms.keys()].join("  ")}`);
console.log(
    `  fits carrying H, Htrue and inl: ${large.length} large in at least one reading, ${sampled.length} right with sample: true`,
);
console.log(
    `  over all ${lines} lines: stored u null: ${whole.uNull}; stored ug null: ${whole.ugNull}; u not a finite number > 0 (null apart): ${whole.uBad}; ug likewise: ${whole.ugBad}; rms not a finite number > 0: ${whole.rmsBad}`,
);
console.log(
    `  over all ${lines} lines: stored u other than stored rms x stored ug to the last bit: ${whole.uNotProduct}`,
);
console.log(
    "  other things checked on every line (listed in the notes at the end), and how often each was found:",
);
if (oddities.size === 0) console.log("    none found");
for (const [k, c] of oddities) console.log(`    ${c} x ${k}`);

// ---------------------------------------------------------------- D
console.log("");
console.log("D. PLAIN COUNTS");
console.log(
    `  ${padR("arm set", 20)}${padL("accepted fits", 15)}${padL("right", 10)}${padL("large primary", 15)}${padL("large sensitivity", 19)}${padL("large either", 14)}${padL("(small, primary)", 18)}`,
);
for (const s of ARM_SETS) {
    const c = counts[s];
    console.log(
        `  ${padR(ARM_SET_LABEL[s], 20)}${padL(c.lines, 15)}${padL(c.right, 10)}${padL(c.largePrimary, 15)}${padL(c.largeSens, 19)}${padL(c.largeEither, 14)}${padL(c.small, 18)}`,
    );
}
console.log(
    "  accepted fits = lines; right = cls is right; large primary = cls is large; large sensitivity = clsSens is large; either = at least one of the two.",
);

// ---------------------------------------------------------------- A
console.log("");
console.log(
    "A. INLIERS WITHIN 1 PX OF THEIR TRUE PLACE, AND THE CLASSES E AND W, FOR EVERY LARGE FIT",
);
{
    const differ = large.filter((r) => r.w1.count !== r.within1Stored);
    console.log(`  large fits (either reading) recomputed: ${large.length}`);
    console.log(`  fits whose recomputed count differs from the stored within1: ${differ.length}`);
    for (const r of differ.slice(0, 5)) {
        console.log(
            `    line ${r.line}: ${r.image} ${r.arm} ${r.kind} scale ${r.scale}, inliers ${r.inliers}: mine ${r.w1.count}, stored ${r.within1Stored}`,
        );
    }
    if (differ.length > 5) console.log(`    ... and ${differ.length - 5} more`);
    const variantH = large.filter((r) => r.w1.count !== r.w1.countHypot).length;
    const variantS = large.filter((r) => r.w1.count !== r.w1.countSquared).length;
    let nearest = Infinity;
    for (const r of large) if (r.w1.nearest < nearest) nearest = r.w1.nearest;
    console.log(
        `  the test is sqrt(ex^2 + ey^2) <= ${RADIUS}. Fits whose count changes with Math.hypot(ex, ey) <= ${RADIUS}: ${variantH}; with ex^2 + ey^2 <= ${RADIUS}^2: ${variantS}`,
    );
    console.log(
        `  the inlier nearest the ${RADIUS} px line, over all large fits, is ${sci(nearest)} px from it`,
    );
    const lenDiff = large.filter((r) => r.n !== r.inliers).length;
    console.log(
        `  large fits whose inl has a length other than the stored inliers: ${lenDiff} (the share below is count / inl.length)`,
    );
    const eDiff = large.filter((r) => r.isE !== r.isEint).length;
    console.log(
        `  E is count / inliers >= 0.8 in floating point. Fits whose class changes when the test is 5 x count >= 4 x inliers in integers: ${eDiff}`,
    );
    const eStored = large.filter((r) => r.within1Stored / r.inliers >= 0.8 !== r.isE).length;
    console.log(
        `  fits whose class would differ if the stored within1 and inliers were used: ${eStored}`,
    );
    const onLine = large.filter((r) => 5 * r.w1.count === 4 * r.n).length;
    console.log(`  fits exactly on the 80% line (they are E): ${onLine}`);

    const readings = [
        ["either", () => true],
        ["primary (cls is large)", (r) => r.cls === "large"],
        ["sensitivity (clsSens is large)", (r) => r.clsSens === "large"],
    ];
    for (const s of ARM_SETS) {
        for (const [name, inReading] of readings) {
            console.log("");
            console.log(`  ${ARM_SET_LABEL[s]}; reading: ${name}`);
            console.log(
                `    ${padR("image", 12)}${padL("E partial", 11)}${padL("E full", 9)}${padL("E", 7)}${padL("W partial", 11)}${padL("W full", 9)}${padL("W", 7)}${padL("large", 8)}`,
            );
            const rowFor = (label, pick) => {
                const sel = large.filter(
                    (r) => (s === "all" || r.arm === "D") && inReading(r) && pick(r),
                );
                const c = (e, kind) => sel.filter((r) => r.isE === e && r.kind === kind).length;
                const ep = c(true, "partial");
                const ef = c(true, "full");
                const wp = c(false, "partial");
                const wf = c(false, "full");
                if (ep + ef + wp + wf !== sel.length)
                    throw new Error("a kind other than partial or full");
                console.log(
                    `    ${padR(label, 12)}${padL(ep, 11)}${padL(ef, 9)}${padL(ep + ef, 7)}${padL(wp, 11)}${padL(wf, 9)}${padL(wp + wf, 7)}${padL(sel.length, 8)}`,
                );
            };
            for (const img of IMAGES) rowFor(img, (r) => r.image === img);
            rowFor("all five", () => true);
        }
    }
}

// ---------------------------------------------------------------- B
function median(sorted) {
    const n = sorted.length;
    if (n === 0) return NaN;
    return n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}
function relReport(label, recs, mine, stored) {
    const finite = recs.filter((r) => Number.isFinite(stored(r)));
    const rel = finite.map((r) => Math.abs(mine(r) - stored(r)) / stored(r));
    const sorted = Float64Array.from(rel).sort();
    const over = (t) => rel.filter((x) => x > t).length;
    console.log(`    ${label}`);
    console.log(
        `      compared: ${finite.length}; identical to the last bit: ${rel.filter((x) => x === 0).length}`,
    );
    console.log(
        `      largest relative difference: ${sci(sorted.length ? sorted[sorted.length - 1] : NaN)}`,
    );
    console.log(`      median relative difference:  ${sci(median(sorted))}`);
    console.log(
        `      differing by more than 1e-6 relative: ${over(1e-6)}   (more than 1e-3: ${over(1e-3)}; more than 1e-9: ${over(1e-9)}; more than 1e-12: ${over(1e-12)})`,
    );
    return { finite, rel };
}
console.log("");
console.log("B. u_geom AND u = rms x u_geom, RECOMPUTED");
console.log(
    "  'mine' is method (1): QR in plain doubles on normalised coordinates, with an orthonormal basis of the",
);
console.log(
    "  complement of H as the eight parameters. The relative difference is |mine - stored| / stored.",
);
console.log("  u (mine) = the stored rms x u_geom (mine).");
for (const [label, recs] of [
    ["LARGE FITS (large in at least one reading)", large],
    ["RIGHT FITS WITH sample: true", sampled],
]) {
    console.log("");
    console.log(`  ${label}`);
    console.log(`    recomputed: ${recs.length}`);
    const nullUg = recs.filter((r) => r.ugNull);
    const nullU = recs.filter((r) => r.uNull);
    console.log(
        `    of them with a stored ug of null (taken as +Infinity): ${nullUg.length}; with a stored u of null: ${nullU.length}`,
    );
    for (const r of nullUg.slice(0, 20)) {
        console.log(
            `      line ${r.line}: ${r.image} ${r.arm} ${r.kind} scale ${r.scale}, inliers ${r.inliers}: mine u_geom ${r.ugQR} (DD ${r.ugDD})`,
        );
    }
    const mineInf = recs.filter(
        (r) => !Number.isFinite(r.ugQR) || !Number.isFinite(r.ugDD) || !Number.isFinite(r.ugFD),
    );
    console.log(`    fits where one of my three computations is not finite: ${mineInf.length}`);
    const a = relReport(
        "u_geom: mine against stored ug",
        recs,
        (r) => r.ugQR,
        (r) => r.ugStored,
    );
    relReport(
        "u: mine (stored rms x my u_geom) against stored u",
        recs,
        (r) => r.uMine,
        (r) => r.uStored,
    );
    relReport(
        "u with nothing stored (my sqrt(sum wt d^2 / sum wt) x my u_geom) against stored u",
        recs,
        (r) => r.uOwn,
        (r) => r.uStored,
    );
    relReport(
        "the file against itself: stored rms x stored ug against stored u",
        recs,
        (r) => r.rms * r.ugStored,
        (r) => r.uStored,
    );
    console.log(
        "    my own three computations against each other (how far my arithmetic can be trusted):",
    );
    relReport(
        "u_geom: (1) QR in doubles against (2) double-double normal equations",
        recs,
        (r) => r.ugQR,
        (r) => r.ugDD,
    );
    relReport(
        "u_geom: (3) finite-difference Jacobian, other parameters, against (2)",
        recs,
        (r) => r.ugFD,
        (r) => r.ugDD,
    );
    relReport(
        "u_geom: (2) double-double against stored ug",
        recs,
        (r) => r.ugDD,
        (r) => r.ugStored,
    );
    const worst = a.finite
        .map((r, i) => ({ r, rel: a.rel[i] }))
        .filter((x) => x.rel > 1e-3)
        .sort((p, q) => q.rel - p.rel);
    if (worst.length > 0) {
        console.log(
            `    the ${Math.min(5, worst.length)} worst of the ${worst.length} differing by more than 1e-3 (image, arm, kind, scale, inliers, mine, stored, relative difference; then my (2) and (3)):`,
        );
        for (const { r, rel } of worst.slice(0, 5)) {
            console.log(
                `      line ${r.line}: ${r.image}, ${r.arm}, ${r.kind}, ${r.scale}, ${r.inliers}, ${r.ugQR}, ${r.ugStored}, ${sci(rel)}; DD ${r.ugDD}, FD ${r.ugFD}`,
            );
        }
    } else {
        console.log("    none differs by more than 1e-3, so there is no list of the five worst.");
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of recs) {
        if (r.ugQR < lo) lo = r.ugQR;
        if (r.ugQR > hi) hi = r.ugQR;
    }
    console.log(`    range of u_geom (mine): ${lo} to ${hi} px`);
}
console.log("");
console.log("  self-checks of method (1), over all the fits above:");
console.log(
    `    largest component of a Jacobian row along H itself, relative to the row (zero in exact arithmetic): ${sci(selfCheck.nullResidual)}`,
);
console.log(
    `    largest ratio of the diagonal of R (a rough condition number of the normalised weighted Jacobian): ${sci(selfCheck.condRatio)}`,
);
{
    const third = ddDiv(DD1, [3, 0]);
    const back = ddSub(ddMulD(third, 3), DD1);
    const r2 = ddSqrt([2, 0]);
    const sq = ddSub(ddMul(r2, r2), [2, 0]);
    console.log(
        `    double-double arithmetic: (1/3) x 3 - 1 = ${sci(ddNum(back))}; sqrt(2)^2 - 2 = ${sci(ddNum(sq))}`,
    );
}

// ---------------------------------------------------------------- C
console.log("");
console.log("C. THE CURVE OF u AS A VERDICT (a fit is refused when its u is above t)");
console.log(
    "  t comes from the right fits (cls is right) of the arm set, pooled over the five images and both kinds,",
);
console.log("  with their STORED u: sorted descending, t is the element at index floor(s x N).");
console.log(
    "  The large fits (either reading) are tested with MY recomputed u (stored rms x my u_geom); E and W are by my counts from A.",
);
const SHARES = [0, 0.001, 0.01];
const sampledByLine = new Map(sampled.map((r) => [r.line, r]));
const descending = (a, b) => (a.u === b.u ? a.line - b.line : b.u > a.u ? 1 : -1);
const cell = (sel, e, kind) => sel.filter((r) => r.isE === e && r.kind === kind).length;
const cells = (sel) =>
    `E partial ${cell(sel, true, "partial")}, E full ${cell(sel, true, "full")}, W partial ${cell(sel, false, "partial")}, W full ${cell(sel, false, "full")}`;
const thresholds = {};
for (const s of ARM_SETS) {
    const pool = (s === "all" ? rights : rights.filter((r) => r.arm === "D"))
        .slice()
        .sort(descending);
    thresholds[s] = { pool, t: SHARES.map((share) => pool[Math.floor(share * pool.length)]) };
}
for (const s of ARM_SETS) {
    const { pool } = thresholds[s];
    const N = pool.length;
    const lg = large.filter((r) => s === "all" || r.arm === "D");
    const smp = sampled.filter((r) => s === "all" || r.arm === "D");
    console.log("");
    console.log(
        `  ${ARM_SET_LABEL[s]}: N = ${N} right fits (of them with a stored u of +Infinity: ${pool.filter((r) => r.u === Infinity).length}); large fits (either): ${lg.length}: ${cells(lg)}`,
    );
    SHARES.forEach((share, i) => {
        const idx = Math.floor(share * N);
        const idxInt = share === 0 ? 0 : Math.floor(N / Math.round(1 / share));
        const setter = thresholds[s].t[i];
        const t = setter.u;
        const refusedRight = pool.filter((r) => r.u > t).length;
        const ties = pool.filter((r) => r.u === t).length;
        const refused = lg.filter((r) => r.uMine > t);
        const refusedStored = lg.filter((r) => r.uStored > t);
        const changed = lg.filter((r) => r.uMine > t !== r.uStored > t).length;
        const changedOwn = lg.filter((r) => r.uMine > t !== r.uOwn > t).length;
        console.log(
            `    s = ${share}: index floor(s x N) = ${idx}${idx === idxInt ? "" : ` (in integers it would be ${idxInt})`}; t = ${t}`,
        );
        console.log(`      right fits refused: ${refusedRight} of ${N}`);
        console.log(
            `      large fits refused: ${refused.length} of ${lg.length}: ${cells(refused)}`,
        );
        console.log("      not asked, for comparison:");
        console.log(
            `        with the STORED u of the large fits: ${refusedStored.length} refused: ${cells(refusedStored)}; fits whose verdict differs between my u and the stored u: ${changed}`,
        );
        console.log(
            `        with my own rms as well (nothing stored in a large fit's u): fits whose verdict differs from the line above "not asked": ${changedOwn}`,
        );
        const sm = sampledByLine.get(setter.line);
        console.log(
            `        the right fit that sets t: line ${setter.line}, ${setter.image}, ${setter.arm}, ${setter.kind}, scale ${setter.scale}; right fits with exactly this u: ${ties}; ${sm ? `it carries H and inl, and my u for it is ${sm.uMine}` : "it carries no H or inl, so its u cannot be recomputed from this file"}`,
        );
        console.log(
            `        right fits of this arm set that carry H and inl: ${smp.length}; refused by their stored u: ${smp.filter((r) => r.uStored > t).length}; by my u: ${smp.filter((r) => r.uMine > t).length}; verdict differs: ${smp.filter((r) => r.uMine > t !== r.uStored > t).length}`,
        );
        if (s === "D") {
            const tAll = thresholds.all.t[i].u;
            const other = lg.filter((r) => r.uMine > tAll);
            console.log(
                `        arm "D"'s large fits under the all-arms t for this share (${tAll}): ${other.length} of ${lg.length} refused: ${cells(other)}`,
            );
        }
    });
}

// ---------------------------------------------------------------- notes
console.log("");
console.log("NOTES ON THE FILE (not asked; each is a check that could have failed)");
{
    const all = large.concat(sampled);
    let dT = 0;
    let dTmissing = 0;
    for (const r of all) {
        if (r.w1.dTdiff > dT) dT = r.w1.dTdiff;
        dTmissing += r.w1.dTmissing;
    }
    console.log(
        `  per inlier, my distance to the true place against the inlier's own stored dT, over ${all.length} fits: largest difference ${sci(dT)} px; inliers without a dT: ${dTmissing}`,
    );
    const sDiff = sampled.filter((r) => r.w1.count !== r.within1Stored).length;
    console.log(
        `  sampled right fits whose recomputed within-${RADIUS} count differs from the stored within1: ${sDiff} of ${sampled.length}`,
    );
    const names = [
        "sqrt(sum d^2 / n)",
        "sqrt(sum wt d^2 / sum wt)",
        "sqrt(sum d^2 / 2n)",
        "sqrt(sum wt d^2 / (2 sum wt))",
    ];
    console.log(
        `  the stored rms against four forms of the RMS of the inliers' residuals under H (d = distance from (dx, dy) to (sx, sy) under H), over ${all.length} fits:`,
    );
    for (let k = 0; k < 4; k++) {
        let worst = 0;
        for (const r of all) {
            const rel = Math.abs(r.rmsCand[k] - r.rms) / r.rms;
            if (rel > worst) worst = rel;
        }
        console.log(
            `    ${padR(names[k], 30)} largest relative difference from the stored rms: ${sci(worst)}`,
        );
    }
    let sw = 0;
    for (const r of all) {
        const rel = Math.abs(r.sumWt - r.sumWStored) / r.sumWStored;
        if (rel > sw) sw = rel;
    }
    console.log(
        `  the sum of the inliers' wt against the stored sumW: largest relative difference ${sci(sw)}`,
    );
    console.log(
        `  fits with H[8] other than exactly 1: ${all.filter((r) => r.h8 !== 1).length} of ${all.length}`,
    );
    // the same fit under more than one arm
    const groupsOf = (recs, keyOf) => {
        const m = new Map();
        for (const r of recs) m.set(keyOf(r), (m.get(keyOf(r)) ?? 0) + 1);
        let shared = 0;
        let biggest = 0;
        for (const c of m.values()) {
            if (c > 1) shared += c;
            if (c > biggest) biggest = c;
        }
        return { distinct: m.size, shared, biggest };
    };
    const gl = groupsOf(large, (r) => `${r.image}|${r.hKey}`);
    console.log(
        `  the ${large.length} large fits hold ${gl.distinct} distinct H (the nine numbers, per image); ${gl.shared} of the fits have an H that another large fit also has; the most fits on one H: ${gl.biggest}`,
    );
    const glD = groupsOf(
        large.filter((r) => r.arm === "D"),
        (r) => `${r.image}|${r.hKey}`,
    );
    console.log(
        `  arm "D"'s ${large.filter((r) => r.arm === "D").length} large fits hold ${glD.distinct} distinct H`,
    );
    const gr = groupsOf(rights, (r) => `${r.image}|${r.u}`);
    console.log(
        `  the ${rights.length} right fits hold ${gr.distinct} distinct stored u (per image); ${gr.shared} of the fits have a u that another right fit also has; the most fits on one u: ${gr.biggest}`,
    );
    const grD = groupsOf(
        rights.filter((r) => r.arm === "D"),
        (r) => `${r.image}|${r.u}`,
    );
    console.log(
        `  arm "D"'s ${rights.filter((r) => r.arm === "D").length} right fits hold ${grD.distinct} distinct stored u`,
    );
    console.log(
        "  checked on every line and listed under INPUT when found: an image, kind or class outside the given values; a fit",
    );
    console.log(
        "  right in one reading and not in the other; a large fit or a sample: true fit without H, Htrue or inl; sample: true",
    );
    console.log(
        "  on a fit that is not right; sample present and not true; geometry on a fit neither large nor sampled; H or Htrue",
    );
    console.log(
        "  not 9 numbers; inl.length other than inliers; an inlier's sx, sy, dx, dy or wt not a finite number; wt not > 0.",
    );
}
