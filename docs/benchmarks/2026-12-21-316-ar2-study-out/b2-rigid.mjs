/**
 * Part B2: a fit with fewer parameters. Two NEW views, P1 and P2, made from a camera matrix and a
 * rigid pose (so each is exactly the homography of a plane for that camera), on the five
 * development images, seed 11, full and partial, at 0.45 and 0.80, with arm D's table. On every
 * accepted step the same inliers, with the same weights, are fitted again as a rigid pose (six
 * parameters) by least squares on the reprojection error, started from the pose of the step's own
 * homography, and the two grid errors are compared. Then the same with the focal length given to
 * the fit 10% too short and 10% too long.
 *
 *     cd D:/kalwalt-github/webarkit-wt/ar2-study
 *     node --experimental-transform-types D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/b2-rigid.mjs
 *
 * The camera matrix is the bench page's: `intrinsics(width, height)` of the frame
 * (`examples/bench-nft.html:1322`, `packages/cv-backend-jsfeatnext/src/jsfeatnext_backend.ts:640`).
 * Every frame goes through the tool copy's `render`, so its guard on the counted views and seeds
 * stays in the path. The predictions are the sweep's 137; no fit that only corrects the prediction
 * is tested. Writes `out/b2-rows.jsonl` and `out/b2-rigid.txt`.
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { invert, mul3, pct, project, sortNum } from "./lib.mjs";

const WT = process.env.AR2_WT ?? "D:/kalwalt-github/webarkit-wt/ar2-study";
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const at = (rel) => pathToFileURL(join(WT, rel)).href;
const tool = await import(at("docs/benchmarks/ar2-study-coverage-copy.mjs"));
const { frameOf, gridError, gridPoints } = await import(
    at("docs/benchmarks/2026-12-20-306-stage1-levels.mjs")
);
const { classOf } = await import(at("docs/benchmarks/2026-12-11-294-sweep-scales.mjs"));
const { predictionLabels } = await import(at("docs/benchmarks/2026-12-10-290-stage1-sweep.mjs"));
const { intrinsics } = await import(at("packages/cv-backend-jsfeatnext/dist/index.js"));

const IMAGES = ["pinball", "alterra", "lake", "flowers", "tower"];
const SCALES = [0.45, 0.8];
const SEED = 11;
/** The two views: a tilt about an in-plane axis (its direction from the target's x axis), then a roll in the image, and the offset of the target centre's image from the frame's centre, px. Fixed before any run. */
const POSES = {
    P1: { tiltDeg: 25, axisDeg: 30, rollDeg: 12, shift: [2.4, -3.2] },
    P2: { tiltDeg: -35, axisDeg: 110, rollDeg: -20, shift: [-3.1, 2.7] },
};
const FOCAL = [
    ["f", 1],
    ["f x 0.9", 0.9],
    ["f x 1.1", 1.1],
];
const rad = (d) => (d * Math.PI) / 180;

/** The rotation of a pose: `Rz(roll) . R(axis, tilt)`, row-major 3 x 3. */
function rotationOf({ tiltDeg, axisDeg, rollDeg }) {
    const th = rad(tiltDeg);
    const [ax, ay] = [Math.cos(rad(axisDeg)), Math.sin(rad(axisDeg))];
    const c = Math.cos(th);
    const s = Math.sin(th);
    // Rodrigues about (ax, ay, 0).
    const T = Float64Array.from([
        c + (1 - c) * ax * ax,
        (1 - c) * ax * ay,
        s * ay,
        (1 - c) * ax * ay,
        c + (1 - c) * ay * ay,
        -s * ax,
        -s * ay,
        s * ax,
        c,
    ]);
    const ro = rad(rollDeg);
    const Z = Float64Array.from([
        Math.cos(ro),
        -Math.sin(ro),
        0,
        Math.sin(ro),
        Math.cos(ro),
        0,
        0,
        0,
        1,
    ]);
    return mul3(Z, T);
}
/** `K [r1 r2 t] T(-centre)`, scaled to `H[8] = 1`: the homography of the target plane for a camera `K` at the pose `(R, t)`. */
function homographyOf(K, R, t, centre) {
    const M = Float64Array.from([R[0], R[1], t[0], R[3], R[4], t[1], R[6], R[7], t[2]]);
    const H = mul3(mul3(K, M), Float64Array.from([1, 0, -centre[0], 0, 1, -centre[1], 0, 0, 1]));
    return H.map((v) => v / H[8]);
}
/** The translation that shows the target's centre at depth `f / scale` and at `at` in the frame. */
function translationOf(K, scale, atPx) {
    const tz = K[0] / scale;
    return [((atPx[0] - K[2]) * tz) / K[0], ((atPx[1] - K[5]) * tz) / K[4], tz];
}
const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
];
const det3 = (m) =>
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6]);
const transpose3 = (m) => Float64Array.from([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
/** The nearest rotation to a 3 x 3 matrix with a positive determinant, by Newton's iteration for the polar factor. */
function nearestRotation(M) {
    let R = Float64Array.from(M);
    for (let k = 0; k < 60; k++) {
        const inv = invert(R, 3);
        if (!inv) return null;
        const it = transpose3(inv);
        const next = R.map((v, i) => 0.5 * (v + it[i]));
        let d = 0;
        for (let i = 0; i < 9; i++) d = Math.max(d, Math.abs(next[i] - R[i]));
        R = next;
        if (d < 1e-14) break;
    }
    return det3(R) > 0 ? R : null;
}
/** `exp([w]x)`, Rodrigues. */
function expSo3(w) {
    const th = Math.hypot(w[0], w[1], w[2]);
    if (th < 1e-14) return Float64Array.from([1, -w[2], w[1], w[2], 1, -w[0], -w[1], w[0], 1]);
    const [x, y, z] = [w[0] / th, w[1] / th, w[2] / th];
    const c = Math.cos(th);
    const s = Math.sin(th);
    const C = 1 - c;
    return Float64Array.from([
        c + x * x * C,
        x * y * C - z * s,
        x * z * C + y * s,
        y * x * C + z * s,
        c + y * y * C,
        y * z * C - x * s,
        z * x * C - y * s,
        z * y * C + x * s,
        c + z * z * C,
    ]);
}
/** The pose of a homography for a camera `K`: the closed form (scale from the first two columns, the nearest rotation), with the target in front. Null when it has none. */
function poseOf(K, H, centre) {
    const Kinv = invert(K, 3);
    const G = mul3(H, Float64Array.from([1, 0, centre[0], 0, 1, centre[1], 0, 0, 1]));
    const B = mul3(Kinv, G);
    const b1 = [B[0], B[3], B[6]];
    const b2 = [B[1], B[4], B[7]];
    const b3 = [B[2], B[5], B[8]];
    let lam = 2 / (Math.hypot(...b1) + Math.hypot(...b2));
    if (!(Number.isFinite(lam) && lam > 0)) return null;
    if (b3[2] < 0) lam = -lam;
    const r1 = b1.map((v) => v * lam);
    const r2 = b2.map((v) => v * lam);
    const r3 = cross(r1, r2);
    const R = nearestRotation(
        Float64Array.from([r1[0], r2[0], r3[0], r1[1], r2[1], r3[1], r1[2], r2[2], r3[2]]),
    );
    if (!R) return null;
    return { R, t: b3.map((v) => v * lam) };
}
/**
 * Where the camera `K` at the pose `(R, t)` shows the plane point `(X, Y, 0)`, and the two rows of
 * its Jacobian with respect to the six pose parameters `(w, dt)`, for the update `R <- exp([w]x) R`,
 * `t <- t + dt`. With `q = R (X, Y, 0)` and `p = q + t`: `dp/dw = -[q]x`, `dp/dt = I`, so the row of
 * a coordinate with gradient `d` in `p` is `(q x d, d)`, since `d . (w x q) = w . (q x d)`.
 * `selfCheck` compares these rows with finite differences before any fit is read.
 */
function reprojection(K, R, t, X, Y) {
    const [fx, fy, cx, cy] = [K[0], K[4], K[2], K[5]];
    const q = [R[0] * X + R[1] * Y, R[3] * X + R[4] * Y, R[6] * X + R[7] * Y];
    const p = [q[0] + t[0], q[1] + t[1], q[2] + t[2]];
    const du = [fx / p[2], 0, (-fx * p[0]) / (p[2] * p[2])];
    const dv = [0, fy / p[2], (-fy * p[1]) / (p[2] * p[2])];
    const row = (d) => [...cross(q, d), d[0], d[1], d[2]];
    return { u: (fx * p[0]) / p[2] + cx, v: (fy * p[1]) / p[2] + cy, depth: p[2], ju: row(du), jv: row(dv) };
}
/**
 * The rigid pose that minimises the weighted squared reprojection error of the inliers, by
 * Levenberg-Marquardt from `start`. `src` are target px, `dst` frame px, `w` the fit's weights
 * (only those above 0 count). Null when a point goes behind the camera or a step is singular.
 */
function rigidRefit(K, start, src, dst, w, centre) {
    let R = Float64Array.from(start.R);
    let t = [...start.t];
    const [fx, fy, cx, cy] = [K[0], K[4], K[2], K[5]];
    const cost = (Rm, tv) => {
        let s = 0;
        for (let i = 0; i < w.length; i++) {
            if (!(w[i] > 0)) continue;
            const X = src[2 * i] - centre[0];
            const Y = src[2 * i + 1] - centre[1];
            const pz = Rm[6] * X + Rm[7] * Y + tv[2];
            if (!(pz > 0)) return Infinity;
            const u = (fx * (Rm[0] * X + Rm[1] * Y + tv[0])) / pz + cx;
            const v = (fy * (Rm[3] * X + Rm[4] * Y + tv[1])) / pz + cy;
            s += w[i] * ((u - dst[2 * i]) ** 2 + (v - dst[2 * i + 1]) ** 2);
        }
        return s;
    };
    let c0 = cost(R, t);
    if (!Number.isFinite(c0)) return null;
    let mu = 1e-3;
    let iterations = 0;
    for (; iterations < 200; iterations++) {
        const A = new Float64Array(36);
        const g = new Float64Array(6);
        for (let i = 0; i < w.length; i++) {
            if (!(w[i] > 0)) continue;
            const X = src[2 * i] - centre[0];
            const Y = src[2 * i + 1] - centre[1];
            const { u, v, ju, jv } = reprojection(K, R, t, X, Y);
            const ru = u - dst[2 * i];
            const rv = v - dst[2 * i + 1];
            for (let a = 0; a < 6; a++) {
                g[a] += w[i] * (ju[a] * ru + jv[a] * rv);
                for (let b = 0; b < 6; b++) A[a * 6 + b] += w[i] * (ju[a] * ju[b] + jv[a] * jv[b]);
            }
        }
        let improved = false;
        for (let tries = 0; tries < 30; tries++) {
            const D = Float64Array.from(A);
            for (let a = 0; a < 6; a++) D[a * 6 + a] *= 1 + mu;
            const inv = invert(D, 6);
            if (!inv) {
                mu *= 10;
                continue;
            }
            const d = new Float64Array(6);
            for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) d[a] -= inv[a * 6 + b] * g[b];
            const R2 = mul3(expSo3([d[0], d[1], d[2]]), R);
            const t2 = [t[0] + d[3], t[1] + d[4], t[2] + d[5]];
            const c1 = cost(R2, t2);
            if (c1 < c0) {
                const gain = c0 - c1;
                R = R2;
                t = t2;
                c0 = c1;
                mu = Math.max(1e-12, mu / 10);
                improved = true;
                if (gain < 1e-14 * (1 + c0)) iterations = 1e9;
                break;
            }
            mu *= 10;
        }
        if (!improved) break;
    }
    return { R, t, cost: c0 };
}
/** The angle, degrees, of the rotation that takes `A` to `B`. */
function rotationAngle(A, B) {
    const M = mul3(B, transpose3(A));
    return (Math.acos(Math.max(-1, Math.min(1, (M[0] + M[4] + M[8] - 1) / 2))) * 180) / Math.PI;
}

/**
 * Checks that can fail, run before any fit is read (the first run of this script had the rotation
 * rows of the Jacobian with the wrong sign, `d x q` for `q x d`: it was found before its output was
 * read, and that output was deleted).
 *  1. A rotation about the optical axis moves the point (1, 0) towards +v: the row's sign.
 *  2. The six Jacobian columns against central differences, at three poses and four points.
 *  3. Exact correspondences of a known pose, from two starts a few degrees and a few percent off:
 *     the pose comes back, with a cost of nothing.
 *  4. Noisy correspondences, from the same two starts: one minimum, not two.
 */
function selfCheck() {
    const K = intrinsics(270, 360);
    let n = 0;
    const must = (ok, what) => {
        n++;
        if (!ok) throw new Error(`b2 self-check failed: ${what}`);
    };
    {
        const I = Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]);
        const { ju, jv } = reprojection(K, I, [0, 0, 500], 1, 0);
        must(Math.abs(jv[2] - K[4] / 500) < 1e-12 && Math.abs(ju[2]) < 1e-12, `dv/dw_z is ${jv[2]}, not +fy / z = ${K[4] / 500}`);
    }
    const poses = [POSES.P1, POSES.P2, { tiltDeg: 5, axisDeg: -40, rollDeg: 70, shift: [0, 0] }];
    for (const pose of poses) {
        const R = rotationOf(pose);
        const t = translationOf(K, 0.45, [134.5 + pose.shift[0], 179.5 + pose.shift[1]]);
        for (const [X, Y] of [[-200, -300], [150, 40], [10, 280], [-90, 120]]) {
            const { ju, jv } = reprojection(K, R, t, X, Y);
            for (let a = 0; a < 6; a++) {
                const h = a < 3 ? 1e-6 : 1e-3;
                const at = (s) => {
                    const d = [0, 0, 0, 0, 0, 0];
                    d[a] = s * h;
                    return reprojection(K, mul3(expSo3([d[0], d[1], d[2]]), R), [t[0] + d[3], t[1] + d[4], t[2] + d[5]], X, Y);
                };
                const fu = (at(1).u - at(-1).u) / (2 * h);
                const fv = (at(1).v - at(-1).v) / (2 * h);
                must(Math.abs(fu - ju[a]) <= 1e-5 * (1 + Math.abs(ju[a])) && Math.abs(fv - jv[a]) <= 1e-5 * (1 + Math.abs(jv[a])), `the Jacobian's column ${a} at (${X}, ${Y}): (${ju[a]}, ${jv[a]}) against central differences (${fu}, ${fv})`);
            }
        }
    }
    const centre = [255.5, 319.5];
    const pts = [];
    for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) pts.push(40 + i * 140, 50 + j * 135);
    const src = Float64Array.from(pts);
    const w = new Float64Array(src.length / 2).fill(1);
    const starts = [
        { dw: [0.06, -0.04, 0.05], dt: [1.03, 0.97, 1.04] },
        { dw: [-0.05, 0.07, -0.08], dt: [0.96, 1.05, 0.97] },
    ];
    for (const pose of [POSES.P1, POSES.P2]) {
        const R = rotationOf(pose);
        const t = translationOf(K, 0.45, [134.5 + pose.shift[0], 179.5 + pose.shift[1]]);
        const exact = new Float64Array(src.length);
        for (let i = 0; i < w.length; i++) {
            const o = reprojection(K, R, t, src[2 * i] - centre[0], src[2 * i + 1] - centre[1]);
            exact[2 * i] = o.u;
            exact[2 * i + 1] = o.v;
        }
        // A fixed, signed disturbance of up to 0.4 px on each coordinate, for the noisy case.
        const noisy = exact.map((v, i) => v + 0.4 * Math.sin(12.9898 * (i + 1)));
        const found = [];
        for (const s of starts) {
            const start = { R: mul3(expSo3(s.dw), R), t: t.map((v, i) => v * s.dt[i]) };
            const fit = rigidRefit(K, start, src, exact, w, centre);
            must(fit !== null && fit.cost < 1e-12 && rotationAngle(fit.R, R) < 1e-5 && Math.hypot(fit.t[0] - t[0], fit.t[1] - t[1], fit.t[2] - t[2]) < 1e-6 * t[2], `exact correspondences: cost ${fit?.cost}, rotation ${fit && rotationAngle(fit.R, R)} deg off`);
            found.push(rigidRefit(K, start, src, noisy, w, centre));
        }
        must(found[0] !== null && found[1] !== null && Math.abs(found[0].cost - found[1].cost) <= 1e-8 * found[0].cost && rotationAngle(found[0].R, found[1].R) < 1e-4, `noisy correspondences from two starts: costs ${found[0]?.cost} and ${found[1]?.cost}`);
        must(found[0].cost > 0.1, "the noisy case has no noise");
    }
    return n;
}
const selfChecks = selfCheck();
console.error(`self-check passed: ${selfChecks} checks`);

const mods = await tool.loadModules();
const { sw, wf, tf, idx } = mods;
const errors = sw.shippedSweepErrors();
const LABELS = predictionLabels();
const rows = [];
const facts = [];
const t0 = Date.now();
for (const name of IMAGES) {
    const d = tool.describe(mods, name, ["D"]);
    const image = d.image;
    const target = tf.trackTarget(d.tables.D, idx.DEFAULT_SCALE_STEP);
    const centre = [(image.width - 1) / 2, (image.height - 1) / 2];
    const grid = gridPoints(image);
    for (const scale of SCALES)
        for (const [view, pose] of Object.entries(POSES)) {
            const frameSize = frameOf(image, scale);
            const K = intrinsics(frameSize.width, frameSize.height);
            const R = rotationOf(pose);
            const base = [
                (frameSize.width - 1) / 2 + pose.shift[0],
                (frameSize.height - 1) / 2 + pose.shift[1],
            ];
            const Hat = (dx, dy, tau) =>
                homographyOf(
                    K,
                    R,
                    translationOf(K, scale, [base[0] + tau * dx, base[1] + tau * dy]),
                    centre,
                );
            const shots = [
                {
                    kind: "full",
                    fraction: null,
                    direction: null,
                    tau: 0,
                    H: Hat(0, 0, 0),
                    visible: tool.visibleFraction(wf, Hat(0, 0, 0), image, frameSize),
                },
            ];
            for (const fraction of Object.keys(tool.FRACTIONS))
                for (const direction of Object.keys(tool.DIRECTIONS)) {
                    const [dx, dy] = tool.DIRECTIONS[direction];
                    const tau = tool.partialOffset(
                        (s) => tool.visibleFraction(wf, Hat(dx, dy, s), image, frameSize),
                        tool.FRACTIONS[fraction],
                    );
                    const H = Hat(dx, dy, tau);
                    const visible = tool.visibleFraction(wf, H, image, frameSize);
                    if (!(Math.abs(visible - tool.FRACTIONS[fraction]) <= 0.002))
                        throw new Error(`a partial frame at ${visible}, not ${fraction}`);
                    shots.push({ kind: "partial", fraction, direction, tau, H, visible });
                }
            for (const x of shots) {
                // The whole target in front of the camera, and the view's true pose recovered from its own homography.
                for (const [cxp, cyp] of [
                    [-0.5, -0.5],
                    [image.width - 0.5, -0.5],
                    [image.width - 0.5, image.height - 0.5],
                    [-0.5, image.height - 0.5],
                ])
                    if (!(x.H[6] * cxp + x.H[7] * cyp + x.H[8] > 0))
                        throw new Error("a corner behind the camera");
                const truePose = poseOf(K, x.H, centre);
                if (!truePose || rotationAngle(truePose.R, R) > 1e-6)
                    throw new Error("the view's homography does not give back its pose");
                const frame = tool.render(mods, image, x.H, scale, SEED, view);
                const inView =
                    x.kind === "partial" ? tool.inViewPoints(wf, image, x.H, frameSize) : null;
                if (x.kind === "full")
                    facts.push(
                        `${name} ${view} at ${scale}: frame ${frameSize.width}x${frameSize.height}, f ${K[0].toFixed(3)}, visible fraction of the full view ${x.visible.toFixed(4)}`,
                    );
                for (const k of errors.keys()) {
                    const start = tool.aboutOf(wf, image, errors[k], x.H);
                    const r = tool.stepOf(mods, target, frame, start);
                    if (!r.ok) continue;
                    const e = gridError(wf, image, r.H, x.H);
                    const { src, dst } = r.correspondences;
                    const w = r.weights;
                    let within1 = 0;
                    let n = 0;
                    for (let i = 0; i < w.length; i++) {
                        if (!(w[i] > 0)) continue;
                        n++;
                        const [tx, ty] = project(x.H, src[2 * i], src[2 * i + 1]);
                        if (Math.hypot(dst[2 * i] - tx, dst[2 * i + 1] - ty) <= 1) within1++;
                    }
                    const rec = {
                        image: name,
                        view,
                        scale,
                        kind: x.kind,
                        fraction: x.fraction,
                        direction: x.direction,
                        prediction: k,
                        label: LABELS[k],
                        cls: classOf(e, scale, false),
                        clsSens: classOf(e, scale, true),
                        e,
                        eIn:
                            inView && inView.length ? tool.inViewError(wf, inView, r.H, x.H) : null,
                        rms: r.stats.rmsError,
                        inliers: n,
                        within1,
                    };
                    for (const [fname, factor] of FOCAL) {
                        const Kf = Float64Array.from([
                            K[0] * factor,
                            0,
                            K[2],
                            0,
                            K[4] * factor,
                            K[5],
                            0,
                            0,
                            1,
                        ]);
                        const init = poseOf(Kf, r.H, centre);
                        const fit = init ? rigidRefit(Kf, init, src, dst, w, centre) : null;
                        const key = fname === "f" ? "" : fname === "f x 0.9" ? "90" : "110";
                        if (!fit) {
                            rec[`eR${key}`] = null;
                            continue;
                        }
                        const Hr = homographyOf(Kf, fit.R, fit.t, centre);
                        rec[`eR${key}`] = gridError(wf, image, Hr, x.H);
                        rec[`eInR${key}`] =
                            inView && inView.length ? tool.inViewError(wf, inView, Hr, x.H) : null;
                        if (key === "") {
                            rec.rotInitDeg = rotationAngle(init.R, R);
                            rec.rotFitDeg = rotationAngle(fit.R, R);
                            let sw2 = 0;
                            for (let i = 0; i < w.length; i++) if (w[i] > 0) sw2 += w[i];
                            rec.rmsR = Math.sqrt(fit.cost / sw2);
                        }
                    }
                    rows.push(rec);
                }
            }
            console.error(
                `${name} ${view} at ${scale}: ${shots.length} frames, ${rows.length} accepted so far, ${((Date.now() - t0) / 1000).toFixed(0)} s`,
            );
        }
}
const text = rows.map((r) => JSON.stringify(r) + "\n").join("");
writeFileSync(join(OUT, "b2-rows.jsonl"), text);

const isLarge = (r) => r.cls === "large" || r.clsSens === "large";
const cls3 = (r) =>
    r.cls === "right" ? "right" : isLarge(r) ? (r.within1 / r.inliers >= 0.8 ? "E" : "W") : "small";
const med = (v) => pct(sortNum(v), 0.5);
const f2 = (x) => (x === undefined || x === null || Number.isNaN(x) ? "-" : x.toFixed(3));
const L = [];
const steps = IMAGES.length * SCALES.length * Object.keys(POSES).length * 13 * errors.length;
L.push(
    `Part B2: views P1 and P2, arm D, seed ${SEED}, scales ${SCALES.join(" and ")}, full and partial (3 fractions x 4 directions): ${steps} steps, ${rows.length} accepted.`,
);
L.push(
    `P1: tilt ${POSES.P1.tiltDeg} deg about the in-plane axis at ${POSES.P1.axisDeg} deg from the target's x axis, then a roll of ${POSES.P1.rollDeg} deg, the centre shown ${POSES.P1.shift.join(", ")} px from the frame's centre; P2: tilt ${POSES.P2.tiltDeg} deg about the axis at ${POSES.P2.axisDeg} deg, roll ${POSES.P2.rollDeg} deg, shift ${POSES.P2.shift.join(", ")} px. Depth of the centre f / scale; K = intrinsics(frame width, frame height). A partial view moves the target parallel to the image plane at that depth.`,
);
L.push(...facts);
const large = rows.filter(isLarge);
L.push(
    "",
    `large fits (either reading): ${large.length} (primary ${rows.filter((r) => r.cls === "large").length}, sensitivity ${rows.filter((r) => r.clsSens === "large").length}); E ${large.filter((r) => cls3(r) === "E").length}, W ${large.filter((r) => cls3(r) === "W").length}; right ${rows.filter((r) => r.cls === "right").length}; small ${rows.filter((r) => cls3(r) === "small").length}.`,
);
L.push(
    large.length < 20
        ? "FEWER THAN 20 LARGE FITS: the comparison on E and W fits cannot be read; the right fits' figures stand."
        : "20 large fits or more: the comparison on E and W fits is read below.",
);
L.push(
    "",
    "class | kind | fits | e of the step's homography: p50, p90 | e of the rigid refit: p50, p90 | refits with a lower e | refits right (e < 0.5) | refits still large | no refit",
);
const stillLarge = (r, key) =>
    classOf(r[key], r.scale, false) === "large" || classOf(r[key], r.scale, true) === "large";
for (const [fname, key] of [
    ["the true f", "eR"],
    ["f x 0.9", "eR90"],
    ["f x 1.1", "eR110"],
]) {
    L.push(`-- the fit is given ${fname} --`);
    for (const cls of ["E", "W", "right", "small"])
        for (const kind of ["partial", "full", "both"]) {
            const sel = rows.filter((r) => cls3(r) === cls && (kind === "both" || r.kind === kind));
            const ok = sel.filter((r) => r[key] !== null && r[key] !== undefined);
            const eH = sortNum(ok.map((r) => r.e));
            const eR = sortNum(ok.map((r) => r[key]));
            L.push(
                [
                    cls,
                    kind,
                    sel.length,
                    `${f2(pct(eH, 0.5))}, ${f2(pct(eH, 0.9))}`,
                    `${f2(pct(eR, 0.5))}, ${f2(pct(eR, 0.9))}`,
                    ok.filter((r) => r[key] < r.e).length,
                    ok.filter((r) => r[key] < 0.5).length,
                    ok.filter((r) => stillLarge(r, key)).length,
                    sel.length - ok.length,
                ].join(" | "),
            );
        }
}
L.push(
    "",
    "per image and view, the true f: accepted | right | E | W | right fits whose refit is not right | large fits whose refit is right",
);
for (const image of IMAGES)
    for (const view of Object.keys(POSES)) {
        const sel = rows.filter((r) => r.image === image && r.view === view);
        L.push(
            [
                `${image} ${view}`,
                sel.length,
                sel.filter((r) => r.cls === "right").length,
                sel.filter((r) => cls3(r) === "E").length,
                sel.filter((r) => cls3(r) === "W").length,
                sel.filter((r) => r.cls === "right" && !(r.eR < 0.5)).length,
                sel.filter((r) => isLarge(r) && r.eR < 0.5).length,
            ].join(" | "),
        );
    }
{
    const rr = rows.filter((r) => r.cls === "right" && r.eR !== null);
    const ratio = sortNum(rr.map((r) => r.eR / r.e));
    L.push(
        "",
        `right fits, the true f: e_rigid / e_homography p10 ${f2(pct(ratio, 0.1))}, p50 ${f2(pct(ratio, 0.5))}, p90 ${f2(pct(ratio, 0.9))}; the largest e_rigid ${f2(Math.max(...rr.map((r) => r.eR)))}; rotation error of the refit, degrees, p50 ${f2(med(rr.map((r) => r.rotFitDeg)))}, p90 ${f2(pct(sortNum(rr.map((r) => r.rotFitDeg)), 0.9))}.`,
    );
    const lg = large.filter((r) => r.eR !== null);
    if (lg.length)
        L.push(
            `large fits, the true f: rotation error of the pose of the step's homography, degrees, p50 ${f2(med(lg.map((r) => r.rotInitDeg)))}; of the refit, p50 ${f2(med(lg.map((r) => r.rotFitDeg)))}, p90 ${f2(pct(sortNum(lg.map((r) => r.rotFitDeg)), 0.9))}; the refit's weighted RMS on its inliers p50 ${f2(med(lg.map((r) => r.rmsR)))} px against the homography's ${f2(med(lg.map((r) => r.rms)))} px.`,
        );
    const part = rows.filter(
        (r) => r.kind === "partial" && r.eIn !== null && r.eInR !== null && r.eInR !== undefined,
    );
    for (const cls of ["E", "W", "right"]) {
        const s = part.filter((r) => cls3(r) === cls);
        if (s.length)
            L.push(
                `partial views, ${cls}: the in-view error, homography p50 ${f2(med(s.map((r) => r.eIn)))}, rigid refit p50 ${f2(med(s.map((r) => r.eInR)))} (${s.length} fits).`,
            );
    }
}
L.push(
    "",
    `rows SHA-256 ${createHash("sha256").update(text).digest("hex")}; script SHA-256 ${createHash(
        "sha256",
    )
        .update(readFileSync(fileURLToPath(import.meta.url)))
        .digest("hex")}; node ${process.version}; ${((Date.now() - t0) / 1000).toFixed(0)} s.`,
);
writeFileSync(join(OUT, "b2-rigid.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
