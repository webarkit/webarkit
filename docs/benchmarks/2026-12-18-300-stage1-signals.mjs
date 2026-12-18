/*
 *  2026-12-18-300-stage1-signals.mjs
 *  webarkit
 *
 *  This file is part of webarkit.
 *
 *  SPDX-License-Identifier: LGPL-3.0-or-later
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU Lesser General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU Lesser General Public License for more details.
 *
 *  You should have received a copy of the GNU Lesser General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 *  Copyright 2026 WebARKit.
 *
 *  Author(s): Walter Perdan @kalwalt https://github.com/kalwalt
 *
 */

/**
 * #300, M14's Stage 1: step-verdict signals beyond the residual, on #294's sweep. **A measurement
 * on synthetic frames; it adopts nothing.** The registration and the results are the record's
 * (`2026-12-18-300-m14-stage1-signals.md`).
 *
 *     T=docs/benchmarks/2026-12-18-300-stage1-signals.mjs
 *     node --experimental-transform-types $T --self-test
 *     node --experimental-transform-types $T --out <dir> [--trial] [--scales 0.45] [--ref294 <jsonl>]
 *     node $T --analyse <dir>
 *
 * **The run** is #294's loop (`2026-12-11-294-sweep-scales.mjs`, `runMode`, which is not exported:
 * the loop is copied here), with the candidates computed on each lifted fit `L`. Every helper #294
 * and #290 export is imported.
 *
 * **The candidates** (`signalsOf`), each with a direction fixed before the run (`CANDIDATES`):
 * - **Q** `L.quality`; refuse when low.
 * - **C** the area of the hull of the `src` points with a weight above 0 ÷ the area of the hull of
 *   the attempted patches' centres; refuse when low. 0 for fewer than 3 points or a degenerate hull.
 * - **M_s** |ln(s_fit ÷ s_pred)|; refuse when high. **M_t** the displacement of the target centre's
 *   image between the prediction and the fit ÷ s_fit, target px; refuse when high.
 * - **A_in**, **A_all** the median, over the correspondences with a weight above 0 and over all the
 *   attempted patches, of the ZNCC between a patch and the frame read through `L.H`; refuse when low.
 *
 * **How A reads the frame.** `sampleFrame`, `bilinear`, `footprint` and `inside` are not exported by
 * `align_patch.ts`, so the frame is read at level 0, one bilinear sample per patch pixel, with the
 * package's rule copied (`bilinear`, `windowInside`). Where a patch's alignment would start on
 * level 0 and be point-sampled there, this is what `sampleFrame` reads; `otherLevel` counts the
 * windows for which it would not be.
 *
 * **Fatal checks in the run** (nothing is written if one fails): #294's own, repeated; the row
 * lines equal to #294's counted rows at the run's scales, byte for byte, and on a counted run their
 * SHA-256 (`ROWS294_SHA`); the row schema (`rowSchemaRefusal`) on #294's counted rows and on this
 * run's, with the signals.
 *
 * Writes `<out>/signals.jsonl` (a header, then one row per step), `<out>/rows294.jsonl` (#294's
 * rows, no header) and `<out>/signals-summary.json` (the header, the checks, the timings).
 * `--analyse` writes `<dir>/readings.txt` (primary) and `<dir>/readings-sensitivity.txt`. The run
 * prints no signal value.
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { predictionLabels, RIGHT_PX, GROSS_PX, RECORD } from "./2026-12-10-290-stage1-sweep.mjs";
import { SHIPPED_FORM, TODAY, S_SWEEP, apparentScale, formResult, equivalenceRefusal } from "./2026-12-10-290-stage1-forms.mjs";
import { SCALES, LARGE_TARGET_PX, TARGET_WIDTH, TAU_GRID, GAMMA_GRID, classOf, class92, pct, viewsAt, lines290, runArgs, completenessRefusal } from "./2026-12-11-294-sweep-scales.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPT_REL = "docs/benchmarks/2026-12-18-300-stage1-signals.mjs";
const SWEEP_TXT = "docs/benchmarks/2026-12-10-290-stage1-out/sweep.txt";
const INPUTS = [
    "docs/benchmarks/2026-12-11-294-sweep-scales.mjs",
    "docs/benchmarks/2026-12-10-290-stage1-sweep.mjs",
    "docs/benchmarks/2026-12-10-290-stage1-forms.mjs",
    "packages/nft-tracker/ground-truth/tracking/track_frame_sweep.ts",
    "packages/nft-tracker/src/tracking/track_frame.ts",
    "packages/nft-tracker/src/tracking/align_patch.ts",
    "packages/nft-tracker/ground-truth/fixtures/warped_frames.ts",
    "examples/targets/pinball.wnft",
    "packages/nft-tracker/ground-truth/fixtures/pinball-target-640.pgm",
    SWEEP_TXT,
];
/** SHA-256 of #294's counted rows without their header line (its record, "The rows across machines"). */
export const ROWS294_SHA = "584f1ee5d2ad47fe87f2488dcf1ad9308c91d1314ed9f15252a3be9240018946";
const REF294_REL = "_reports/2026-12-11-294-sweep-scales/run/sweep-scales.jsonl";
const GROUPS = ["pooled", "shipped", "m2"];
/** The refuse-when-low candidates' mirrored grid, for the information-only reading (b): -3 to -0.05, step 0.05. */
export const GAMMA_NEG = Array.from({ length: 60 }, (_, k) => (k - 60) / 20);

function fail(why) {
    console.error(`300-stage1-signals: ${why}`);
    process.exit(1);
}

// --- the candidates ---------------------------------------------------------------------------

/** The convex hull's area of `pts` (`[x, y]`), by the monotone chain; 0 for fewer than 3 points or a degenerate hull. */
export function hullArea(pts) {
    if (pts.length < 3) return 0;
    const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (points) => {
        const h = [];
        for (const q of points) {
            while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
            h.push(q);
        }
        h.pop();
        return h;
    };
    const hull = [...half(p), ...half(p.reverse())];
    if (hull.length < 3) return 0;
    let twice = 0;
    hull.forEach((a, i) => {
        const b = hull[(i + 1) % hull.length];
        twice += a[0] * b[1] - b[0] * a[1];
    });
    return Math.abs(twice) / 2;
}

/** C: `hullArea(inliers) ÷ hullArea(attempted)`, in [0, 1]; 0 when either hull has no area. */
export function coverage(inliers, attempted) {
    const all = hullArea(attempted);
    return all > 0 ? Math.min(1, hullArea(inliers) / all) : 0;
}

const projectPoint = (H, x, y) => {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
};
/** M_s: |ln(s_fit ÷ s_pred)| at `centre`; null when either scale is not finite and positive. */
export function impliedScale(H, start, centre) {
    const m = Math.abs(Math.log(apparentScale(H, centre[0], centre[1]) / apparentScale(start, centre[0], centre[1])));
    return Number.isFinite(m) ? m : null;
}
/** M_t: the distance between `centre`'s images under `H` and `start`, frame px, ÷ s_fit: target px; null when not finite. */
export function impliedShift(H, start, centre) {
    const [ax, ay] = projectPoint(H, centre[0], centre[1]);
    const [bx, by] = projectPoint(start, centre[0], centre[1]);
    const m = Math.hypot(ax - bx, ay - by) / apparentScale(H, centre[0], centre[1]);
    return Number.isFinite(m) ? m : null;
}

/** `align_patch.ts`'s `bilinear`, copied (it is not exported). */
export function bilinear(data, w, h, x, y) {
    const x0 = Math.min(Math.floor(x), w - 2);
    const y0 = Math.min(Math.floor(y), h - 2);
    const ax = x - x0;
    const ay = y - y0;
    const i = y0 * w + x0;
    const top = data[i] + ax * (data[i + 1] - data[i]);
    const bottom = data[i + w] + ax * (data[i + w + 1] - data[i + w]);
    return top + ay * (bottom - top);
}
/** `align_patch.ts`'s `inside` at level 0, unmoved, point-sampled (it is not exported). */
export const windowInside = (warped, w, h) => warped.minX >= 0 && warped.maxX <= w - 1 && warped.minY >= 0 && warped.maxY <= h - 1;
/** The frame's level-0 value at each of a warped window's samples. */
export function sampleWindow(frame, warped) {
    const out = new Float64Array(warped.x.length);
    for (let i = 0; i < out.length; i++) out[i] = bilinear(frame.data, frame.width, frame.height, warped.x[i], warped.y[i]);
    return out;
}
/** The ZNCC of `values` with `pixels[offset …]`, clamped to [-1, 1]; 0 when either has no spread. */
export function zncc(values, pixels, offset) {
    const n = values.length;
    let mv = 0;
    let mt = 0;
    for (let i = 0; i < n; i++) {
        mv += values[i];
        mt += pixels[offset + i];
    }
    mv /= n;
    mt /= n;
    let vv = 0;
    let tt = 0;
    let vt = 0;
    for (let i = 0; i < n; i++) {
        const v = values[i] - mv;
        const t = pixels[offset + i] - mt;
        vv += v * v;
        tt += t * t;
        vt += v * t;
    }
    const d = Math.sqrt(vv * tt);
    return d > 0 ? Math.max(-1, Math.min(1, vt / d)) : 0;
}
/** One patch's ZNCC at `H`, `{ value, prepared }`; `value` null when its window is not inside the frame. */
export function patchAppearance(al, frame, target, q, H) {
    const prepared = al.preparePatch(target.patches, q, target.scaleStep, H);
    if (!prepared.ok || !windowInside(prepared.warped, frame.width, frame.height)) return { value: null, prepared };
    return { value: zncc(sampleWindow(frame, prepared.warped), prepared.patch.pixels, prepared.patch.offset), prepared };
}
const sortNum = (a) => [...a].sort((x, y) => x - y);
/** The median of the values that exist (#294's percentile rule, `pct` at 0.5), or -1 when none does. */
export function medianOrRefused(values) {
    const v = sortNum(values.filter((x) => x !== null));
    return v.length ? pct(v, 0.5) : -1;
}

/**
 * Every candidate on one lifted fit. `outcome` is `tf.PatchOutcome`. `cost`, when given, gathers each
 * candidate's time, ms. A_all's cost includes A_in's: it samples the same patches and the rest.
 */
export function signalsOf({ al, frame, target, L, start, centre, outcome, targetArea, cost = null }) {
    const clock = () => performance.now();
    const t0 = clock();
    const Q = L.quality;
    const t1 = clock();
    const attempted = [];
    const observed = [];
    for (let q = 0; q < L.outcomes.length; q++) {
        if (L.outcomes[q] !== outcome.Culled) attempted.push(q);
        if (L.outcomes[q] === outcome.Observed) observed.push(q);
    }
    const t2 = clock();
    const src = L.correspondences.src;
    const points = [];
    for (let k = 0; k < L.weights.length; k++) if (L.weights[k] > 0) points.push([src[2 * k], src[2 * k + 1]]);
    const area = hullArea(points);
    const C = coverage(points, attempted.map((q) => [target.centres[2 * q], target.centres[2 * q + 1]]));
    const t3 = clock();
    const Ms = impliedScale(L.H, start, centre);
    const t4 = clock();
    const Mt = impliedShift(L.H, start, centre);
    const t5 = clock();
    const inlier = observed.filter((_, k) => L.weights[k] > 0);
    const read = new Map();
    for (const q of inlier) read.set(q, patchAppearance(al, frame, target, q, L.H));
    const inValues = inlier.map((q) => read.get(q).value);
    const Ain = medianOrRefused(inValues);
    const t6 = clock();
    for (const q of attempted) if (!read.has(q)) read.set(q, patchAppearance(al, frame, target, q, L.H));
    const allValues = attempted.map((q) => read.get(q).value);
    const Aall = medianOrRefused(allValues);
    const t7 = clock();
    if (cost) {
        const index = t2 - t1;
        cost.fits++;
        cost.Q += t1 - t0;
        cost.C += index + t3 - t2;
        cost.Ms += t4 - t3;
        cost.Mt += t5 - t4;
        cost.Ain += index + t6 - t5;
        cost.Aall += index + t7 - t5;
    }
    // The correspondences are the observed patches in patch order, as the types say: checked, not assumed.
    if (observed.length !== L.weights.length || observed.some((q, k) => src[2 * k] !== target.centres[2 * q] || src[2 * k + 1] !== target.centres[2 * q + 1])) throw new Error("the correspondences are not the observed patches in patch order");
    // Windows with a value that the alignment would read otherwise than at level 0, one point per pixel.
    const rootStep = Math.sqrt(target.scaleStep);
    let otherLevel = 0;
    for (const { value, prepared } of read.values()) if (value !== null && prepared.warped.scaleAtCentre > rootStep) otherLevel++;
    const count = (v) => v.filter((x) => x !== null).length;
    return { Q, C, Ctarget: area / targetArea, Ms, Mt, Ain, Aall, nIn: inlier.length, nInRead: count(inValues), nAttempted: attempted.length, nAllRead: count(allValues), otherLevel };
}

/** A candidate's value on a row, or null when it has none: the fit is then refused at every threshold. */
const SIG = (key) => (r) => r.signals[key] ?? null;
const APP = (key, n) => (r) => (r.signals[n] > 0 ? r.signals[key] : null);
/** The candidates, in the registered order, with the side each refuses. */
export const CANDIDATES = [
    { id: "Q", refuse: "low", value: SIG("Q") },
    { id: "C", refuse: "low", value: SIG("C") },
    { id: "M_s", refuse: "high", value: SIG("Ms") },
    { id: "M_t", refuse: "high", value: SIG("Mt") },
    { id: "A_in", refuse: "low", value: APP("Ain", "nInRead") },
    { id: "A_all", refuse: "low", value: APP("Aall", "nAllRead") },
];
/** The residual alone, through the same code: the baseline. */
export const RESIDUAL = { id: "F (residual alone)", refuse: "high", value: (r) => r.lifted.rms };

// --- the row schema (Qodo's finding 4 on #299) ------------------------------------------------

const within = (x, lo, hi) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;
const isCount = (x) => Number.isInteger(x) && x >= 0;
/** Why a row cannot enter the readings, or null. `withSignals` also checks this tool's signals. */
export function rowSchemaRefusal(row, withSignals) {
    if (row === null || typeof row !== "object") return "not an object";
    const at = `scale ${row.scale} ${row.target} seed ${row.seed} view ${row.view} prediction ${row.prediction}`;
    if (!within(row.scale, Number.MIN_VALUE, Infinity)) return `${at}: scale`;
    if (row.target !== "shipped" && row.target !== "m2") return `${at}: target`;
    for (const k of ["seed", "view", "prediction"]) if (!isCount(row[k])) return `${at}: ${k}`;
    if (typeof row.label !== "string") return `${at}: label`;
    if (typeof row.shipped?.ok !== "boolean") return `${at}: shipped.ok`;
    const L = row.lifted;
    if (typeof L?.ok !== "boolean") return `${at}: lifted.ok`;
    if (!L.ok) {
        if (typeof L.loss !== "string") return `${at}: a refused lifted step without its loss`;
        return withSignals && row.signals !== null ? `${at}: signals on a step with no lifted fit` : null;
    }
    if (!within(L.rms, 0, Infinity)) return `${at}: lifted.rms`;
    if (!within(L.e, 0, Infinity)) return `${at}: lifted.e`;
    if (!isCount(L.inliers)) return `${at}: lifted.inliers`;
    if (typeof L.sUsable !== "boolean") return `${at}: lifted.sUsable`;
    if (L.sUsable && !within(L.s, Number.MIN_VALUE, Infinity)) return `${at}: lifted.s`;
    if (L.cls !== classOf(L.e, row.scale, false)) return `${at}: lifted.cls ${L.cls} is not its error's class`;
    if (L.clsSens !== classOf(L.e, row.scale, true)) return `${at}: lifted.clsSens ${L.clsSens} is not its error's class`;
    if (!withSignals) return null;
    const S = row.signals;
    if (S === null || typeof S !== "object") return `${at}: signals missing`;
    if (!within(S.Q, 0, 1)) return `${at}: signals.Q`;
    if (!within(S.C, 0, 1)) return `${at}: signals.C`;
    if (!within(S.Ctarget, 0, 1)) return `${at}: signals.Ctarget`;
    for (const k of ["Ms", "Mt"]) if (!within(S[k], 0, Infinity) && !(S[k] === null && !L.sUsable)) return `${at}: signals.${k}`;
    for (const k of ["Ain", "Aall"]) if (!within(S[k], -1, 1)) return `${at}: signals.${k}`;
    for (const k of ["nIn", "nInRead", "nAttempted", "nAllRead", "otherLevel"]) if (!isCount(S[k])) return `${at}: signals.${k}`;
    if (S.nIn !== L.inliers || S.nInRead > S.nIn || S.nAllRead > S.nAttempted || S.nIn > S.nAttempted) return `${at}: signals' counts`;
    if ((S.nInRead === 0 && S.Ain !== -1) || (S.nAllRead === 0 && S.Aall !== -1)) return `${at}: an appearance with no window read is not -1`;
    return null;
}
/** The first row the schema refuses, or null; a large fit in the sensitivity reading must be large in the primary one. */
export function rowsRefusal(rows, withSignals) {
    for (const r of rows) {
        const why = rowSchemaRefusal(r, withSignals);
        if (why) return why;
        if (r.lifted.ok && r.lifted.clsSens === "large" && r.lifted.cls !== "large") return `scale ${r.scale} ${r.target} prediction ${r.prediction}: large in the sensitivity reading only`;
    }
    return null;
}

// --- the exact separating sets ----------------------------------------------------------------

/**
 * Every rule is read in one orientation: a fit has a key `k`, and is kept at `u` when `k ≤ u`. For a
 * refuse-when-high candidate `k` is the value and `u` the threshold `t`; for a refuse-when-low one
 * both are negated. A fit without a value has `k = +∞` and no `u` (finite, or -∞: refuse all) keeps
 * it. The scaled form divides the value by `(S_SWEEP / s_fit)^γ`, so `u` is `t` at every scale.
 */
export function keyOf(candidate, row, gamma = 0) {
    const v = candidate.value(row);
    if (v === null) return Infinity;
    if (gamma === 0) return candidate.refuse === "high" ? v : -v;
    if (!row.lifted.sUsable) return Infinity;
    const x = v / Math.pow(S_SWEEP / row.lifted.s, gamma);
    return candidate.refuse === "high" ? x : -x;
}
/** A reading's fits as `{ right, large, lost }`: the keys, and the right fits another rule already refused. */
export function keysOf(candidate, fits, cls, { gamma = 0, tau = Infinity } = {}) {
    const right = [];
    const large = [];
    let lost = 0;
    for (const r of fits) {
        const c = cls(r);
        if (c === "small") continue;
        const passes = r.lifted.rms <= tau;
        if (c === "right") passes ? right.push(keyOf(candidate, r, gamma)) : lost++;
        else if (passes) large.push(keyOf(candidate, r, gamma));
    }
    return { right, large, lost };
}
const maxOf = (a) => a.reduce((m, x) => (x > m ? x : m), -Infinity);
const minOf = (a) => a.reduce((m, x) => (x < m ? x : m), Infinity);
/** The exact set of `u` that refuses no right fit and keeps no large one, `[lo, hi)`; `some` false when empty. */
export function separatingSet({ right, large, lost }) {
    const lo = maxOf(right);
    const hi = minOf(large);
    return { lo, hi, lost, some: lost === 0 && lo < Infinity && lo < hi };
}
/**
 * The fewest refused right plus kept large fits over every `u`, exactly. The errors change only at a
 * key, and a smallest count is always reached at -∞ (refuse all) or at a right fit's key: those are
 * tried, and of equal counts the smallest `u` (the strictest threshold) is given.
 */
export function nearMiss({ right, large, lost }) {
    const R = sortNum(right.filter((k) => k < Infinity));
    const G = sortNum(large);
    const none = right.length - R.length;
    let best = { u: -Infinity, refused: lost + right.length, kept: 0 };
    let g = 0;
    for (let i = 0; i < R.length; i++) {
        if (i + 1 < R.length && R[i + 1] === R[i]) continue;
        while (g < G.length && G[g] <= R[i]) g++;
        const refused = lost + none + R.length - (i + 1);
        if (refused + g < best.refused + best.kept) best = { u: R[i], refused, kept: g };
    }
    return { ...best, errors: best.refused + best.kept };
}

const n6 = (x) => (x === Infinity ? "+inf" : x === -Infinity ? "-inf" : String(Number(x.toPrecision(6))));
/** A threshold `u` in the candidate's own sign. */
const tOf = (candidate, u) => (candidate.refuse === "high" ? u : -u);
/** A separating set in the candidate's own `t`: `[a, b)` when it refuses high, `(a, b]` when it refuses low. */
export function showSet(candidate, s) {
    const a = n6(tOf(candidate, s.lo));
    const b = n6(tOf(candidate, s.hi));
    if (s.some) return candidate.refuse === "high" ? `${s.lo === -Infinity ? "(" : "["}${a}, ${b})` : `(${b}, ${a}${s.lo === -Infinity ? ")" : "]"}`;
    if (s.lost) return `none (${s.lost} right fits refused by the residual)`;
    const [r, l] = candidate.refuse === "high" ? ["largest", "smallest"] : ["smallest", "largest"];
    return `none (${r} right ${s.lo === Infinity ? "has no value" : a}, ${l} large ${b})`;
}
const showT = (candidate, u) => (u === -Infinity ? "refuse all" : `t ${n6(tOf(candidate, u))}`);

// --- the readings -----------------------------------------------------------------------------

const five = (v) => {
    const s = sortNum(v);
    return s.length ? `min ${n6(s[0])} p10 ${n6(pct(s, 0.1))} p50 ${n6(pct(s, 0.5))} p90 ${n6(pct(s, 0.9))} max ${n6(s[s.length - 1])}` : "none";
};
/** The values of a grid as runs of neighbours, `a-b`. */
const runsOf = (grid, chosen, d) => {
    const out = [];
    for (let i = 0; i < grid.length; i++) {
        if (!chosen.has(grid[i])) continue;
        let j = i;
        while (j + 1 < grid.length && chosen.has(grid[j + 1])) j++;
        out.push(i === j ? grid[i].toFixed(d) : `${grid[i].toFixed(d)}-${grid[j].toFixed(d)}`);
        i = j;
    }
    return out.length ? out.join(", ") : "none";
};

/** Reads the rows once per class reading. `sens` selects the sensitivity classes. */
export function analysis(rows, sens) {
    const cls = (r) => (sens ? r.lifted.clsSens : r.lifted.cls);
    const scales = [...new Set(rows.map((r) => r.scale))].sort((a, b) => a - b);
    const lifted = rows.filter((r) => r.lifted.ok);
    const fits = {};
    for (const g of GROUPS) {
        const G = lifted.filter((r) => g === "pooled" || r.target === g);
        fits[g] = { all: G, at: Object.fromEntries(scales.map((s) => [s, G.filter((r) => r.scale === s)])) };
    }
    /** A form over a grid: the separating set at each grid value, and the best near miss (ties: the first grid value). */
    const sweep = (c, group, grid, param) => {
        const sets = [];
        let best = null;
        let tied = 0;
        for (const x of grid) {
            const keys = keysOf(c, group, cls, { [param]: x });
            sets.push({ x, set: separatingSet(keys) });
            const m = nearMiss(keys);
            if (!best || m.errors < best.errors) {
                best = { ...m, x };
                tied = 1;
            } else if (m.errors === best.errors) tied++;
        }
        return { sets, best: { ...best, tied } };
    };
    /** A point's errors at each scale, pooled, and the small fits it keeps. */
    const point = (c, u, opts) => {
        const per = scales.map((s) => {
            const { right, large, lost } = keysOf(c, fits.pooled.at[s], cls, opts);
            return `${s} ${lost + right.filter((k) => !(k <= u)).length}+${large.filter((k) => k <= u).length}`;
        });
        const small = fits.pooled.all.filter((r) => cls(r) === "small" && r.lifted.rms <= (opts.tau ?? Infinity) && keyOf(c, r, opts.gamma ?? 0) <= u);
        return { per: per.join(", "), small };
    };
    return { cls, scales, fits, sweep, point };
}

/** Whether a candidate's three registered forms have a separating set over every scale, pooled. */
export function formsSeparate(A, c) {
    const some = (grid, param) => A.sweep(c, A.fits.pooled.all, grid, param).sets.some((x) => x.set.some);
    return {
        fixed: separatingSet(keysOf(c, A.fits.pooled.all, A.cls)).some,
        scaled: some(GAMMA_GRID, "gamma"),
        "beside the residual": some(TAU_GRID, "tau"),
    };
}

const smallLine = (small) => {
    const e = small.map((r) => r.lifted.e);
    const t = small.map((r) => r.lifted.eTarget);
    return small.length ? `${small.length}; e frame px ${five(e)}; target px ${five(t)}` : "0";
};

/** Readings 1-5 as lines, for one class reading. */
export function readings(rows, sens) {
    const A = analysis(rows, sens);
    const { cls, scales, fits, sweep, point } = A;
    const L = [];
    const span = `${scales[0]}-${scales[scales.length - 1]} (${scales.length} scales)`;
    L.push(`Classes: ${sens ? `SENSITIVITY: large = e >= ${GROSS_PX} frame px` : `PRIMARY: large = e / s_v >= ${n6(LARGE_TARGET_PX)} target px`}; right = e < ${RIGHT_PX} frame px; small = the rest. Only lifted fits enter.`);
    L.push("Sets are exact, from the extreme right and large values: [a, b) for a candidate that refuses high (keep when X <= t), (a, b] for one that refuses low (keep when X >= t).");
    L.push("A near miss is 'refused right + kept large'; of equal counts the first grid value and the strictest t are given. Percentiles: sorted[min(n-1, floor(p n))].");
    L.push("");
    L.push("== Class counts ==");
    const n = (a, k) => a.filter((r) => cls(r) === k).length;
    const counts = (a) => `lifted ${a.length}, right ${n(a, "right")}, large ${n(a, "large")}, small ${n(a, "small")}`;
    for (const s of scales) L.push(`${s}: ${GROUPS.map((g) => `${g}: ${counts(fits[g].at[s])}`).join(" | ")}`);
    L.push(`all: ${GROUPS.map((g) => `${g}: ${counts(fits[g].all)}`).join(" | ")}`);
    const all = fits.pooled.all;
    const S = (k) => all.reduce((a, r) => a + r.signals[k], 0);
    L.push(`windows: attempted ${S("nAttempted")}, read ${S("nAllRead")}, of which the alignment would not read at level 0 by points ${S("otherLevel")}; fits with no A_in ${all.filter((r) => !r.signals.nInRead).length}, with no A_all ${all.filter((r) => !r.signals.nAllRead).length}; s_fit unusable ${all.filter((r) => !r.lifted.sUsable).length}`);

    for (const c of [...CANDIDATES, RESIDUAL]) {
        const base = c === RESIDUAL;
        L.push("");
        L.push(`== ${c.id}: refuse when ${c.refuse}${base ? " (the baseline)" : ""} ==`);
        L.push("-- the values, pooled --");
        for (const s of scales) for (const k of ["right", "large"]) {
            const at = fits.pooled.at[s].filter((r) => cls(r) === k);
            L.push(`${s} ${k}: ${five(at.map((r) => c.value(r)).filter((v) => v !== null))}`);
            if (c.id === "C") L.push(`${s} ${k}, / the target's area: ${five(at.map((r) => r.signals.Ctarget))}`);
        }
        L.push("-- 1. fixed: the separating set of t --");
        for (const s of [...scales, null]) L.push(`${s === null ? `all, ${span}` : s}: ${GROUPS.map((g) => `${g} ${showSet(c, separatingSet(keysOf(c, s === null ? fits[g].all : fits[g].at[s], cls)))}`).join(" | ")}`);
        const fixed = nearMiss(keysOf(c, fits.pooled.all, cls));
        const fixedPoint = point(c, fixed.u, {});
        const forms = [["fixed", `${showT(c, fixed.u)}`, fixed, fixedPoint]];

        const gridForm = (title, name, grid, param, d, only) => {
            const pooled = sweep(c, fits.pooled.all, grid, param);
            L.push(`-- ${title} --`);
            const others = only ? [] : ["shipped", "m2"].map((g) => [g, sweep(c, fits[g].all, grid, param)]);
            pooled.sets.forEach(({ x, set }, i) => {
                // The τ grid is printed where something separates, and at its ends; γ in full.
                const edge = param === "gamma" || i === 0 || i === grid.length - 1;
                if (edge || set.some || others.some(([, o]) => o.sets[i].set.some)) L.push(`${name} ${x.toFixed(d)}: ${[`pooled ${showSet(c, set)}`, ...others.map(([g, o]) => `${g} ${showSet(c, o.sets[i].set)}`)].join(" | ")}`);
            });
            const feasible = (sets) => runsOf(grid, new Set(sets.filter((y) => y.set.some).map((y) => y.x)), d);
            L.push(`${name} with a separating set over all, ${span}: ${[`pooled ${feasible(pooled.sets)}`, ...others.map(([g, o]) => `${g} ${feasible(o.sets)}`)].join(" | ")}`);
            for (const s of scales) L.push(`${name} with a separating set at ${s}: ${(only ? ["pooled"] : GROUPS).map((g) => `${g} ${feasible(sweep(c, fits[g].at[s], grid, param).sets)}`).join(" | ")}`);
            const b = pooled.best;
            return [title.replace(/^\d\. /, ""), `${name} ${b.x.toFixed(d)} (${b.tied} of ${grid.length} grid values tie), ${showT(c, b.u)}`, b, point(c, b.u, { [param]: b.x })];
        };
        forms.push(gridForm("2. scaled: threshold t (0.45 / s_fit)^gamma", "gamma", GAMMA_GRID, "gamma", 2));
        if (!base) forms.push(gridForm("3. beside the residual: rms <= tau and the candidate", "tau", TAU_GRID, "tau", 3));
        L.push(`-- 4. the near miss over all, ${span}, pooled: errors = refused right + kept large; then per scale --`);
        for (const [name, where, m, p] of forms) L.push(`${name}: ${m.errors} = ${m.refused} + ${m.kept} at ${where}; per scale ${p.per}`);
        L.push("-- 5. small fits kept at each form's near miss, pooled --");
        for (const [name, , , p] of forms) L.push(`${name}: ${smallLine(p.small)}`);
        if (base) continue;
        L.push("-- information only, no part of the criterion --");
        const tauFree = maxOf(fits.pooled.all.filter((r) => cls(r) === "right").map((r) => r.lifted.rms));
        const free = keysOf(c, fits.pooled.all, cls, { tau: tauFree });
        const m = nearMiss(free);
        const pf = point(c, m.u, { tau: tauFree });
        L.push(`(a) beside the residual at tau ${n6(tauFree)}, the largest right RMS: ${showSet(c, separatingSet(free))}; near miss ${m.errors} = ${m.refused} + ${m.kept} at ${showT(c, m.u)}; per scale ${pf.per}`);
        if (c.refuse === "low") {
            const [, where, b, p] = gridForm("(b) scaled with gamma below 0", "gamma", GAMMA_NEG, "gamma", 2, true);
            L.push(`(b) near miss ${b.errors} = ${b.refused} + ${b.kept} at ${where}; per scale ${p.per}`);
        }
    }
    return L;
}

/** The criterion, applied: a candidate passes when one of its forms separates over every scale, pooled, in both readings. */
export function verdicts(rows) {
    const P = analysis(rows, false);
    const S = analysis(rows, true);
    return CANDIDATES.map((c) => {
        const p = formsSeparate(P, c);
        const s = formsSeparate(S, c);
        const both = Object.keys(p).filter((k) => p[k] && s[k]);
        const word = (x) => Object.entries(x).map(([k, v]) => `${k} ${v ? "a set" : "none"}`).join(", ");
        return { id: c.id, pass: both.length > 0, line: `${c.id}: ${both.length ? `PASS (${both.join(", ")})` : "no pass"}; primary: ${word(p)}; sensitivity: ${word(s)}` };
    });
}

// --- the run ----------------------------------------------------------------------------------

function arg(name) {
    const i = process.argv.indexOf(name);
    if (i < 0) return null;
    const v = process.argv[i + 1];
    if (v === undefined || v.startsWith("--")) fail(`${name} needs a value`);
    return v;
}
const git = (...a) => execFileSync("git", a, { cwd: ROOT }).toString().trim();
const shaOf = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sha = (abs) => shaOf(readFileSync(abs));
const sameF64 = (a, b) => a.length === b.length && Array.prototype.every.call(a, (x, i) => Object.is(x, b[i]));

/** #294's `loadModules` (not exported), with `align_patch.ts` and, for the self-test, `frame_pyramid.ts` beside its four. */
async function loadModules() {
    registerHooks({
        resolve(specifier, context, next) {
            try {
                return next(specifier, context);
            } catch (e) {
                const fromTs = typeof context.parentURL === "string" && context.parentURL.endsWith(".ts");
                if (e && e.code === "ERR_MODULE_NOT_FOUND" && fromTs && specifier.endsWith(".js")) return next(`${specifier.slice(0, -3)}.ts`, context);
                throw e;
            }
        },
    });
    const load = (rel) => import(pathToFileURL(join(ROOT, rel)).href);
    return {
        sw: await load("packages/nft-tracker/ground-truth/tracking/track_frame_sweep.ts"),
        tf: await load("packages/nft-tracker/src/tracking/track_frame.ts"),
        idx: await load("packages/nft-tracker/src/index.ts"),
        wf: await load("packages/nft-tracker/ground-truth/fixtures/warped_frames.ts"),
        al: await load("packages/nft-tracker/src/tracking/align_patch.ts"),
        fp: await load("packages/nft-tracker/src/tracking/frame_pyramid.ts"),
    };
}

/** #294's counted run from its file's text: `{ lines, rows }`, its rows checked against their SHA-256, the schema and completeness, or `{ error }`. */
export function readRef294(text, expected = ROWS294_SHA) {
    const cut = text.indexOf("\n") + 1;
    const body = text.slice(cut);
    if (shaOf(body) !== expected) return { error: `its rows hash to ${shaOf(body)}, not ${expected}` };
    const lines = body.split("\n").slice(0, -1);
    const rows = lines.map((l) => JSON.parse(l));
    const why = rowsRefusal(rows, false) ?? completenessRefusal(JSON.parse(text.slice(0, cut)), rows);
    return why ? { error: `the row schema refuses ${why}` } : { lines, rows };
}
function loadRef294(path) {
    if (!existsSync(path)) fail(`#294's counted rows are not at ${path}: give them with --ref294`);
    const ref = readRef294(readFileSync(path, "utf8"));
    if (ref.error) fail(`#294's counted rows, ${path}: ${ref.error}`);
    return { path, ...ref };
}
/** Whether this run's row lines are #294's, in its order, or the first that is not. */
export function linesRefusal(mine, theirs) {
    if (mine.length !== theirs.length) return `${mine.length} rows, #294 has ${theirs.length} at these scales`;
    const i = mine.findIndex((l, k) => l !== theirs[k]);
    return i < 0 ? null : `row ${i + 1} is not #294's:\n  #294:     ${theirs[i]}\n  this run: ${mine[i]}`;
}

async function runMode() {
    const t0 = Date.now();
    const out = arg("--out") ?? fail("--out <dir> is required");
    const trial = process.argv.includes("--trial");
    const checked = runArgs(arg("--scales"), trial);
    if (checked.error) fail(checked.error);
    const scales = checked.scales;
    if (scales.join() !== SCALES.filter((s) => scales.includes(s)).join()) fail("--scales: give the scales in the registered order");
    const clean = git("status", "--porcelain") === "";
    if (!trial && !clean) fail("the tree is not clean: commit first, or label the run --trial");
    const mainCheckout = dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir"));
    const ref = loadRef294(arg("--ref294") ?? join(mainCheckout, REF294_REL));
    console.error(`#294's counted rows: ${ref.rows.length}, the hash, the row schema and the completeness pass`);
    const { sw, tf, idx, wf, al } = await loadModules();
    // From here to the end of the scale loop: #294's `runMode`, copied, with the signals added.
    if (sw.SHIPPED_OPTIONS.maxFitRms !== TODAY) fail(`SHIPPED_OPTIONS.maxFitRms is ${sw.SHIPPED_OPTIONS.maxFitRms}, not ${TODAY}`);
    const decoded = idx.decode(new Uint8Array(readFileSync(join(ROOT, "examples/targets/pinball.wnft"))));
    if (!decoded.ok) fail(`pinball.wnft: ${decoded.error}`);
    const meta = decoded.target.meta;
    if (meta.widthPx !== sw.image.width || meta.heightPx !== sw.image.height) fail(`pinball.wnft is ${meta.widthPx}x${meta.heightPx}, the sweep fixture ${sw.image.width}x${sw.image.height}`);
    if (sw.image.width !== TARGET_WIDTH) fail(`the fixture is ${sw.image.width} px wide, not ${TARGET_WIDTH}`);
    const targets = { shipped: tf.trackTarget(decoded.target.patches, decoded.target.pyramid.scaleStep), m2: sw.target };
    const errors = sw.shippedSweepErrors();
    const labels = predictionLabels();
    if (errors.length !== labels.length) fail(`${errors.length} predictions, ${labels.length} labels`);
    const near = (a, b) => Math.abs(a - b) < 1e-12;
    errors.forEach((E, k) => {
        const lab = labels[k];
        let m;
        if (lab === "identity") return void (sw.centreRms(E, wf.IDENTITY) === 0 || fail(`label ${k}`));
        if ((m = /^shift (\d) px at ([\d.]+)°$/.exec(lab))) {
            const a = (+m[2] * Math.PI) / 180;
            if (!near(E[2], +m[1] * Math.cos(a)) || !near(E[5], +m[1] * Math.sin(a))) fail(`label ${k} (${lab}) is not its prediction`);
        } else if ((m = /^roll ([+-])(\d)°$/.exec(lab))) {
            const a = ((m[1] === "+" ? 1 : -1) * +m[2] * Math.PI) / 180;
            if (!near(E[0], Math.cos(a)) || !near(E[3], Math.sin(a))) fail(`label ${k} (${lab}) is not its prediction`);
        } else if ((m = /^scale x(1\/)?([\d.]+)$/.exec(lab))) {
            const fac = m[1] ? 1 / +m[2] : +m[2];
            if (!near(E[0], fac) || !near(E[4], fac) || E[1] !== 0) fail(`label ${k} (${lab}) is not its prediction`);
        } else fail(`label ${k}: ${lab}`);
    });
    const lifted = { ...sw.SHIPPED_OPTIONS, maxFitRms: Infinity };
    const centre = [(sw.image.width - 1) / 2, (sw.image.height - 1) / 2];
    const targetArea = sw.image.width * sw.image.height;
    const cost = { fits: 0, liftedStep: 0, liftedSteps: 0, Q: 0, C: 0, Ms: 0, Mt: 0, Ain: 0, Aall: 0 };
    const rows = [];
    const lines294 = [];
    const perScale = {};
    for (const scale of scales) {
        const ts = Date.now();
        const views = viewsAt(scale, wf, sw);
        if (scale === S_SWEEP) views.forEach((H, v) => sameF64(H, sw.VIEWS[v]) || fail(`view ${v} at ${S_SWEEP} is not sw.VIEWS[${v}] bit for bit`));
        const at06 = {};
        const scaleRows = [];
        for (const [name, target] of Object.entries(targets)) {
            at06[name] = { right: 0, wrong: 0 };
            for (let seed = 1; seed <= 5; seed++) {
                const frames = views.map((H) => wf.renderWarp(sw.image, H, { ...sw.RENDER, seed }));
                views.forEach((H, v) => {
                    errors.forEach((E, k) => {
                        const start = sw.about(E, H);
                        const shipped = tf.trackFrame(frames[v], target, null, start, sw.SHIPPED_OPTIONS, null);
                        const tl = performance.now();
                        const L = tf.trackFrame(frames[v], target, null, start, lifted, null);
                        cost.liftedStep += performance.now() - tl;
                        cost.liftedSteps++;
                        const s = L.ok ? apparentScale(L.H, centre[0], centre[1]) : null;
                        const why = equivalenceRefusal(shipped, formResult(SHIPPED_FORM, L, s));
                        if (why) fail(`scale ${scale} ${name} seed ${seed} view ${v} prediction ${k}: the equivalence fails: ${why}`);
                        if (shipped.ok) sw.centreRms(shipped.H, H) < RIGHT_PX ? at06[name].right++ : at06[name].wrong++;
                        const e = L.ok ? sw.centreRms(L.H, H) : null;
                        if (L.ok && !Number.isFinite(e)) fail(`scale ${scale} ${name} seed ${seed} view ${v} prediction ${k}: error ${e}`);
                        const sUsable = L.ok && Number.isFinite(s) && s > 0;
                        const row = {
                            scale,
                            target: name,
                            seed,
                            view: v,
                            prediction: k,
                            label: labels[k],
                            shipped: { ok: shipped.ok, loss: shipped.ok ? null : shipped.loss },
                            lifted: L.ok
                                ? { ok: true, loss: null, inliers: L.stats.inliers, rms: L.stats.rmsError, s: sUsable ? s : null, sUsable, e, eTarget: e / scale, cls: classOf(e, scale, false), clsSens: classOf(e, scale, true), cls92: scale === S_SWEEP ? class92(e, labels[k]) : null }
                                : { ok: false, loss: L.loss, inliers: L.stats?.inliers ?? null, rms: null, s: null, sUsable: false, e: null, eTarget: null, cls: null, clsSens: null, cls92: null },
                        };
                        lines294.push(JSON.stringify(row));
                        scaleRows.push({ ...row, signals: L.ok ? signalsOf({ al, frame: frames[v], target, L, start, centre, outcome: tf.PatchOutcome, targetArea, cost }) : null });
                    });
                });
            }
        }
        if (scale === S_SWEEP) {
            for (const name of ["shipped", "m2"]) if (at06[name].right !== RECORD[name].right || at06[name].wrong !== RECORD[name].wrong) fail(`${name} at 0.6: ${at06[name].right} right, ${at06[name].wrong} wrong; the record has ${RECORD[name].right} and ${RECORD[name].wrong}`);
            const wrong06 = scaleRows.filter((r) => r.target === "m2" && r.shipped.ok && r.lifted.cls92 !== "right");
            const g = wrong06.filter((r) => r.lifted.cls92 === "gross").length;
            if (g !== 8 || wrong06.length - g !== 16) fail(`m2 at 0.6: ${g} gross and ${wrong06.length - g} other by #92's rule, not 8 and 16`);
            const module = sw.shippedSweep();
            if (module.right.length !== at06.shipped.right || module.wrong.length !== at06.shipped.wrong) fail(`shippedSweep gives ${module.right.length}/${module.wrong.length}, this run ${at06.shipped.right}/${at06.shipped.wrong}`);
            const mine = lines290(scaleRows, at06);
            const theirs = readFileSync(join(ROOT, SWEEP_TXT), "utf8").replace(/\r/g, "").split("\n").filter((l) => l.length);
            if (mine.length !== theirs.length) fail(`#290's sweep.txt has ${theirs.length} lines, this run regenerates ${mine.length}`);
            mine.forEach((l, i) => l === theirs[i] || fail(`#290's sweep.txt line ${i + 1} differs:\n  committed: ${theirs[i]}\n  this run:  ${l}`));
        }
        rows.push(...scaleRows);
        perScale[scale] = { steps: scaleRows.length, at06, seconds: (Date.now() - ts) / 1000 };
        console.error(`scale ${scale}: ${scaleRows.length} steps, ${perScale[scale].seconds} s`);
    }
    // #294's rows, byte for byte: against its counted file at the run's scales, and the whole by its hash.
    const theirs = ref.lines.filter((_, i) => scales.includes(ref.rows[i].scale));
    const unlike = linesRefusal(lines294, theirs);
    if (unlike) fail(unlike);
    const text294 = lines294.join("\n") + "\n";
    if (!trial && shaOf(text294) !== ROWS294_SHA) fail(`rows294.jsonl hashes to ${shaOf(text294)}, not ${ROWS294_SHA}`);
    const head = {
        kind: "300-stage1-signals",
        trial,
        label: trial ? "TRIAL, not for the record" : null,
        script: { path: SCRIPT_REL, commit: git("log", "-1", "--format=%H", "--", SCRIPT_REL) || null },
        head: git("rev-parse", "HEAD"),
        clean,
        scales,
        inputs: { ...Object.fromEntries(INPUTS.map((r) => [r, sha(join(ROOT, r))])), [REF294_REL]: sha(ref.path) },
        parameters: { RIGHT_PX, GROSS_PX, S_SWEEP, LARGE_TARGET_PX, TODAY, RECORD, targetCentre: centre, targetArea, frame: sw.CAMERA, render: { ...sw.RENDER, seed: "1-5" }, candidates: CANDIDATES.map((c) => `${c.id}: refuse when ${c.refuse}`) },
        node: process.version,
        startedAt: new Date(t0).toISOString(),
    };
    const signalLines = [head, ...rows].map((r) => JSON.stringify(r));
    // The schema is read on the rows as a reader will parse them, so a non-finite value shows as null.
    const parsed = signalLines.slice(1).map((l) => JSON.parse(l));
    const refused = rowsRefusal(parsed, true) ?? completenessRefusal(head, parsed);
    if (refused) fail(`the row schema refuses ${refused}`);
    const textSignals = signalLines.join("\n") + "\n";
    const perFit = Object.fromEntries(["Q", "C", "Ms", "Mt", "Ain", "Aall"].map((k) => [k, (1000 * cost[k]) / cost.fits]));
    const summary = {
        perScale,
        steps: rows.length,
        seconds: (Date.now() - t0) / 1000,
        fatalChecks: "passed",
        schema: { rows294Counted: ref.rows.length, thisRun: parsed.length, refused: 0 },
        rows294: { lines: lines294.length, sha256: shaOf(text294), equalTo294: true },
        signals: { lines: signalLines.length, sha256: shaOf(textSignals) },
        cost: { liftedFits: cost.fits, liftedSteps: cost.liftedSteps, liftedStepMeanUs: (1000 * cost.liftedStep) / cost.liftedSteps, addedMeanUsPerLiftedFit: perFit },
    };
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "signals.jsonl"), textSignals);
    writeFileSync(join(out, "rows294.jsonl"), text294);
    writeFileSync(join(out, "signals-summary.json"), JSON.stringify({ header: head, summary }, null, 2) + "\n");
    console.log(JSON.stringify({ label: head.label, scales, steps: rows.length, seconds: summary.seconds, rows294: summary.rows294, schema: summary.schema, fatalChecks: "passed" }));
}

// --- the analysis -----------------------------------------------------------------------------

function analyseMode() {
    const dir = arg("--analyse") ?? fail("--analyse <dir>");
    const p = join(dir, "signals.jsonl");
    if (!existsSync(p)) fail(`${p} missing`);
    const lines = readFileSync(p, "utf8").split("\n").filter(Boolean);
    const head = JSON.parse(lines[0]);
    if (head.kind !== "300-stage1-signals") fail("not a 300-stage1-signals output");
    const rows = lines.slice(1).map((l) => JSON.parse(l));
    const why = rowsRefusal(rows, true) ?? completenessRefusal(head, rows);
    if (why) fail(`the row schema refuses ${why}`);
    const { summary } = JSON.parse(readFileSync(join(dir, "signals-summary.json"), "utf8"));
    if (summary.signals.sha256 !== sha(p)) fail("signals-summary.json is not this run's");
    if (summary.rows294.sha256 !== sha(join(dir, "rows294.jsonl"))) fail("rows294.jsonl is not this run's");
    const banner = [
        `#300, step-verdict signals on #294's sweep. Run: head ${head.head}, clean ${head.clean}, ${head.label ?? "counted"}, script ${head.script.commit}, scales ${head.scales.join(", ")}, node ${head.node}, started ${head.startedAt}.`,
        `Run file: signals.jsonl, ${lines.length} lines, SHA-256 ${sha(p)}. rows294.jsonl: ${summary.rows294.lines} lines, SHA-256 ${summary.rows294.sha256}.`,
        `The row schema passes on all ${rows.length} rows of this run and, in the run, on #294's ${summary.schema.rows294Counted} counted rows.`,
        "",
    ];
    const us = (x) => `${x.toFixed(2)} us`;
    const c = summary.cost;
    const tail = [
        "",
        "== 6. Cost, for information: mean added time per lifted fit, this run's machine ==",
        ...Object.entries(c.addedMeanUsPerLiftedFit).map(([k, v]) => `${k}: ${us(v)}`),
        `(A_all's includes A_in's patches; over ${c.liftedFits} lifted fits; a step without a fit adds nothing. The lifted step itself: ${us(c.liftedStepMeanUs)} mean over ${c.liftedSteps} steps.)`,
        "",
        "== The criterion: a form with a separating set over every scale, pooled, in both readings ==",
        ...verdicts(rows).map((v) => v.line),
    ];
    for (const [file, sens] of [
        ["readings.txt", false],
        ["readings-sensitivity.txt", true],
    ])
        writeFileSync(join(dir, file), [...banner, ...readings(rows, sens), ...tail].join("\n") + "\n");
    console.log(`wrote ${join(dir, "readings.txt")} and ${join(dir, "readings-sensitivity.txt")}`);
}

// --- the self-test ----------------------------------------------------------------------------

async function selfTest() {
    const fails = [];
    const T = (n, ok) => {
        console.log(`${ok ? "ok  " : "FAIL"} ${n}`);
        if (!ok) fails.push(n);
    };
    const close = (a, b, eps = 1e-12) => Math.abs(a - b) <= eps;
    const { tf, al, fp } = await loadModules();
    const I = Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]);

    // C.
    const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
    T("hull: a 10 x 10 square, with an inner and an edge point, is 100", hullArea(square) === 100 && hullArea([...square, [5, 5], [5, 0]]) === 100);
    T("hull: a 3-4-5 triangle is 6, in any order", hullArea([[0, 0], [4, 0], [0, 3]]) === 6 && hullArea([[0, 3], [4, 0], [0, 0]]) === 6);
    T("hull: two points, three collinear points and repeated points are 0", hullArea([[0, 0], [1, 1]]) === 0 && hullArea([[0, 0], [1, 1], [2, 2]]) === 0 && hullArea([[1, 1], [1, 1], [1, 1]]) === 0);
    T("C: the triangle that is half the square is 0.5, the whole is 1", coverage([[0, 0], [10, 0], [0, 10]], square) === 0.5 && coverage(square, square) === 1);
    T("C: degenerate inliers, or degenerate attempted patches, are 0", coverage([[0, 0], [5, 5], [10, 10]], square) === 0 && coverage(square.slice(0, 2), square) === 0 && coverage([], [[0, 0], [1, 1], [2, 2]]) === 0);

    // M.
    const centre = [255.5, 319.5];
    const P = Float64Array.from([0.3, 0.05, 20, -0.04, 0.31, 30, 0.0002, -0.0001, 1]);
    T("M at H = start is 0", impliedScale(P, P, centre) === 0 && impliedShift(P, P, centre) === 0);
    const at = (s, tx, ty) => Float64Array.from([s, 0, tx, 0, s, ty, 0, 0, 1]);
    const known = at(0.5, 135 - 0.5 * centre[0], 180 - 0.5 * centre[1]);
    const moved = at(0.25, 138 - 0.25 * centre[0], 184 - 0.25 * centre[1]);
    T("M on a known scale and shift: ln 2, and (3, 4) frame px at s 0.5 = 10 target px", close(impliedScale(known, moved, centre), Math.log(2)) && close(impliedShift(known, moved, centre), 10, 1e-9));
    T("M_s is the same both ways; M_t divides by the fit's scale", close(impliedScale(moved, known, centre), Math.log(2)) && close(impliedShift(moved, known, centre), 20, 1e-9));
    T("M has no value on a collapsed fit", impliedScale(at(0, 1, 1), known, centre) === null && impliedShift(at(0, 1, 1), known, centre) === null);

    // A. A textured toy image, and patches cut from it at level 0.
    const W = 64;
    const image = { width: W, height: W, data: Uint8Array.from({ length: W * W }, (_, i) => Math.round(128 + 50 * Math.sin((i % W) / 3.1) * Math.cos(Math.floor(i / W) / 2.7) + 30 * Math.sin((i % W) / 5 + Math.floor(i / W) / 4))) };
    const tableOf = (spots) => {
        const size = 8;
        const pixels = new Uint8Array(spots.length * 64);
        spots.forEach(([l, t], q) => {
            for (let i = 0; i < 64; i++) pixels[q * 64 + i] = image.data[(t + Math.floor(i / 8)) * W + l + (i % 8)];
        });
        return { count: spots.length, patchSize: size, pixels, left: Uint16Array.from(spots, (s) => s[0]), top: Uint16Array.from(spots, (s) => s[1]), level: new Uint8Array(spots.length) };
    };
    const spots = [[8, 8], [40, 8], [8, 40], [40, 40], [24, 24], [30, 12]];
    const step = Math.cbrt(2);
    const toy = tf.trackTarget(tableOf(spots), step);
    T("A: a patch read from its own image at the identity is 1", spots.every((_, q) => close(patchAppearance(al, image, toy, q, I).value, 1)));
    T("A: the inverted image gives -1, a flat one 0", close(patchAppearance(al, { ...image, data: image.data.map((v) => 255 - v) }, toy, 0, I).value, -1) && patchAppearance(al, { ...image, data: new Uint8Array(W * W).fill(90) }, toy, 0, I).value === 0);
    T("A: a window half outside, behind the camera or beyond the frame has no value", patchAppearance(al, image, toy, 0, at(1, -9, 0)).value === null && patchAppearance(al, image, toy, 0, at(1, 500, 0)).value === null && patchAppearance(al, image, toy, 3, Float64Array.from([1, 0, 0, 0, 1, 0, -0.1, 0, 1])).value === null);
    T("A: a window on the frame's last column is inside", patchAppearance(al, image, toy, 1, at(1, 16, 0)).value !== null && patchAppearance(al, image, toy, 1, at(1, 16.001, 0)).value === null);
    T("A: the median is #294's percentile rule, -1 with no value", medianOrRefused([0.1, null, 0.9, 0.5]) === 0.5 && medianOrRefused([0.2, 0.4]) === 0.4 && medianOrRefused([null, null]) === -1 && medianOrRefused([]) === -1);
    // The copied sampling against the package: the residual alignPatch reports is the RMS of the window
    // at its own answer, less gain and bias. A shift of the warp moves the window by it.
    const built = fp.buildFramePyramid(image, { levels: 1, scaleStep: step });
    const agree = spots.map((_, q) => {
        const start = at(1, 0.6, -0.4);
        const r = al.alignPatch(built.pyramid, toy.patches, q, step, start, { maxIterations: 30, epsilon: 0.01, photometric: true });
        if (!r.ok || !r.observation.converged) return false;
        const o = r.observation;
        const H = at(1, 0.6 + o.x - (toy.centres[2 * q] + 0.6), -0.4 + o.y - (toy.centres[2 * q + 1] - 0.4));
        const { prepared } = patchAppearance(al, image, toy, q, H);
        const v = sampleWindow(image, prepared.warped);
        let sum = 0;
        for (let i = 0; i < 64; i++) sum += (v[i] - o.gain * toy.patches.pixels[q * 64 + i] - o.bias) ** 2;
        return close(Math.sqrt(sum / 64), o.residual, 1e-9);
    });
    T("A: the copied sampling reproduces alignPatch's own residual on the toy patches", agree.length === 6 && agree.every(Boolean));

    // Every candidate through signalsOf, on a fabricated lifted fit.
    const O = tf.PatchOutcome;
    const outcomes = Uint8Array.from([O.Observed, O.Observed, O.Observed, O.Observed, O.Lost, O.Culled]);
    const fit = (H, weights) => ({ ok: true, H, quality: 0.4321, weights: Float64Array.from(weights), outcomes, correspondences: { src: toy.centres.slice(0, 8), dst: toy.centres.slice(0, 8) } });
    const run = (L, cost = null) => signalsOf({ al, frame: image, target: toy, L, start: I, centre: [31.5, 31.5], outcome: O, targetArea: W * W, cost });
    const cost = { fits: 0, Q: 0, C: 0, Ms: 0, Mt: 0, Ain: 0, Aall: 0 };
    const sig = run(fit(I, [1, 0.5, 0.5, 0]), cost);
    T("signals: Q is L.quality", sig.Q === 0.4321);
    T("signals: C reads the weights above 0 over the attempted patches (a triangle of their square: 0.5)", sig.C === 0.5 && sig.Ctarget === 512 / (W * W));
    T("signals: the culled patch is not attempted, the lost one is; A is 1 at the truth", sig.nAttempted === 5 && sig.nIn === 3 && sig.nAllRead === 5 && close(sig.Ain, 1) && close(sig.Aall, 1) && sig.Ms === 0 && sig.Mt === 0);
    T("signals: the cost is gathered once per fit", cost.fits === 1 && cost.Aall >= cost.Ain);
    const gone = run(fit(at(1, 500, 0), [1, 1, 1, 1]));
    T("signals: a fit with no window inside the frame has A = -1", gone.Ain === -1 && gone.Aall === -1 && gone.nInRead === 0 && gone.nAllRead === 0 && gone.Mt === 500);
    T("signals: a window seen past its own scale is counted as read otherwise", run(fit(at(1.5, -16, -16), [1, 1, 1, 1])).otherLevel > 0 && sig.otherLevel === 0);
    let threw = false;
    try {
        run({ ...fit(I, [1, 1, 1, 1]), correspondences: { src: toy.centres.slice(2, 10), dst: toy.centres.slice(2, 10) } });
    } catch {
        threw = true;
    }
    T("signals: correspondences out of patch order are refused", threw);

    // The exact intervals.
    const hi = { id: "hi", refuse: "high", value: (r) => r.x };
    const lo = { id: "lo", refuse: "low", value: (r) => r.x };
    const F = (x, cls, rms = 0.1, s = 0.45) => ({ x, lifted: { cls, rms, s, sUsable: true } });
    const cls = (r) => r.lifted.cls;
    const set = (c, fits, o) => showSet(c, separatingSet(keysOf(c, fits, cls, o)));
    T("fixed, refuse high: [largest right, smallest large)", set(hi, [F(1, "right"), F(2, "right"), F(3, "large"), F(1.5, "small")]) === "[2, 3)");
    T("fixed, refuse low: (largest large, smallest right]", set(lo, [F(0.8, "right"), F(0.6, "right"), F(0.5, "large")]) === "(0.5, 0.6]");
    T("a tie between a right and a large fit does not separate", set(hi, [F(2, "right"), F(2, "large")]).startsWith("none") && set(lo, [F(2, "right"), F(2, "large")]).startsWith("none"));
    T("an empty class constrains nothing", set(hi, [F(2, "right")]) === "[2, +inf)" && set(lo, [F(2, "right")]) === "(-inf, 2]" && set(hi, [F(3, "large")]) === "(-inf, 3)" && set(lo, [F(3, "large")]) === "(3, +inf)");
    T("a right fit with no value: none; a large one: no bound", set(lo, [F(null, "right"), F(0.1, "large")]).startsWith("none") && set(lo, [F(0.5, "right"), F(null, "large")]) === "(-inf, 0.5]");
    // At s 0.225 and gamma 1 the threshold is 2t: a value of 4 there needs t >= 2.
    const scaledToy = [F(2, "right"), F(3, "large"), F(4, "right", 0.1, 0.225), F(7, "large", 0.1, 0.225)];
    T("scaled, refuse high: gamma 0 none, gamma 1 [2, 3)", set(hi, scaledToy).startsWith("none") && set(hi, scaledToy, { gamma: 1 }) === "[2, 3)");
    T("scaled, refuse low: gamma 1 (1.5, 2]", set(lo, [F(2, "right"), F(1, "large"), F(4, "right", 0.1, 0.225), F(3, "large", 0.1, 0.225)], { gamma: 1 }) === "(1.5, 2]");
    const beside = [F(1, "right", 0.5), F(2, "large", 0.4), F(0.5, "large", 0.7)];
    T("beside the residual: tau 0.6 drops the large fit at 0.7: [1, 2)", set(hi, beside).startsWith("none") && set(hi, beside, { tau: 0.6 }) === "[1, 2)" && set(hi, beside, { tau: 0.5 }) === "[1, 2)");
    T("beside the residual: a right fit refused by tau leaves no set", set(hi, beside, { tau: 0.45 }) === "none (1 right fits refused by the residual)");
    // The near miss, against a count at every distinct threshold.
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const exact = Array.from({ length: 300 }, () => {
        const fits = Array.from({ length: 12 }, () => F(rnd() < 0.1 ? null : Math.floor(rnd() * 8), rnd() < 0.5 ? "right" : "large", rnd()));
        return [hi, lo].every((c) => {
            const keys = keysOf(c, fits, cls, { tau: 0.8 });
            const at = (u) => keys.lost + keys.right.filter((k) => !(k <= u)).length + keys.large.filter((k) => k <= u).length;
            const us = [-Infinity, ...[...keys.right, ...keys.large].filter((k) => k < Infinity).flatMap((k) => [k - 0.5, k, k + 0.5])];
            const m = nearMiss(keys);
            const min = Math.min(...us.map(at));
            return m.errors === min && at(m.u) === min && !us.some((u) => u < m.u && at(u) === min) && separatingSet(keys).some === (min === 0);
        });
    });
    T("the near miss equals a count at every distinct threshold, at the strictest, and is 0 exactly where a set exists, on 300 random toy sets", exact.every(Boolean));
    T("the near miss: 0 for a separated pair, 1 for a tied one", nearMiss(keysOf(hi, [F(1, "right"), F(2, "large")], cls)).errors === 0 && nearMiss(keysOf(hi, [F(2, "right"), F(2, "large")], cls)).errors === 1);

    // The row schema.
    const good = (over = {}, liftedOver = {}, signalsOver = {}) => {
        const scale = over.scale ?? 0.45;
        const e = liftedOver.e ?? 0.2;
        return { scale, target: "shipped", seed: 1, view: 0, prediction: 0, label: "identity", shipped: { ok: true, loss: null }, lifted: { ok: true, loss: null, inliers: 12, rms: 0.3, s: scale, sUsable: true, e, eTarget: e / scale, cls: classOf(e, scale, false), clsSens: classOf(e, scale, true), cls92: null, ...liftedOver }, signals: { Q: 0.5, C: 0.6, Ctarget: 0.3, Ms: 0.01, Mt: 1, Ain: 0.9, Aall: 0.8, nIn: liftedOver.inliers ?? 12, nInRead: liftedOver.inliers ?? 12, nAttempted: 48, nAllRead: 48, otherLevel: 0, ...signalsOver }, ...over };
    };
    const refusedLift = { ok: false, loss: "too-few-patches", inliers: null, rms: null, s: null, sUsable: false, e: null, eTarget: null, cls: null, clsSens: null, cls92: null };
    T("schema: a whole row passes, with and without its signals, and a refused step", rowSchemaRefusal(good(), true) === null && rowSchemaRefusal({ ...good(), signals: undefined }, false) === null && rowSchemaRefusal({ ...good(), lifted: refusedLift, signals: null }, true) === null);
    const without = (key) => {
        const r = good();
        delete r.lifted[key];
        return r;
    };
    T("schema: a row that keeps its key but lacks a fit field is refused (rms, e, inliers, s, cls, clsSens, ok)", ["rms", "e", "inliers", "s", "cls", "clsSens", "ok", "sUsable"].every((k) => rowSchemaRefusal(without(k), false) !== null));
    T("schema: a missing key field is refused", ["scale", "target", "seed", "view", "prediction"].every((k) => rowSchemaRefusal({ ...good(), [k]: undefined }, false) !== null));
    T("schema: a class that is not its error's is refused", /cls large/.test(rowSchemaRefusal(good({}, { cls: "large" }), false) ?? "") && /clsSens small/.test(rowSchemaRefusal(good({}, { clsSens: "small" }), false) ?? ""));
    T("schema: a non-finite value, null once written, is refused", rowSchemaRefusal(JSON.parse(JSON.stringify(good({}, { rms: NaN }))), false) !== null && rowSchemaRefusal(JSON.parse(JSON.stringify(good({}, {}, { Aall: NaN }))), true) !== null);
    T("schema: a missing signal, or one out of its range, is refused with the signal clause only", [["Q", 1.1], ["C", -0.1], ["Ms", null], ["Mt", undefined], ["Ain", 1.5], ["Aall", -2], ["nIn", 3]].every(([k, v]) => rowSchemaRefusal(good({}, {}, { [k]: v }), true) !== null && rowSchemaRefusal(good({}, {}, { [k]: v }), false) === null));
    T("schema: M without a value passes only where s_fit is unusable", rowSchemaRefusal(good({}, { s: null, sUsable: false }, { Ms: null, Mt: null }), true) === null);

    // #294's rows: the file's hash and schema, and the line-by-line comparison.
    const refText = (rows) => [{ trial: true, scales: [0.45] }, ...rows].map((r) => JSON.stringify(r)).join("\n") + "\n";
    const whole = [];
    for (const target of ["shipped", "m2"]) for (let s = 1; s <= 5; s++) for (let view = 0; view <= 1; view++) for (let prediction = 0; prediction < 137; prediction++) whole.push({ ...good(), target, seed: s, view, prediction });
    const hashOf = (rows) => shaOf(refText(rows).slice(refText(rows).indexOf("\n") + 1));
    const holed = whole.map((r, i) => (i === 700 ? { ...r, lifted: { ...r.lifted, cls: undefined } } : r));
    T("#294's rows: a whole file with its hash passes; another hash, a hole in a row, a missing row are refused", readRef294(refText(whole), hashOf(whole)).rows?.length === 2740 && /hash to/.test(readRef294(refText(whole)).error ?? "") && /lifted\.cls/.test(readRef294(refText(holed), hashOf(holed)).error ?? "") && /a missing row/.test(readRef294(refText(whole.slice(1)), hashOf(whole.slice(1))).error ?? ""));
    T("#294's rows: equal lines pass; a changed, a swapped and a missing line are refused", linesRefusal(["a", "b"], ["a", "b"]) === null && /^row 2 /.test(linesRefusal(["a", "c"], ["a", "b"]) ?? "") && /^row 1 /.test(linesRefusal(["b", "a"], ["a", "b"]) ?? "") && /^1 rows/.test(linesRefusal(["a"], ["a", "b"]) ?? ""));

    // The whole analysis on fabricated rows: no right fits at 0.1, no large ones at 0.2, every step refused at 0.15.
    const fab = [
        good({ scale: 0.1 }, { e: 3, rms: 0.5, inliers: 9 }, { Q: 0.2, C: 0, Ain: -1, Aall: -1, nInRead: 0, nAllRead: 0 }),
        { ...good({ scale: 0.15 }), lifted: refusedLift, signals: null },
        good({ scale: 0.2, target: "m2" }, { e: 0.3, rms: 0.95 }, { Q: 0.5 }),
        good({}, {}, { Q: 0.6, Ms: 0.02 }),
        good({ target: "m2" }, { e: 8, rms: 0.45 }, { Q: 0.3, Ms: 0.01 }),
        good({ target: "m2" }, { e: 1, rms: 0.4 }, { Q: 0.7 }),
    ];
    T("the fabricated rows pass the schema", rowsRefusal(fab, true) === null);
    let text = "";
    let err = null;
    let v = [];
    try {
        text = [...readings(fab, false), ...readings(fab, true)].join("\n");
        v = verdicts(fab);
    } catch (e) {
        err = e;
    }
    T(`the analysis runs on empty classes, a refused scale and fits without a value${err ? `: ${err.stack}` : ""}`, err === null && !/NaN|undefined/.test(text));
    const section = text.slice(text.indexOf("== Q:"), text.indexOf("== C:"));
    T("fabricated: Q separates over all scales on (0.3, 0.5]", section.includes("all, 0.1-0.45 (4 scales): pooled (0.3, 0.5]"));
    T("fabricated: the near miss of a separating candidate is 0, with the small fit it keeps counted", /fixed: 0 = 0 \+ 0 at t 0\.5; per scale 0\.1 0\+0, 0\.15 0\+0, 0\.2 0\+0, 0\.45 0\+0/.test(section) && /fixed: 1; e frame px min 1 /.test(section));
    T("fabricated: a right fit at RMS 0.95 leaves no tau on the grid", section.includes("tau with a separating set over all, 0.1-0.45 (4 scales): pooled none") && section.includes("(a) beside the residual at tau 0.95, the largest right RMS: (0.3, 0.5]"));
    T("fabricated: the criterion passes Q and refuses M_s", v.find((x) => x.id === "Q").pass && !v.find((x) => x.id === "M_s").pass);

    // The run's arguments (#294's runArgs, which this tool calls).
    T("run arguments: a counted run refuses --scales", /trial only/.test(runArgs("0.45", false).error ?? ""));
    T("run arguments: a duplicated scale is refused, in a trial too", /twice/.test(runArgs("0.45,0.45", true).error ?? ""));
    T("run arguments: none gives the eleven scales, a trial its own", runArgs(null, false).scales?.join() === SCALES.join() && SCALES.length === 11 && runArgs("0.45", true).scales?.join() === "0.45");
    T("the mirrored grid runs from -3 to -0.05", GAMMA_NEG.length === 60 && GAMMA_NEG[0] === -3 && GAMMA_NEG[59] === -0.05);
    if (fails.length) {
        console.error(`self-test: ${fails.length} failed\n${fails.join("\n")}`);
        process.exit(1);
    }
    console.log("self-test: passed");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    if (process.argv[2] === "--self-test") await selfTest();
    else if (process.argv.includes("--analyse")) analyseMode();
    else await runMode();
}
