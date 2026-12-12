/*
 *  2026-12-11-294-sweep-scales.mjs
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
 * #294: #90's sweep rendered at the clips' apparent scales. **A measurement on synthetic frames; no
 * verdict here.** This file writes the sweep's rows at each scale and prints readings A–E; what they
 * mean is the record's (`2026-12-11-294-m13-sweep-scales.md`).
 *
 *     node --experimental-transform-types docs/benchmarks/2026-12-11-294-sweep-scales.mjs --self-test
 *     node --experimental-transform-types docs/benchmarks/2026-12-11-294-sweep-scales.mjs --out <dir> [--trial] [--scales 0.45]
 *     node docs/benchmarks/2026-12-11-294-sweep-scales.mjs --analyse <dir>
 *
 * **The render model at a scale `s`:** #90's two views (`track_frame_sweep.ts`, `VIEWS`) built with
 * `scale: s` in place of 0.45 and nothing else changed: the frame (270 × 360), `RENDER` (one blur
 * pass, noise σ 2, gain 0.9, bias 10), seeds 1–5, the 137 predictions applied in frame px about the
 * target centre's image (`about`), and both targets: **shipped**, the 48 patches of
 * `examples/targets/pinball.wnft`, and **m2**, M2's 64 patches (`sw.target`). Each step is run with
 * `SHIPPED_OPTIONS` and with `maxFitRms` lifted to `Infinity`, as #290's sweep does.
 *
 * **The classes** (`classOf`), `e` the lifted fit's centre-RMS error against the truth at M2's 64
 * patch centres in frame px (`sw.centreRms`), `s_v` the view's scale: **right** `e < 0.5` frame px;
 * **large** `e / s_v ≥ 5 / 0.45` target px (#290's `GROSS_PX` at the sweep's scale, in target
 * units); **small** every other wrong fit. The sensitivity reading: large is `e ≥ 5` frame px. At
 * 0.45 #92's labels (`grossBy92`) are carried beside them, and decide nothing.
 *
 * **Fatal checks in the run** (nothing is written if one fails):
 * - at 0.45, both views bit-identical to `sw.VIEWS` (Float64Array, element by element);
 * - at 0.45, #92's record at 0.6 (shipped 788 right, 0 wrong; m2 787 right, 24 wrong, 8 gross and
 *   16 other), `shippedSweep()` agreeing, and #290's `sweep.txt` question 2 and 3 lines (59)
 *   regenerated from this run's rows and equal to the committed file, line for line;
 * - at every scale, on both targets, F at 0.6 applied to the lifted step reproduces the step run
 *   with `SHIPPED_OPTIONS` (`equivalenceRefusal`);
 * - the 137 labels against their predictions, as #290's sweep checks them.
 * A run without 0.45 among its scales is refused, so these checks always run.
 *
 * Writes `<out>/sweep-scales.jsonl` (a header, then one row per scale, target and step) and
 * `<out>/sweep-scales-summary.json`. `--analyse` writes `<dir>/readings.txt` (the primary classes)
 * and `<dir>/readings-sensitivity.txt` (large = 5 frame px).
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { predictionLabels, grossBy92, RIGHT_PX, GROSS_PX, RECORD } from "./2026-12-10-290-stage1-sweep.mjs";
import { FORMS, SHIPPED_FORM, TODAY, S_SWEEP, apparentScale, formResult, equivalenceRefusal, keeps, rho } from "./2026-12-10-290-stage1-forms.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPT_REL = "docs/benchmarks/2026-12-11-294-sweep-scales.mjs";
const OUT290 = "docs/benchmarks/2026-12-10-290-stage1-out";
const INPUTS = [
    "packages/nft-tracker/ground-truth/tracking/track_frame_sweep.ts",
    "packages/nft-tracker/src/tracking/track_frame.ts",
    "packages/nft-tracker/ground-truth/fixtures/warped_frames.ts",
    "examples/targets/pinball.wnft",
    "packages/nft-tracker/ground-truth/fixtures/pinball-target-640.pgm",
    "docs/benchmarks/2026-12-10-290-stage1-sweep.mjs",
    "docs/benchmarks/2026-12-10-290-stage1-forms.mjs",
    `${OUT290}/q1-source.txt`,
    `${OUT290}/q1-bench.txt`,
    `${OUT290}/sweep.txt`,
];

/** The registered scales: the clips' range (0.10–0.41), one inside each question-1 width bin, and today's 0.45. */
export const SCALES = [0.1, 0.15, 0.2, 0.235, 0.275, 0.305, 0.33, 0.35, 0.38, 0.41, 0.45];
/** #290's `GROSS_PX` (frame px) at the sweep's scale, in target px: 11.11. */
export const LARGE_TARGET_PX = GROSS_PX / S_SWEEP;
/** The three values #290 named (reading E). */
export const NAMED = ["C1b:m11:lo0:hiinf", "S:0.42:g1.5", "S:0.42:g2"];
/** #290's three S grid points, marked against reading D's region: [τ, γ]. */
export const S_POINTS = [
    [0.42, 1.5],
    [0.42, 2],
    [0.6, 0],
];
/** #290's question-1 width bins (processing px), `s` = width / 512, and the sweep scale(s) each is read at. */
export const BINS = [
    { bin: 0, lo: 0, hi: 110, match: [0.2], wallExtra: [0.1, 0.15] },
    { bin: 1, lo: 110, hi: 130, match: [0.235] },
    { bin: 2, lo: 130, hi: 150, match: [0.275] },
    { bin: 3, lo: 150, hi: 165, match: [0.305] },
    { bin: 4, lo: 165, hi: 175, match: [0.33] },
    { bin: 5, lo: 175, hi: 185, match: [0.35] },
    { bin: 6, lo: 185, hi: Infinity, match: [0.38, 0.41] },
];
export const TARGET_WIDTH = 512;
export const MIN_BIN_FRAMES = 30;
export const SOURCE_CLIPS = ["fast", "distance", "edge", "fast-locked"];
/** D's grid, from integers so that 0.42, 0.6, 1.5 and 2 are grid members exactly. */
export const TAU_GRID = Array.from({ length: 121 }, (_, i) => (300 + 5 * i) / 1000);
export const GAMMA_GRID = Array.from({ length: 61 }, (_, k) => k / 20);

function fail(why) {
    console.error(`294-sweep-scales: ${why}`);
    process.exit(1);
}

// --- the classes ------------------------------------------------------------------------------

/** Whether a wrong fit is large: `e / s_v ≥ 5 / 0.45` target px (primary) or `e ≥ 5` frame px (sensitivity). */
export function isLarge(e, sv, sensitivity) {
    return sensitivity ? e >= GROSS_PX : e / sv >= LARGE_TARGET_PX;
}
/** A lifted fit's class: right, large or small. `e` must be finite. */
export function classOf(e, sv, sensitivity = false) {
    if (!Number.isFinite(e) || !(sv > 0)) throw new RangeError(`classOf: e ${e}, s_v ${sv}`);
    if (e < RIGHT_PX) return "right";
    return isLarge(e, sv, sensitivity) ? "large" : "small";
}
/** #92's labels, carried at 0.45: right, gross or other. */
export const class92 = (e, label) => (e < RIGHT_PX ? "right" : grossBy92(label, e) ? "gross" : "other");

/** The percentile rule: the sorted values' element at `min(n − 1, ⌊p · n⌋)` (#290's `sweep-scale.cjs`). */
export function pct(sorted, p) {
    if (!sorted.length) return NaN;
    return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}
const sortNum = (a) => [...a].sort((x, y) => x - y);

/** The bin a width (processing px) falls in, by #290's edges. */
export const binOfWidth = (w) => BINS.find((b) => w >= b.lo && w < b.hi).bin;
/** The bin a scale falls in, `s` = width / 512. */
export const binOfScale = (s) => binOfWidth(s * TARGET_WIDTH);

/** Reading A's comparison: the clip's median against the right fits' [p10, p90]. */
export function placeMedian(median, p10, p90) {
    if (!Number.isFinite(p10) || !Number.isFinite(p90)) return "no right fits";
    if (median > p90) return "above";
    if (median < p10) return "below";
    return "within";
}

/**
 * Reading D: for one γ, the τ grid values under which S keeps every right fit and no large fit of
 * `fits` (`{ rms, s, cls }`, `s` usable). Returns `{ taus, lo, hi }`, `taus` the feasible grid values.
 */
export function feasibleTaus(fits, gamma, taus = TAU_GRID) {
    const right = fits.filter((f) => f.cls === "right");
    const large = fits.filter((f) => f.cls === "large");
    const ok = taus.filter((tau) => {
        const form = { form: "S", tau, gamma };
        return right.every((f) => keeps(form, { rms: f.rms, inliers: 0, s: f.s })) && !large.some((f) => keeps(form, { rms: f.rms, inliers: 0, s: f.s }));
    });
    return { taus: ok, lo: ok.length ? ok[0] : null, hi: ok.length ? ok[ok.length - 1] : null };
}

// --- the render model -------------------------------------------------------------------------

/** #90's two views at scale `s`, as `track_frame_sweep.ts` builds them at 0.45. */
export function viewsAt(s, wf, sw) {
    return [
        wf.view({ target: sw.image, frame: sw.CAMERA, scale: s }),
        wf.view({ target: sw.image, frame: sw.CAMERA, scale: s, angle: (15 * Math.PI) / 180, perspective: [0.0004, -0.0003] }),
    ];
}
const sameF64 = (a, b) => a.length === b.length && Array.prototype.every.call(a, (x, i) => Object.is(x, b[i]));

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
    };
}

// --- #290's question 2 and 3 lines, regenerated from 0.45's rows under #92's labels -------------

const f = (x, d = 3) => (x === null || x === undefined || Number.isNaN(x) ? "n/a" : Number(x).toFixed(d));
/** #290's `sweep.txt`, question 2 and 3, from rows `{ target, label, shipped, lifted }` at 0.45 (#290's analysis, `sweepMode`). */
export function lines290(rows, at06) {
    const out = [`Question 2: at 0.6, shipped ${JSON.stringify(at06.shipped)}, m2 ${JSON.stringify(at06.m2)}`];
    const c92 = (r) => class92(r.lifted.e, r.label);
    const tallies = {};
    for (const t of ["shipped", "m2"]) {
        const lifted = rows.filter((r) => r.target === t && r.lifted.ok);
        const wrong = lifted.filter((r) => c92(r) !== "right");
        const at = wrong.filter((r) => r.shipped.ok);
        out.push(`${t}: limit lifted ${wrong.length} wrong (${wrong.filter((r) => c92(r) === "gross").length} gross); at 0.6 ${at.length} wrong kept, rms ${f(Math.min(...at.map((r) => r.lifted.rms)))}-${f(Math.max(...at.map((r) => r.lifted.rms)))}, errors ${f(Math.min(...at.map((r) => r.lifted.e)))}-${f(Math.max(...at.map((r) => r.lifted.e)))} px; refused by 0.6: ${wrong.length - at.length}, nearest refused wrong rms ${f(Math.min(...wrong.filter((r) => !r.shipped.ok).map((r) => r.lifted.rms)))}`);
        const right = lifted.filter((r) => c92(r) === "right");
        const gross = lifted.filter((r) => c92(r) === "gross");
        for (const [name, val] of [
            ["F (rms)", (r) => r.lifted.rms],
            ["C1a (rho)", (r) => rho(r.lifted.rms, r.lifted.inliers)],
        ]) {
            const lo = Math.max(...right.map(val));
            const hi = gross.length ? Math.min(...gross.map(val)) : Infinity;
            out.push(`  ${name}: largest right ${f(lo, 4)}, smallest gross ${f(hi, 4)}: ${lo < hi ? `separates on [${f(lo, 4)}, ${f(hi, 4)})` : "no separating value"}`);
        }
        tallies[t] = {};
        for (const fm of FORMS) {
            const k = { rightRefused: 0, grossKept: 0, otherKept: 0 };
            for (const r of lifted) {
                const kept = keeps(fm, { rms: r.lifted.rms, inliers: r.lifted.inliers, s: r.lifted.s });
                const c = c92(r);
                if (c === "right" && !kept) k.rightRefused++;
                if (c === "gross" && kept) k.grossKept++;
                if (c === "other" && kept) k.otherKept++;
            }
            tallies[t][fm.id] = k;
        }
    }
    out.push("Question 3 (sweep): form | shipped rightRefused grossKept otherKept | m2 rightRefused grossKept otherKept | separates on m2");
    for (const fm of FORMS) {
        const a = tallies.shipped[fm.id];
        const b = tallies.m2[fm.id];
        out.push(`${fm.id} | ${a.rightRefused} ${a.grossKept} ${a.otherKept} | ${b.rightRefused} ${b.grossKept} ${b.otherKept} | ${b.grossKept === 0 && b.rightRefused === 0 ? "yes" : "no"}`);
    }
    return out;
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
const sha = (abs) => createHash("sha256").update(readFileSync(abs)).digest("hex");

/**
 * The run's scales from `--scales` (null when absent), or the refusal (added after the results, Qodo
 * on #295): `--scales` only with `--trial`, so a counted run has the full registered set; every
 * scale registered; none given twice; 0.45 included, where the fatal checks run.
 */
export function runArgs(scalesArg, trial) {
    if (scalesArg !== null && !trial) return { error: "--scales is for a trial only: a counted run has every registered scale" };
    const scales = scalesArg !== null ? scalesArg.split(",").map(Number) : [...SCALES];
    for (const s of scales) if (!SCALES.includes(s)) return { error: `--scales: ${s} is not a registered scale (${SCALES.join(", ")})` };
    if (new Set(scales).size !== scales.length) return { error: `--scales: a scale is given twice (${scales.join(", ")})` };
    if (!scales.includes(S_SWEEP)) return { error: `--scales must include ${S_SWEEP}: the fatal checks run there` };
    return { scales };
}

const TARGETS = ["shipped", "m2"];
const N_PREDICTIONS = 137;
const rowKey = (scale, target, seed, view, prediction) => `scale ${scale} ${target} seed ${seed} view ${view} prediction ${prediction}`;
/**
 * Whether a run's rows are complete for its header (added after the results, Qodo on #295), or the
 * refusal: a counted header's `scales` exactly `SCALES`, in order; no scale declared twice; exactly
 * one row per declared scale, target, seed 1–5, view 0–1 and prediction 0–136, and no other row.
 */
export function completenessRefusal(head, rows) {
    const scales = head.scales;
    if (!Array.isArray(scales) || !scales.length) return "the header declares no scales";
    if (new Set(scales).size !== scales.length) return `the header declares a scale twice (${scales.join(", ")})`;
    if (!head.trial && (scales.length !== SCALES.length || scales.some((s, i) => s !== SCALES[i]))) return `a counted run must declare every registered scale in order (${SCALES.join(", ")}), not ${scales.join(", ")}`;
    const expected = new Set();
    for (const s of scales) for (const t of TARGETS) for (let seed = 1; seed <= 5; seed++) for (let v = 0; v <= 1; v++) for (let k = 0; k < N_PREDICTIONS; k++) expected.add(rowKey(s, t, seed, v, k));
    const seen = new Set();
    for (const r of rows) {
        const key = rowKey(r.scale, r.target, r.seed, r.view, r.prediction);
        if (!expected.has(key)) return `an extra row: ${key}`;
        if (seen.has(key)) return `a duplicated row: ${key}`;
        seen.add(key);
    }
    for (const key of expected) if (!seen.has(key)) return `a missing row: ${key}`;
    return null;
}

async function runMode() {
    const t0 = Date.now();
    const out = arg("--out") ?? fail("--out <dir> is required");
    const trial = process.argv.includes("--trial");
    const checked = runArgs(arg("--scales"), trial);
    if (checked.error) fail(checked.error);
    const scales = checked.scales;
    const clean = git("status", "--porcelain") === "";
    if (!trial && !clean) fail("the tree is not clean: commit first, or label the run --trial");
    const { sw, tf, idx, wf } = await loadModules();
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
    // The labels against the errors, as #290's sweep checks them.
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
    const rows = [];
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
                        const L = tf.trackFrame(frames[v], target, null, start, lifted, null);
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
                        scaleRows.push(row);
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
            const theirs = readFileSync(join(ROOT, OUT290, "sweep.txt"), "utf8").replace(/\r/g, "").split("\n").filter((l) => l.length);
            if (mine.length !== theirs.length) fail(`#290's sweep.txt has ${theirs.length} lines, this run regenerates ${mine.length}`);
            mine.forEach((l, i) => l === theirs[i] || fail(`#290's sweep.txt line ${i + 1} differs:\n  committed: ${theirs[i]}\n  this run:  ${l}`));
        }
        rows.push(...scaleRows);
        perScale[scale] = { steps: scaleRows.length, at06, seconds: (Date.now() - ts) / 1000 };
        console.error(`scale ${scale}: ${scaleRows.length} steps, ${perScale[scale].seconds} s`);
    }
    const head = {
        kind: "294-sweep-scales",
        trial,
        label: trial ? "TRIAL, not for the record" : null,
        script: { path: SCRIPT_REL, commit: git("log", "-1", "--format=%H", "--", SCRIPT_REL) || null },
        head: git("rev-parse", "HEAD"),
        clean,
        scales,
        inputs: Object.fromEntries(INPUTS.map((r) => [r, sha(join(ROOT, r))])),
        parameters: { RIGHT_PX, GROSS_PX, S_SWEEP, LARGE_TARGET_PX, TODAY, RECORD, forms: FORMS.map((fm) => fm.id), targetCentre: centre, frame: sw.CAMERA, render: { ...sw.RENDER, seed: "1-5" } },
        node: process.version,
        startedAt: new Date(t0).toISOString(),
    };
    const summary = { perScale, steps: rows.length, seconds: (Date.now() - t0) / 1000, fatalChecks: "passed" };
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "sweep-scales.jsonl"), [head, ...rows].map((r) => JSON.stringify(r)).join("\n") + "\n");
    writeFileSync(join(out, "sweep-scales-summary.json"), JSON.stringify({ header: head, summary }, null, 2) + "\n");
    console.log(JSON.stringify({ label: head.label, scales, steps: rows.length, seconds: summary.seconds, fatalChecks: "passed" }));
}

// --- the readings -----------------------------------------------------------------------------

const GROUPS = ["shipped", "m2", "pooled"];
const inGroup = (r, g) => g === "pooled" || r.target === g;
const scaleKey = (s) => s.toFixed(3);

/** Parses a `q1-*.txt`: per clip, per bin, rows, distinct frames and the median RMS (null when "n/a"). */
export function parseQ1(text) {
    const out = {};
    for (const line of text.replace(/\r/g, "").split("\n")) {
        const m = /^([a-z-]+): rows \d+, frames \d+, .*size bins (.*); position/.exec(line);
        if (!m) continue;
        out[m[1]] = {};
        for (const b of m[2].matchAll(/(\d):(\d+)\/(\d+)fr med (n\/a|[\d.]+)/g)) out[m[1]][+b[1]] = { rows: +b[2], frames: +b[3], median: b[4] === "n/a" ? null : +b[4] };
    }
    return out;
}

const five = (v, d = 3) => {
    const s = sortNum(v);
    return s.length ? `min ${f(s[0], d)} p10 ${f(pct(s, 0.1), d)} p50 ${f(pct(s, 0.5), d)} p90 ${f(pct(s, 0.9), d)} max ${f(s[s.length - 1], d)}` : "none";
};
const fitDesc = (r) => `${r.target} seed ${r.seed} view ${r.view} ${r.label}: e ${f(r.lifted.e)} frame px / ${f(r.lifted.eTarget, 2)} target px, rms ${f(r.lifted.rms, 4)}, inliers ${r.lifted.inliers}, s_fit ${f(r.lifted.s, 4)}`;
const errSpread = (fits) => {
    if (!fits.length) return "none";
    const e = sortNum(fits.map((r) => r.lifted.e));
    const t = sortNum(fits.map((r) => r.lifted.eTarget));
    return `${fits.length}; e frame px min ${f(e[0])} p50 ${f(pct(e, 0.5))} max ${f(e[e.length - 1])}; target px min ${f(t[0], 2)} p50 ${f(pct(t, 0.5), 2)} max ${f(t[t.length - 1], 2)}`;
};
function interval(rightVals, largeVals, d = 4) {
    if (!rightVals.length) return `no right fits${largeVals.length ? `; smallest large ${f(Math.min(...largeVals), d)}` : "; no large fits"}`;
    const lo = Math.max(...rightVals);
    if (!largeVals.length) return `no large fits; largest right ${f(lo, d)}`;
    const hi = Math.min(...largeVals);
    return lo < hi ? `[${f(lo, d)}, ${f(hi, d)})` : `none (largest right ${f(lo, d)}, smallest large ${f(hi, d)})`;
}
function c1bRange(rightN, largeN) {
    if (!rightN.length) return `no right fits${largeN.length ? `; largest large count ${Math.max(...largeN)}` : "; no large fits"}`;
    const top = Math.min(...rightN);
    if (!largeN.length) return `no large fits; any m <= ${top} (smallest right count ${top})`;
    const bottom = Math.max(...largeN) + 1;
    return bottom <= top ? `m in [${bottom}, ${top}] (largest large count ${bottom - 1}, smallest right count ${top})` : `none (largest large count ${bottom - 1}, smallest right count ${top})`;
}

/** Readings A–E as lines. `sens` selects the sensitivity classes. `q1` is `{ source, bench }` from `parseQ1`. */
export function readings(rows, q1, sens) {
    const L = [];
    const cls = (r) => (sens ? r.lifted.clsSens : r.lifted.cls);
    const scales = [...new Set(rows.map((r) => r.scale))].sort((a, b) => a - b);
    const fitsAt = (s, g) => rows.filter((r) => r.scale === s && inGroup(r, g) && r.lifted.ok);
    L.push(`Classes: ${sens ? "SENSITIVITY: large = e >= 5 frame px at every scale" : `PRIMARY: large = e / s_v >= ${GROSS_PX} / ${S_SWEEP} = ${f(LARGE_TARGET_PX, 4)} target px`}; right = e < ${RIGHT_PX} frame px; small = every other wrong fit. Percentiles: sorted[min(n-1, floor(p n))].`);
    L.push("");
    L.push("== Class counts per scale (lifted fits; steps refused with the limit lifted have no fit and no class) ==");
    for (const s of scales) for (const g of GROUPS) {
        const R = rows.filter((r) => r.scale === s && inGroup(r, g));
        const fits = R.filter((r) => r.lifted.ok);
        L.push(`${scaleKey(s)} ${g}: steps ${R.length}, lifted fits ${fits.length}, right ${fits.filter((r) => cls(r) === "right").length}, large ${fits.filter((r) => cls(r) === "large").length}, small ${fits.filter((r) => cls(r) === "small").length}, s_fit unusable ${fits.filter((r) => !r.lifted.sUsable).length}`);
    }
    // A.
    L.push("");
    L.push("== A. Expressibility: the right fits' RMS and inliers at each scale ==");
    for (const s of scales) for (const g of GROUPS) {
        const right = fitsAt(s, g).filter((r) => cls(r) === "right");
        const n = sortNum(right.map((r) => r.lifted.inliers));
        L.push(`${scaleKey(s)} ${g}: right ${right.length}; RMS ${five(right.map((r) => r.lifted.rms))}; inliers ${n.length ? `min ${n[0]} p50 ${pct(n, 0.5)}` : "none"}`);
    }
    const rightStats = (s) => {
        const v = sortNum(fitsAt(s, "pooled").filter((r) => cls(r) === "right").map((r) => r.lifted.rms));
        return { n: v.length, p10: pct(v, 0.1), p90: pct(v, 0.9) };
    };
    for (const [reading, clips] of [
        ["source", SOURCE_CLIPS],
        ["bench", SOURCE_CLIPS],
        ["bench, wall (no source)", ["wall"]],
    ]) {
        const q = reading === "source" ? q1.source : q1.bench;
        const count = { within: 0, above: 0, below: 0, "no right fits": 0 };
        L.push("");
        L.push(`-- A, the clips' per-bin median shipped RMS (#290's q1-${reading === "source" ? "source" : "bench"}.txt, schedule every) against the pooled right fits' [p10, p90] at the matching scale; bins with >= ${MIN_BIN_FRAMES} frames --`);
        for (const clip of clips) {
            const bins = q[clip];
            if (!bins) {
                L.push(`${clip}: not in the file`);
                continue;
            }
            for (const b of BINS) {
                const c = bins[b.bin];
                if (!c || c.frames < MIN_BIN_FRAMES || c.median === null) {
                    L.push(`${clip} bin ${b.bin} (${b.lo}-${b.hi === Infinity ? "" : b.hi} px): ${c ? `${c.frames} frames` : "absent"}, not read`);
                    continue;
                }
                for (const ms of b.match) {
                    if (!scales.includes(ms)) continue;
                    const st = rightStats(ms);
                    const p = placeMedian(c.median, st.p10, st.p90);
                    count[p]++;
                    L.push(`${clip} bin ${b.bin} (${b.lo}-${b.hi === Infinity ? "" : b.hi} px), ${c.frames} frames, median ${f(c.median)}; scale ${ms}: right ${st.n}, p10 ${f(st.p10)} p90 ${f(st.p90)}: ${p}`);
                }
                if (clip === "wall" && b.wallExtra)
                    for (const ms of b.wallExtra) {
                        if (!scales.includes(ms)) continue;
                        const st = rightStats(ms);
                        L.push(`${clip} bin ${b.bin}, printed only (not counted): scale ${ms}: right ${st.n}, p10 ${f(st.p10)} p90 ${f(st.p90)}: ${placeMedian(c.median, st.p10, st.p90)}`);
                    }
            }
        }
        L.push(`A summary (${reading}): within ${count.within}, above ${count.above}, below ${count.below}, no right fits ${count["no right fits"]}`);
    }
    // B.
    L.push("");
    L.push("== B. Today's step (0.6) at each scale ==");
    for (const s of scales) for (const g of GROUPS) {
        const R = rows.filter((r) => r.scale === s && inGroup(r, g));
        const fits = R.filter((r) => r.lifted.ok);
        const right = fits.filter((r) => cls(r) === "right");
        const poor = right.filter((r) => !r.shipped.ok && r.shipped.loss === "poor-fit").length;
        const other = {};
        for (const r of right) if (!r.shipped.ok && r.shipped.loss !== "poor-fit") other[r.shipped.loss] = (other[r.shipped.loss] ?? 0) + 1;
        const liftedLoss = {};
        for (const r of R) if (!r.lifted.ok) liftedLoss[r.lifted.loss] = (liftedLoss[r.lifted.loss] ?? 0) + 1;
        const largeKept = fits.filter((r) => cls(r) === "large" && r.shipped.ok);
        const smallKept = fits.filter((r) => cls(r) === "small" && r.shipped.ok);
        L.push(`${scaleKey(s)} ${g}: right refused by poor-fit ${poor} of ${right.length} (${right.length ? f((100 * poor) / right.length, 1) : "n/a"} %); right refused by another loss ${JSON.stringify(other)}; lifted refusals by loss ${JSON.stringify(liftedLoss)} of ${R.length} steps; large kept ${largeKept.length}; small kept ${errSpread(smallKept)}`);
        if (g !== "pooled") for (const r of largeKept) L.push(`    large kept: ${fitDesc(r)}`);
    }
    // C.
    L.push("");
    L.push("== C. Separating intervals at each scale (F on RMS and C1a on rho: [largest right, smallest large); C1b: the bare minimum m with largest large count < m <= smallest right count) ==");
    for (const s of scales) for (const g of GROUPS) {
        const fits = fitsAt(s, g);
        const right = fits.filter((r) => cls(r) === "right");
        const large = fits.filter((r) => cls(r) === "large");
        L.push(`${scaleKey(s)} ${g}: F ${interval(right.map((r) => r.lifted.rms), large.map((r) => r.lifted.rms))}; C1a ${interval(right.map((r) => rho(r.lifted.rms, r.lifted.inliers)), large.map((r) => rho(r.lifted.rms, r.lifted.inliers)))}; C1b ${c1bRange(right.map((r) => r.lifted.inliers), large.map((r) => r.lifted.inliers))}`);
    }
    L.push("");
    L.push("-- C, #290's FORMS grid: right refused, large kept, small kept (S skips a fit whose s_fit is unusable, counted as 'S-skipped') --");
    L.push("scale form | shipped rr lk sk | m2 rr lk sk | pooled rr lk sk");
    const tallyForm = (fm, fits) => {
        const t = { rr: 0, lk: 0, sk: 0, skipped: 0 };
        for (const r of fits) {
            if (fm.form === "S" && !r.lifted.sUsable) {
                t.skipped++;
                continue;
            }
            const kept = keeps(fm, { rms: r.lifted.rms, inliers: r.lifted.inliers, s: r.lifted.s });
            const c = cls(r);
            if (c === "right" && !kept) t.rr++;
            if (c === "large" && kept) t.lk++;
            if (c === "small" && kept) t.sk++;
        }
        return t;
    };
    for (const s of scales) for (const fm of FORMS) {
        const parts = GROUPS.map((g) => {
            const t = tallyForm(fm, fitsAt(s, g));
            return `${t.rr} ${t.lk} ${t.sk}${t.skipped ? ` (S-skipped ${t.skipped})` : ""}`;
        });
        L.push(`${scaleKey(s)} ${fm.id} | ${parts.join(" | ")}`);
    }
    // D.
    L.push("");
    L.push(`== D. S across scales: rms <= tau (${S_SWEEP} / s_fit)^gamma; tau ${TAU_GRID[0]}..${TAU_GRID[TAU_GRID.length - 1]} step 0.005, gamma 0..3 step 0.05; feasible = pooled, no right fit refused and no large fit kept at every scale of the scope ==`);
    for (const [name, lo] of [
        ["0.10-0.45", 0.1],
        ["0.20-0.45", 0.2],
    ]) {
        const inScope = scales.filter((s) => s >= lo - 1e-12 && s <= S_SWEEP + 1e-12);
        const fits = rows.filter((r) => inScope.includes(r.scale) && r.lifted.ok && r.lifted.sUsable).map((r) => ({ rms: r.lifted.rms, s: r.lifted.s, cls: cls(r), row: r }));
        const skipped = rows.filter((r) => inScope.includes(r.scale) && r.lifted.ok && !r.lifted.sUsable).length;
        const noRight = inScope.filter((s) => !fits.some((x) => x.row.scale === s && x.cls === "right"));
        const noLarge = inScope.filter((s) => !fits.some((x) => x.row.scale === s && x.cls === "large"));
        L.push(`-- scope ${name}: scales ${inScope.join(", ")}; fits ${fits.length} (right ${fits.filter((x) => x.cls === "right").length}, large ${fits.filter((x) => x.cls === "large").length}); s_fit unusable, skipped ${skipped}; scales with no right fit: ${noRight.join(", ") || "none"}; with no large fit: ${noLarge.join(", ") || "none"} --`);
        const feasibleGammas = [];
        for (const gamma of GAMMA_GRID) {
            const fz = feasibleTaus(fits, gamma);
            const need = (x) => x.rms / Math.pow(S_SWEEP / x.s, gamma);
            const r = fits.filter((x) => x.cls === "right");
            const lg = fits.filter((x) => x.cls === "large");
            const rMax = r.length ? r.reduce((a, b) => (need(b) > need(a) ? b : a)) : null;
            const lMin = lg.length ? lg.reduce((a, b) => (need(b) < need(a) ? b : a)) : null;
            if (fz.taus.length) feasibleGammas.push(gamma);
            L.push(`gamma ${gamma.toFixed(2)}: ${fz.taus.length ? `tau [${fz.lo.toFixed(3)}, ${fz.hi.toFixed(3)}] (${fz.taus.length} grid values)` : "none"}; binding right ${rMax ? `${f(need(rMax), 4)} at ${rMax.row.scale} ${rMax.row.target} ${rMax.row.label}` : "n/a"}; binding large ${lMin ? `${f(need(lMin), 4)} at ${lMin.row.scale} ${lMin.row.target} ${lMin.row.label}` : "n/a"}`);
        }
        L.push(`scope ${name}: gammas with a feasible tau: ${feasibleGammas.length ? feasibleGammas.map((g) => g.toFixed(2)).join(", ") : "none"}`);
        for (const [tau, gamma] of S_POINTS) {
            const fz = feasibleTaus(fits, gamma, [tau]);
            L.push(`scope ${name}: #290's point tau ${tau} gamma ${gamma}: ${fz.taus.length ? "inside" : "outside"}`);
        }
    }
    // E.
    L.push("");
    L.push(`== E. The three values #290 named (${NAMED.join(", ")}) at each scale ==`);
    for (const id of NAMED) {
        const fm = FORMS.find((x) => x.id === id);
        L.push(`-- ${id} --`);
        for (const s of scales) for (const g of GROUPS) {
            const fits = fitsAt(s, g).filter((r) => !(fm.form === "S" && !r.lifted.sUsable));
            const kept = (r) => keeps(fm, { rms: r.lifted.rms, inliers: r.lifted.inliers, s: r.lifted.s });
            const rr = fits.filter((r) => cls(r) === "right" && !kept(r)).length;
            const lk = fits.filter((r) => cls(r) === "large" && kept(r));
            const sk = fits.filter((r) => cls(r) === "small" && kept(r));
            L.push(`${scaleKey(s)} ${g}: right refused ${rr}; large kept ${lk.length}; small kept ${errSpread(sk)}`);
            if (g !== "pooled") for (const r of lk) L.push(`    large kept: ${fitDesc(r)}`);
        }
    }
    // At 0.45, #92's labels beside the classes.
    if (scales.includes(S_SWEEP)) {
        L.push("");
        L.push(`== At ${S_SWEEP}: #92's labels beside the classes (decides nothing) ==`);
        for (const g of ["shipped", "m2"]) {
            const fits = fitsAt(S_SWEEP, g);
            const x = {};
            for (const r of fits) {
                const k = `${r.lifted.cls92}/${cls(r)}`;
                x[k] = (x[k] ?? 0) + 1;
            }
            L.push(`${g}: ${Object.entries(x).sort().map(([k, v]) => `${k} ${v}`).join(", ")}`);
            const notGross = fits.filter((r) => r.lifted.cls92 === "other").sort((a, b) => b.lifted.e - a.lifted.e).slice(0, 3);
            for (const r of notGross) L.push(`    largest "other": ${fitDesc(r)}`);
        }
    }
    return L;
}

function analyseMode() {
    const dir = arg("--analyse") ?? fail("--analyse <dir>");
    const p = join(dir, "sweep-scales.jsonl");
    if (!existsSync(p)) fail(`${p} missing`);
    const lines = readFileSync(p, "utf8").split("\n").filter(Boolean);
    const head = JSON.parse(lines[0]);
    if (head.kind !== "294-sweep-scales") fail("not a 294-sweep-scales output");
    const rows = lines.slice(1).map((l) => JSON.parse(l));
    const incomplete = completenessRefusal(head, rows);
    if (incomplete) fail(`the run is not complete: ${incomplete}`);
    for (const rel of [`${OUT290}/q1-source.txt`, `${OUT290}/q1-bench.txt`]) if (sha(join(ROOT, rel)) !== head.inputs[rel]) fail(`${rel} differs from the run's input`);
    const q1 = { source: parseQ1(readFileSync(join(ROOT, OUT290, "q1-source.txt"), "utf8")), bench: parseQ1(readFileSync(join(ROOT, OUT290, "q1-bench.txt"), "utf8")) };
    const banner = [
        `#294, #90's sweep at the clips' scales. Run: head ${head.head}, clean ${head.clean}, ${head.label ?? "counted"}, script ${head.script.commit}, scales ${head.scales.join(", ")}, node ${head.node}, started ${head.startedAt}.`,
        `Run file: ${p}, ${lines.length} lines, SHA-256 ${sha(p)}.`,
        "",
    ];
    for (const [file, sens] of [
        ["readings.txt", false],
        ["readings-sensitivity.txt", true],
    ])
        writeFileSync(join(dir, file), [...banner, ...readings(rows, q1, sens)].join("\n") + "\n");
    console.log(`wrote ${join(dir, "readings.txt")} and ${join(dir, "readings-sensitivity.txt")}`);
}

// --- the self-test ----------------------------------------------------------------------------

async function selfTest() {
    const fails = [];
    const T = (n, ok) => {
        console.log(`${ok ? "ok  " : "FAIL"} ${n}`);
        if (!ok) fails.push(n);
    };
    const { sw, wf } = await loadModules();
    const v45 = viewsAt(S_SWEEP, wf, sw);
    T("views at 0.45 are sw.VIEWS bit for bit (Float64Array)", v45.every((H, i) => H instanceof Float64Array && sameF64(H, sw.VIEWS[i])));
    T("views at 0.2 differ from sw.VIEWS", !viewsAt(0.2, wf, sw).some((H, i) => sameF64(H, sw.VIEWS[i])));
    T("the registered scales", SCALES.length === 11 && SCALES.includes(0.45) && SCALES[0] === 0.1 && SCALES[9] === 0.41);
    // Classes.
    T("right below 0.5 frame px", classOf(0.4999, 0.45) === "right" && classOf(0.5, 0.45) === "small" && classOf(0.4999, 0.1) === "right");
    T("large in target px: 5 / 0.45", Math.abs(LARGE_TARGET_PX - 11.111111) < 1e-6);
    T("large at 0.45: 5 frame px", classOf(5.001, 0.45) === "large" && classOf(4.999, 0.45) === "small");
    T("large at 0.2: 2.222 frame px", classOf(2.23, 0.2) === "large" && classOf(2.21, 0.2) === "small");
    T("large at 0.41: 4.556 frame px", classOf(4.56, 0.41) === "large" && classOf(4.55, 0.41) === "small");
    T("sensitivity: 5 frame px at every scale", classOf(4.999, 0.1, true) === "small" && classOf(5, 0.1, true) === "large" && classOf(2.23, 0.2, true) === "small");
    T("target px: e / s_v", Math.abs(2.23 / 0.2 - 11.15) < 1e-12);
    let threw = false;
    try {
        classOf(NaN, 0.45);
    } catch {
        threw = true;
    }
    T("a non-finite error is refused", threw);
    T("#92's labels", class92(8, "scale x1.1") === "gross" && class92(8, "roll +6°") === "other" && class92(0.3, "scale x1.1") === "right");
    // Percentiles.
    T("percentile rule", pct([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.1) === 2 && pct([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9) === 10 && pct([1, 2, 3], 0.5) === 2 && Number.isNaN(pct([], 0.5)));
    // Bins.
    T("each matching scale lies in its bin's range", BINS.every((b) => b.match.every((s) => s * TARGET_WIDTH >= b.lo && s * TARGET_WIDTH < b.hi && binOfScale(s) === b.bin)));
    T("bin edges", binOfWidth(109.999) === 0 && binOfWidth(110) === 1 && binOfWidth(184.999) === 5 && binOfWidth(185) === 6 && Math.abs(110 / 512 - 0.21484375) < 1e-15);
    T("wall's extra scales lie in bin 0", BINS[0].wallExtra.every((s) => binOfScale(s) === 0));
    T("every registered scale below 0.45 is a matching scale or wall's extra", SCALES.filter((s) => s < 0.45).every((s) => BINS.some((b) => b.match.includes(s) || (b.wallExtra ?? []).includes(s))));
    // Within / above / below.
    T("median at p10 or p90 is within", placeMedian(0.2, 0.2, 0.3) === "within" && placeMedian(0.3, 0.2, 0.3) === "within");
    T("median above p90 / below p10", placeMedian(0.3001, 0.2, 0.3) === "above" && placeMedian(0.1999, 0.2, 0.3) === "below");
    T("no right fits", placeMedian(0.3, NaN, NaN) === "no right fits");
    // D's grid.
    T("D's grid holds #290's points exactly", TAU_GRID.includes(0.42) && TAU_GRID.includes(0.6) && GAMMA_GRID.includes(1.5) && GAMMA_GRID.includes(2) && GAMMA_GRID.includes(0) && TAU_GRID.length === 121 && GAMMA_GRID.length === 61 && TAU_GRID[120] === 0.9 && GAMMA_GRID[60] === 3);
    // D on a toy set: at s = 0.45 the factor is 1, so gamma 0 needs tau in [0.40, 0.50); at s = 0.225 the factor is 2^gamma.
    const toy = [
        { rms: 0.4, s: 0.45, cls: "right" },
        { rms: 0.5, s: 0.45, cls: "large" },
        { rms: 0.9, s: 0.225, cls: "right" },
        { rms: 0.3, s: 0.225, cls: "small" },
    ];
    const g0 = feasibleTaus(toy, 0);
    T("D toy, gamma 0: the right fit at 0.9 needs tau 0.9, the large fit refuses above 0.495: none", g0.taus.length === 0);
    const g1 = feasibleTaus(toy, 1);
    T("D toy, gamma 1: tau in [0.450, 0.495]", g1.lo === 0.45 && g1.hi === 0.495 && g1.taus.length === 10);
    const g2 = feasibleTaus(toy, 2);
    T("D toy, gamma 2: tau in [0.400, 0.495] (0.9 / 4 = 0.225 < 0.4)", g2.lo === 0.4 && g2.hi === 0.495);
    T("D toy: a small fit constrains nothing", feasibleTaus(toy.filter((x) => x.cls !== "small"), 1).taus.length === g1.taus.length);
    T("D toy: no large fit leaves the top open", feasibleTaus([{ rms: 0.4, s: 0.45, cls: "right" }], 0).hi === 0.9);
    // Intervals.
    T("F interval", interval([0.3, 0.39], [0.42, 0.5]) === "[0.3900, 0.4200)" && interval([0.5], [0.4]).startsWith("none") && interval([], [0.4]).startsWith("no right fits") && interval([0.3], []).startsWith("no large fits"));
    T("C1b range", c1bRange([11, 12], [8, 10]) === "m in [11, 11] (largest large count 10, smallest right count 11)" && c1bRange([11], [11]).startsWith("none") && c1bRange([], [9]).startsWith("no right fits"));
    // The whole analysis on fabricated rows: a normal scale, an empty scale (no right fits) and an all-refused scale.
    const fab = [];
    const mk = (scale, target, ok, e, rms, inliers, s, label = "identity", loss = "too-few-patches") =>
        fab.push({
            scale,
            target,
            seed: 1,
            view: 0,
            prediction: 0,
            label,
            shipped: { ok: ok && rms <= 0.6, loss: ok ? (rms <= 0.6 ? null : "poor-fit") : loss },
            lifted: ok ? { ok: true, loss: null, inliers, rms, s, sUsable: true, e, eTarget: e / scale, cls: classOf(e, scale), clsSens: classOf(e, scale, true), cls92: scale === 0.45 ? class92(e, label) : null } : { ok: false, loss, inliers: null, rms: null, s: null, sUsable: false, e: null, eTarget: null, cls: null, clsSens: null, cls92: null },
        });
    mk(0.45, "shipped", true, 0.2, 0.3, 30, 0.45);
    mk(0.45, "m2", true, 8, 0.45, 9, 0.46, "scale x1.1");
    mk(0.45, "m2", true, 1, 0.7, 12, 0.45);
    mk(0.2, "shipped", true, 3, 0.5, 9, 0.2);
    mk(0.2, "m2", true, 0.3, 0.3, 12, 0.2);
    mk(0.1, "shipped", false);
    mk(0.1, "m2", false, null, null, null, null, "identity", "fit-failed");
    const q1 = { source: parseQ1("fast: rows 10, frames 5, poor-fit 0; rho 0 [0, 0]; size bins 0:40/35fr med 0.300; 1:0/0fr med n/a; position edge 0"), bench: parseQ1("wall: rows 10, frames 5, poor-fit 0; rho 0 [0, 0]; size bins 0:40/35fr med 0.300; position edge 0") };
    T("parseQ1", q1.source.fast[0].frames === 35 && q1.source.fast[0].median === 0.3 && q1.source.fast[1].median === null);
    const parsedReal = parseQ1(readFileSync(join(ROOT, OUT290, "q1-source.txt"), "utf8"));
    T("parseQ1 on #290's q1-source.txt: four clips, fast bin 3 224 frames median 0.538", Object.keys(parsedReal).join() === "fast,distance,edge,fast-locked" && parsedReal.fast[3].frames === 224 && parsedReal.fast[3].median === 0.538);
    let text = "";
    let err = null;
    try {
        text = readings(fab, q1, false).join("\n") + readings(fab, q1, true).join("\n");
    } catch (e) {
        err = e;
    }
    T(`the analysis runs on an empty and an all-refused scale${err ? `: ${err.message}` : ""}`, err === null && text.includes("0.100 pooled: right 0; RMS none") && text.includes('"fit-failed":1'));
    T("the fabricated scale 0.2 has no large fit on m2 and one on shipped (3 px >= 2.22)", text.includes("0.200 shipped: steps 1, lifted fits 1, right 0, large 1, small 0"));
    T("A reads 'below' or 'within' or 'above', never an unread bin silently", /fast bin 0 .*: (within|above|below)/.test(text) && text.includes("fast bin 1 (110-130 px): 0 frames, not read"));
    T("A prints wall's extra scales apart", text.includes("printed only (not counted): scale 0.1"));
    // Completeness and the run's arguments (added after the results, Qodo on #295).
    const keysFor = (scales) => {
        const out = [];
        for (const scale of scales) for (const target of TARGETS) for (let seed = 1; seed <= 5; seed++) for (let view = 0; view <= 1; view++) for (let prediction = 0; prediction < N_PREDICTIONS; prediction++) out.push({ scale, target, seed, view, prediction });
        return out;
    };
    const one = keysFor([0.45]);
    const two = keysFor([0.2, 0.45]);
    const trialHead = (scales) => ({ trial: true, scales });
    T("completeness: a trial at {0.45} passes", one.length === 2740 && completenessRefusal(trialHead([0.45]), one) === null);
    T("completeness: a trial at {0.2, 0.45} passes", completenessRefusal(trialHead([0.2, 0.45]), two) === null);
    T("completeness: a counted run at every scale passes", completenessRefusal({ trial: false, scales: [...SCALES] }, keysFor(SCALES)) === null);
    T("completeness: a missing row is refused", /^a missing row: scale 0.45 m2 seed 5 view 1 prediction 136$/.test(completenessRefusal(trialHead([0.45]), one.slice(0, -1)) ?? ""));
    T("completeness: a duplicated row is refused", /^a duplicated row: /.test(completenessRefusal(trialHead([0.45]), [...one, one[17]]) ?? ""));
    T("completeness: a row at an undeclared scale is refused", /^an extra row: scale 0.2 /.test(completenessRefusal(trialHead([0.45]), [...one, two[0]]) ?? ""));
    T("completeness: a scale declared twice is refused", /twice/.test(completenessRefusal(trialHead([0.45, 0.45]), one) ?? ""));
    T("completeness: a counted header with a subset is refused", /every registered scale/.test(completenessRefusal({ trial: false, scales: [0.2, 0.45] }, two) ?? ""));
    T("completeness: a counted header out of order is refused", /every registered scale/.test(completenessRefusal({ trial: false, scales: [...SCALES].reverse() }, keysFor(SCALES)) ?? ""));
    T("run arguments: none gives every scale", runArgs(null, false).scales?.join() === SCALES.join() && runArgs(null, true).scales?.length === 11);
    T("run arguments: --scales without --trial is refused", /trial only/.test(runArgs("0.45", false).error ?? ""));
    T("run arguments: a trial subset passes", runArgs("0.2,0.45", true).scales?.join() === "0.2,0.45");
    T("run arguments: a duplicated scale is refused", /twice/.test(runArgs("0.45,0.45", true).error ?? ""));
    T("run arguments: an unregistered scale is refused", /not a registered scale/.test(runArgs("0.3,0.45", true).error ?? ""));
    T("run arguments: a list without 0.45 is refused", /must include 0.45/.test(runArgs("0.2", true).error ?? ""));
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
