/*
 *  2026-12-18-303-stage1b-aall.mjs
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
 * #303, M14's second Stage 1: A_all with a threshold that falls with the fit's scale, one point
 * fixed beforehand, on frames it was not read on. **A measurement on synthetic frames; it adopts
 * nothing.** The registration and the results are the record's (`2026-12-18-303-m14-stage1b-aall.md`).
 *
 *     T=docs/benchmarks/2026-12-18-303-stage1b-aall.mjs
 *     node --experimental-transform-types $T --self-test
 *     node --experimental-transform-types $T --replay <#300's signals.jsonl>
 *     node $T --point <#300's signals.jsonl>
 *     node --experimental-transform-types $T --targets <dir>
 *     node --experimental-transform-types $T --out <dir>
 *     node $T --analyse <dir>
 *
 * **The rule:** a fit is kept when `A_all ÷ (0.45 ÷ s_fit)^GAMMA ≥ T_POINT`, and refused when no
 * window was read or `s_fit` is not usable. No residual limit stands beside it.
 *
 * **The run** is one loop (`sweepRows`) over image descriptors: each carries its own pixels, centre,
 * frame size, targets and error centres, so nothing of pinball's reaches the other image. `--replay`
 * runs that loop on #294's frames and requires #300's rows, exactly. Every helper #294's, #290's and
 * #300's tools export is imported; `about`, `centreRms` and `pinballPatches`'s steps, which are bound
 * to pinball in the sweep's modules, are rewritten here for any image, and the replay and the
 * self-test hold them to the originals.
 *
 * **The second image is not in the tree and its licence is not stated:** it is read from the history
 * (`ALTERRA`), checked by its SHA-256, and written with its compiled targets under the main
 * checkout's `_reports/` only.
 *
 * `--targets` compiles and hashes Alterra's targets and tracks nothing. `--out` writes
 * `signals.jsonl` (a header, then one row per step) and `run-summary.json`; `--analyse` writes
 * `readings.txt`, `readings-sensitivity.txt` and `verdict.txt` beside them. `--point` writes
 * `point.txt` in the record's `-out/` folder. The run prints no signal value.
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { predictionLabels, RIGHT_PX, GROSS_PX } from "./2026-12-10-290-stage1-sweep.mjs";
import { SHIPPED_FORM, TODAY, S_SWEEP, apparentScale, formResult, equivalenceRefusal } from "./2026-12-10-290-stage1-forms.mjs";
import { SCALES, LARGE_TARGET_PX, classOf, class92, pct } from "./2026-12-11-294-sweep-scales.mjs";
import { CANDIDATES, keyOf, rowsRefusal, signalsOf } from "./2026-12-18-300-stage1-signals.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SCRIPT_REL = "docs/benchmarks/2026-12-18-303-stage1b-aall.mjs";
const RECORD_REL = "docs/benchmarks/2026-12-18-303-m14-stage1b-aall.md";
const OUT_REL = "docs/benchmarks/2026-12-18-303-out";
const INPUTS = [
    "docs/benchmarks/2026-12-18-300-stage1-signals.mjs",
    "docs/benchmarks/2026-12-11-294-sweep-scales.mjs",
    "docs/benchmarks/2026-12-10-290-stage1-sweep.mjs",
    "docs/benchmarks/2026-12-10-290-stage1-forms.mjs",
    "packages/nft-tracker/ground-truth/tracking/track_frame_sweep.ts",
    "packages/nft-tracker/ground-truth/fixtures/tracking_target.ts",
    "packages/nft-tracker/ground-truth/fixtures/warped_frames.ts",
    "packages/nft-tracker/ground-truth/fixtures/pinball-target-640.pgm",
    "packages/nft-tracker/src/tracking/track_frame.ts",
    "packages/nft-tracker/src/tracking/align_patch.ts",
    "packages/nft-tracker/src/tracking/frame_pyramid.ts",
    "packages/nft-tracker/src/tracking/select_patches.ts",
    "packages/nft-tracker/bin/compile-target.mjs",
    "packages/nft-tracker/bin/image.mjs",
    "examples/targets/pinball.wnft",
];

/** The rule's one point, fixed from #300's counted run by `pointOf` (`--point` requires it again). */
export const GAMMA = -0.73;
export const T_POINT = 0.797;
/** γ from -1.50 to 0.00, step 0.01, from integers. */
export const POINT_GRID = Array.from({ length: 151 }, (_, i) => (i - 150) / 100);
/** What #300's fits must give at the point (the brief's figures). */
const POINT_EXPECTED = { lo: "0.7780", hi: "0.8161", rightRefused: 0, primaryKept: 20, primaryAt010: 20, shipped: 17, m2: 3, sensitivityKept: 0 };
/** SHA-256 of #300's counted `signals.jsonl`, header included (its record). */
export const SIGNALS300_SHA = "6d0b5ac87ad6c57dd78470d3db5b5e53500b8ae7ba6c1664bc724e4bb39cf981";

/** The maintainer's second image: where it is read from, and what it must be. */
const ALTERRA = { commit: "cdb130d0cdc62fdb0fd7b4e3efaf9724f37b1fa5", path: "trackables/Alterra_Ticket_1.jpg", sha256: "59e891a140418613f3c74b105c5cf1e227e111d55803f446862c1e6baff481db", file: "Alterra_Ticket_1.jpg", maxSide: 640, width: 640, height: 480 };
/** M2's steps (`pinballPatches`), the spacing apart. */
const M2 = { levels: 3, patchSize: 16, maxPatches: 64, minScore: 25 };
export const TARGET_NAMES = ["pinball-shipped", "pinball-m2", "alterra-shipped", "alterra-m2"];
/**
 * The targets, `{ patches, table }`: the count, and the SHA-256 of the patch table the tracker reads
 * (`tableSha`). Filled from `--targets` before the registration; a counted run refuses any other.
 */
const EXPECTED_TARGETS = {
    "pinball-shipped": { patches: 48, table: "7dd323212455f592e2e84766dfce7d38906718fb0d21982245acd5ec25ec0c42" },
    "pinball-m2": { patches: 64, table: "2b3dc62943d591c65770fdce7b96d8d042e14b6e669fbe633568e8eaba4cd074" },
    "alterra-shipped": { patches: 48, table: "07984ad4585744e84c8b3efc09636c66e3e4b79c5f58077fe37ef5f98d9868d1" },
    "alterra-m2": { patches: 64, table: "0025ef60e9bef19898f0dea603b5e3a8c7b3e3f86f2c7198b3044063f1aae900" },
};

const FRAMES = { pinball: { width: 270, height: 360 }, alterra: { width: 360, height: 270 } };
/** #294's two views, for the replay and the self-test. */
const VIEWS_294 = [{ deg: 0 }, { deg: 15, perspective: [0.0004, -0.0003] }];
/** The counted run's two views, A and B. */
const VIEWS_303 = [
    { deg: -10, perspective: [-0.0004, 0.0003], shift: [3.3, -2.7] },
    { deg: 25, perspective: [0.0002, 0.0006], shift: [-4.6, 1.8] },
];
const SEEDS_294 = [1, 2, 3, 4, 5];
const SEEDS_303 = [6, 7, 8, 9, 10];
const N_PREDICTIONS = 137;
/** Worker threads, one scale each. */
const THREADS = 6;
/** The floor: the fewest right, and the fewest large (primary) fits of an image at a scale. */
export const FLOOR = 10;

function fail(why) {
    console.error(`303-stage1b-aall: ${why}`);
    process.exit(1);
}

// --- the rule, its point and the criterion ------------------------------------------------------

const A_ALL = CANDIDATES.find((c) => c.id === "A_all");
/** The value compared with `t`: `A_all ÷ (0.45 ÷ s_fit)^gamma`, or null when no window was read or `s_fit` is not usable. */
export function valueOf(row, gamma = GAMMA) {
    if (!row.lifted.sUsable) return null;
    const k = keyOf(A_ALL, row, gamma); // negated, since A_all refuses low; Infinity without a window
    return k === Infinity ? null : -k;
}
/** Whether the rule keeps a lifted fit: its value at least `t`. No residual limit stands beside it. */
export function keepsRule(row, t = T_POINT, gamma = GAMMA) {
    const v = valueOf(row, gamma);
    return v !== null && v >= t;
}
const isRight = (r) => r.lifted.ok && r.lifted.cls === "right";
const isLargePrimary = (r) => r.lifted.ok && r.lifted.cls === "large";
const isLargeSens = (r) => r.lifted.ok && r.lifted.clsSens === "large";
/** The scale at which the primary reading asks only for no more large fits than today's limit keeps. */
const AT_010 = (r) => r.scale === 0.1;
/** A large fit that no point may keep: in the sensitivity reading at any scale, in the primary one from 0.15 up. */
const neverKept = (r) => isLargeSens(r) || (isLargePrimary(r) && r.scale >= 0.15);
/** `(lo, hi]`: above every value in `large`, at most every one in `right`. A right fit with no value (null) leaves none. */
function boundsOf(right, large) {
    const lo = large.reduce((m, v) => (v !== null && v > m ? v : m), -Infinity);
    const hi = right.reduce((m, v) => (v === null ? -Infinity : Math.min(m, v)), Infinity);
    return { lo, hi, some: lo < hi };
}
/** The point procedure's interval of `t` at one gamma. */
export function intervalAt(rows, gamma) {
    return boundsOf(rows.filter(isRight).map((r) => valueOf(r, gamma)), rows.filter(neverKept).map((r) => valueOf(r, gamma)));
}
/** The point: the gamma of `POINT_GRID` with the widest interval (the first of equal widths), `t` its midpoint to three decimals; null when no gamma has one. */
export function pointOf(rows) {
    let best = null;
    let some = 0;
    for (const gamma of POINT_GRID) {
        const { lo, hi, some: is } = intervalAt(rows, gamma);
        if (!is) continue;
        some++;
        const width = hi - lo;
        if (!best || width > best.width) best = { gamma, lo, hi, width, ties: 1 };
        else if (width === best.width) best.ties++;
    }
    return best && { ...best, some, t: Number(((best.lo + best.hi) / 2).toFixed(3)) };
}
/** The four registered conditions on one group's rows. */
export function conditionsOf(rows, t = T_POINT, gamma = GAMMA) {
    const kept = (r) => keepsRule(r, t, gamma);
    const refused = rows.filter((r) => isRight(r) && !kept(r)).length;
    const sens = rows.filter((r) => isLargeSens(r) && kept(r)).length;
    const primary = rows.filter((r) => isLargePrimary(r) && r.scale >= 0.15 && kept(r)).length;
    const at = rows.filter((r) => isLargePrimary(r) && AT_010(r));
    const rule = at.filter(kept).length;
    const today = at.filter((r) => r.shipped.ok).length;
    return [
        { n: 1, ok: refused === 0, text: `right fits refused ${refused}` },
        { n: 2, ok: sens === 0, text: `large kept, sensitivity ${sens}` },
        { n: 3, ok: primary === 0, text: `large kept, primary, 0.15 up ${primary}` },
        { n: 4, ok: rule <= today, text: `large kept, primary, at 0.10 ${rule} against today's ${today}` },
    ];
}
/** Reading 6: the interval of `t` at `GAMMA` under which the four conditions hold on these rows. */
export function criterionInterval(rows) {
    const large = rows.filter(neverKept).map((r) => valueOf(r));
    // Condition 4 lets today's count through: t is above the next largest value after that many.
    const at = rows.filter((r) => isLargePrimary(r) && AT_010(r));
    const today = at.filter((r) => r.shipped.ok).length;
    const values = at.map((r) => valueOf(r)).filter((v) => v !== null).sort((a, b) => b - a);
    if (values.length > today) large.push(values[today]);
    return boundsOf(rows.filter(isRight).map((r) => valueOf(r)), large);
}
const imageOf = (target) => target.slice(0, target.lastIndexOf("-"));
const imagesOf = (names) => [...new Set(names.map(imageOf))];
/** Every group read: each target, each image, and all of them. */
const groupsOf = (names) => [...names.map((id) => ({ id, has: (r) => r.target === id })), ...imagesOf(names).map((id) => ({ id, has: (r) => imageOf(r.target) === id })), { id: "pooled", has: () => true }];
/** The verdict: FAIL if a condition fails on a target or pooled; then NOT READABLE if the floor is missed; then PASS. */
export function verdictOf(rows, names) {
    const read = groupsOf(names).filter((g) => names.includes(g.id) || g.id === "pooled").map((g) => ({ id: g.id, conditions: conditionsOf(rows.filter(g.has)) }));
    const failed = [1, 2, 3, 4].flatMap((n) => read.filter((g) => !g.conditions.find((c) => c.n === n).ok).map((g) => `${n} ${g.id}`));
    const floor = imagesOf(names).flatMap((image) => SCALES.map((scale) => {
        const at = rows.filter((r) => r.scale === scale && imageOf(r.target) === image);
        const right = at.filter(isRight).length;
        const large = at.filter(isLargePrimary).length;
        return { image, scale, right, large, ok: right >= FLOOR && large >= FLOOR };
    }));
    const missed = floor.filter((f) => !f.ok).map((f) => `${f.image} at ${f.scale}: ${f.right} right, ${f.large} large`);
    return { verdict: failed.length ? "FAIL" : missed.length ? "NOT READABLE" : "PASS", read, failed, floor, missed };
}

// --- the rows' checks ---------------------------------------------------------------------------

const keyText = (r) => `scale ${r.scale} ${r.target} seed ${r.seed} view ${r.view} prediction ${r.prediction}`;
/** Why a row cannot enter the readings, or null: #300's schema, `lifted.eTarget` exactly `e / scale`, and a target of this run. */
export function rowRefusal(row, names) {
    if (!names.includes(row?.target)) return `target ${row?.target} is not one of ${names.join(", ")}`;
    // #300's schema knows its own two names: it is given the target's kind.
    const why = rowsRefusal([{ ...row, target: row.target.slice(row.target.lastIndexOf("-") + 1) }], true);
    if (why) return `${row.target}: ${why}`;
    if (row.lifted.ok && !Object.is(row.lifted.eTarget, row.lifted.e / row.scale)) return `${keyText(row)}: lifted.eTarget ${row.lifted.eTarget} is not e / scale`;
    return null;
}
const firstRefusal = (rows, names) => rows.reduce((why, r) => why ?? rowRefusal(r, names), null);
/** Exactly one row per declared scale, target, seed, view and prediction, and no other; or the refusal. */
export function completeRefusal({ scales, targets, seeds, views, predictions }, rows) {
    const left = new Set();
    for (const scale of scales) for (const target of targets) for (const seed of seeds) for (let view = 0; view < views; view++) for (let prediction = 0; prediction < predictions; prediction++) left.add(keyText({ scale, target, seed, view, prediction }));
    const declared = new Set(left);
    for (const r of rows) {
        const key = keyText(r);
        if (!declared.has(key)) return `an extra row: ${key}`;
        if (!left.delete(key)) return `a row given twice: ${key}`;
    }
    return left.size ? `${left.size} missing rows, the first: ${[...left][0]}` : null;
}
/** Whether this loop's rows are #300's, in its order: the key, the two steps, A_all and the other signals; or the first difference. */
export function replayRefusal(mine, theirs) {
    if (mine.length !== theirs.length) return `${mine.length} rows, #300 has ${theirs.length}`;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    for (let i = 0; i < mine.length; i++) {
        const [a, b] = [mine[i], theirs[i]];
        const at = (what, x, y) => `row ${i + 1}, ${keyText(a)}: ${what}\n  #300:     ${JSON.stringify(y)}\n  this run: ${JSON.stringify(x)}`;
        if (keyText(a) !== keyText(b) || a.label !== b.label) return at("another key", [keyText(a), a.label], [keyText(b), b.label]);
        if (!same(a.shipped, b.shipped)) return at("shipped", a.shipped, b.shipped);
        if (!same(a.lifted, b.lifted)) return at("lifted", a.lifted, b.lifted);
        if (!Object.is(a.signals?.Aall, b.signals?.Aall)) return at("signals.Aall", a.signals?.Aall, b.signals?.Aall);
        if (!same(a.signals, b.signals)) return at("another signal", a.signals, b.signals);
    }
    return null;
}

// --- the readings -------------------------------------------------------------------------------

const n6 = (x) => (x === Infinity ? "+inf" : x === -Infinity ? "-inf" : String(Number(x.toPrecision(6))));
const five = (v) => {
    const s = [...v].sort((a, b) => a - b);
    return s.length ? `min ${n6(s[0])} p10 ${n6(pct(s, 0.1))} p50 ${n6(pct(s, 0.5))} p90 ${n6(pct(s, 0.9))} max ${n6(s[s.length - 1])}` : "none";
};
const showInterval = (I) => (I.some ? `(${n6(I.lo)}, ${n6(I.hi)}${I.hi === Infinity ? ")" : "]"}` : `none (smallest right ${I.hi === -Infinity ? "has no value" : n6(I.hi)}, t must be above ${n6(I.lo)})`);
const count = (a, f) => a.filter(f).length;

/** Readings 1-6 as lines, for one class reading. */
export function readings(rows, names, sens) {
    const cls = (r) => (r.lifted.ok ? (sens ? r.lifted.clsSens : r.lifted.cls) : null);
    const is = (k) => (r) => cls(r) === k;
    const cells = [];
    for (const g of groupsOf(names)) {
        const G = rows.filter(g.has);
        for (const s of [...SCALES, "all"]) cells.push({ at: `${s} ${g.id}`, R: s === "all" ? G : G.filter((r) => r.scale === s) });
    }
    const L = [];
    L.push(`Classes: ${sens ? `SENSITIVITY: large = e >= ${GROSS_PX} frame px` : `PRIMARY: large = e / s_v >= ${n6(LARGE_TARGET_PX)} target px`}; right = e < ${RIGHT_PX} frame px; small = the rest. Only lifted fits have a class.`);
    L.push(`The rule keeps a fit when A_all / (${S_SWEEP} / s_fit)^${GAMMA} >= ${T_POINT}. Today's limit keeps it when the shipped step does (RMS <= ${TODAY} px). Percentiles: sorted[min(n-1, floor(p n))].`);
    const section = (title, line) => {
        L.push("", `== ${title} ==`);
        for (const c of cells) L.push(`${c.at}: ${line(c.R)}`);
    };
    section("1. The classes", (R) => `steps ${R.length}, no lifted fit ${count(R, (r) => !r.lifted.ok)}, right ${count(R, is("right"))}, large ${count(R, is("large"))}, small ${count(R, is("small"))}`);
    const errorsBy = (kept) => (R) => `right refused ${count(R, (r) => is("right")(r) && !kept(r))} of ${count(R, is("right"))}, large kept ${count(R, (r) => is("large")(r) && kept(r))} of ${count(R, is("large"))}`;
    const rule = (r) => keepsRule(r);
    const today = (r) => r.shipped.ok;
    section("2. The rule's errors", errorsBy(rule));
    const line = (r) => {
        const v = valueOf(r);
        return `${keyText(r)} (${r.label}): e ${n6(r.lifted.e)} frame px, rms ${n6(r.lifted.rms)}, inliers ${r.lifted.inliers}, A_all ${n6(r.signals.Aall)}, s_fit ${r.lifted.sUsable ? n6(r.lifted.s) : "not usable"}, value ${v === null ? "none" : n6(v)} against ${T_POINT}; e ${n6(r.lifted.eTarget)} target px; today ${r.shipped.ok ? "keeps" : "refuses"}`;
    };
    const refused = rows.filter((r) => is("right")(r) && !rule(r));
    const kept = rows.filter((r) => is("large")(r) && rule(r));
    L.push(`-- each right fit refused (${refused.length}) --`, ...refused.map((r) => `right refused: ${line(r)}`));
    L.push(`-- each large fit kept (${kept.length}) --`, ...kept.map((r) => `large kept: ${line(r)}`));
    section("3. Today's limit on the same frames", errorsBy(today));
    section("4. The margins, after scaling", (R) => {
        const right = R.filter(is("right")).map((r) => valueOf(r));
        const large = R.filter(is("large")).map((r) => valueOf(r)).filter((v) => v !== null);
        const lo = !right.length ? "no right fit" : right.includes(null) ? "a right fit has no value" : `smallest right ${n6(right.reduce((m, v) => Math.min(m, v)))}`;
        return `${lo}, ${!count(R, is("large")) ? "no large fit" : large.length ? `largest large ${n6(large.reduce((m, v) => Math.max(m, v)))}` : "no large fit has a value"}, t ${T_POINT}`;
    });
    const smallLine = (R, k) => {
        const S = R.filter((r) => is("small")(r) && k(r));
        return `${S.length}${S.length ? `, e frame px ${five(S.map((r) => r.lifted.e))}, target px ${five(S.map((r) => r.lifted.eTarget))}` : ""}`;
    };
    section("5. Small fits kept", (R) => `of ${count(R, is("small"))}: the rule ${smallLine(R, rule)} | today ${smallLine(R, today)}`);
    L.push("", `== 6. For information only, no part of the verdict: the t at gamma ${GAMMA} that would have met the criterion (its four conditions span both readings, so this is the same in both files) ==`);
    for (const g of groupsOf(names)) L.push(`${g.id}: ${showInterval(criterionInterval(rows.filter(g.has)))}`);
    return L;
}
/** The criterion's lines. */
function verdictLines(v) {
    return [
        ...v.read.flatMap((g) => g.conditions.map((c) => `condition ${c.n}, ${g.id}: ${c.ok ? "holds" : "FAILS"} (${c.text})`)),
        "",
        ...v.floor.map((f) => `floor, ${f.image} at ${f.scale}: ${f.right} right, ${f.large} large: ${f.ok ? "met" : "MISSED"}`),
        "",
        `conditions failed: ${v.failed.join("; ") || "none"}`,
        `floor missed: ${v.missed.join("; ") || "nowhere"}`,
    ];
}

// --- the loop -----------------------------------------------------------------------------------

const git = (...a) => execFileSync("git", a, { cwd: ROOT, maxBuffer: 1 << 28 }).toString().trim();
const shaOf = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sha = (abs) => shaOf(readFileSync(abs));

/** #300's `loadModules` (not exported), without what this tool does not use. */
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
        tt: await load("packages/nft-tracker/ground-truth/fixtures/tracking_target.ts"),
        im: await load("packages/nft-tracker/bin/image.mjs"),
    };
}

/** An image's own centre, target level-0 px. */
const centreOf = (image) => [(image.width - 1) / 2, (image.height - 1) / 2];
/** A descriptor's view at a scale, from `{ deg, perspective, shift }`. */
const viewOf = (wf, d, scale, v) => wf.view({ target: d.image, frame: d.frame, scale, angle: (v.deg * Math.PI) / 180, perspective: v.perspective, shift: v.shift });
/** `sw.about` for any image: `E` applied in the frame about the image centre's place under `H`. */
function aboutOf(wf, d, E, H) {
    const [cx, cy] = wf.project(H, ...centreOf(d.image));
    return wf.mat3Mul(wf.mat3Mul(wf.translation(cx, cy), wf.mat3Mul(E, wf.translation(-cx, -cy))), H);
}
/** `sw.centreRms` for any image: RMS, frame px, between where `A` and `B` put the patch centres of its m2 target. */
function errorOf(wf, d, A, B) {
    const { centres, patches } = d.errorTarget;
    let s = 0;
    for (let q = 0; q < patches.count; q++) {
        const [ax, ay] = wf.project(A, centres[2 * q], centres[2 * q + 1]);
        const [bx, by] = wf.project(B, centres[2 * q], centres[2 * q + 1]);
        s += (ax - bx) ** 2 + (ay - by) ** 2;
    }
    return Math.sqrt(s / patches.count);
}
/** compile-target's default spacing at M2's 64 patches: `0.75 · √(W·H ÷ 64)`, rounded. */
const spacingOf = ({ width, height }) => Math.round(0.75 * Math.sqrt((width * height) / M2.maxPatches));
/** `pinballPatches`'s steps on any image. */
function m2Table({ idx, tt }, image, minSpacing) {
    const built = idx.buildFramePyramid(image, { levels: M2.levels, scaleStep: tt.PINBALL_STEP });
    if (!built.ok) throw new Error(`buildFramePyramid: ${built.reason}`);
    const selected = idx.selectPatches(built.pyramid, { patchSize: M2.patchSize, maxPatches: M2.maxPatches, minScore: M2.minScore, minSpacing });
    if (!selected.ok) throw new Error(`selectPatches: ${selected.reason}`);
    return selected.patches;
}
/** The labels against their predictions, as #294's and #300's runs check them. */
function labelsRefusal(errors, labels) {
    const near = (a, b) => Math.abs(a - b) < 1e-12;
    if (errors.length !== N_PREDICTIONS || labels.length !== N_PREDICTIONS) return `${errors.length} predictions, ${labels.length} labels`;
    for (let k = 0; k < errors.length; k++) {
        const E = errors[k];
        let m;
        let ok = false;
        if (labels[k] === "identity") ok = E.every((x, i) => x === (i % 4 === 0 ? 1 : 0));
        else if ((m = /^shift (\d) px at ([\d.]+)°$/.exec(labels[k]))) ok = near(E[2], +m[1] * Math.cos((+m[2] * Math.PI) / 180)) && near(E[5], +m[1] * Math.sin((+m[2] * Math.PI) / 180));
        else if ((m = /^roll ([+-])(\d)°$/.exec(labels[k]))) ok = near(E[0], Math.cos((+m[2] * Math.PI) / 180)) && near(E[3], (m[1] === "+" ? 1 : -1) * Math.sin((+m[2] * Math.PI) / 180));
        else if ((m = /^scale x(1\/)?([\d.]+)$/.exec(labels[k]))) ok = near(E[0], m[1] ? 1 / +m[2] : +m[2]) && near(E[4], m[1] ? 1 / +m[2] : +m[2]) && E[1] === 0;
        if (!ok) return `label ${k} (${labels[k]}) is not its prediction`;
    }
    return null;
}

/**
 * The loop, for any image: scale, image, target, seed, view, prediction, in that order. An image
 * descriptor is `{ name, image, frame, targets, errorTarget }`. Throws when a fatal check fails.
 */
function sweepRows({ sw, tf, wf, al }, { images, views, scales, seeds, predictions = null, onFrame = null }) {
    if (sw.SHIPPED_OPTIONS.maxFitRms !== TODAY) throw new Error(`SHIPPED_OPTIONS.maxFitRms is ${sw.SHIPPED_OPTIONS.maxFitRms}, not ${TODAY}`);
    const errors = sw.shippedSweepErrors();
    const labels = predictionLabels();
    const unlike = labelsRefusal(errors, labels);
    if (unlike) throw new Error(unlike);
    const lifted = { ...sw.SHIPPED_OPTIONS, maxFitRms: Infinity };
    const rows = [];
    for (const scale of scales) for (const d of images) {
        const centre = centreOf(d.image);
        const H = views.map((v) => viewOf(wf, d, scale, v));
        const frames = new Map(seeds.map((seed) => [seed, H.map((h) => wf.renderWarp(d.image, h, { ...sw.RENDER, ...d.frame, seed }))]));
        for (const f of [...frames.values()].flat()) {
            if (f.width !== d.frame.width || f.height !== d.frame.height) throw new Error(`${d.name}: a frame of ${f.width}x${f.height}, not ${d.frame.width}x${d.frame.height}`);
            onFrame?.(f);
        }
        for (const [name, target] of Object.entries(d.targets)) for (const seed of seeds) for (let v = 0; v < H.length; v++) for (const k of predictions ?? errors.keys()) {
            const frame = frames.get(seed)[v];
            const start = aboutOf(wf, d, errors[k], H[v]);
            const shipped = tf.trackFrame(frame, target, null, start, sw.SHIPPED_OPTIONS, null);
            const L = tf.trackFrame(frame, target, null, start, lifted, null);
            const s = L.ok ? apparentScale(L.H, centre[0], centre[1]) : null;
            const at = `scale ${scale} ${name} seed ${seed} view ${v} prediction ${k}`;
            const why = equivalenceRefusal(shipped, formResult(SHIPPED_FORM, L, s));
            if (why) throw new Error(`${at}: the equivalence fails: ${why}`);
            const e = L.ok ? errorOf(wf, d, L.H, H[v]) : null;
            if (L.ok && !Number.isFinite(e)) throw new Error(`${at}: error ${e}`);
            const sUsable = L.ok && Number.isFinite(s) && s > 0;
            rows.push({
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
                signals: L.ok ? signalsOf({ al, frame, target, L, start, centre, outcome: tf.PatchOutcome, targetArea: d.image.width * d.image.height }) : null,
            });
        }
    }
    return rows;
}

// --- the targets --------------------------------------------------------------------------------

/** The main checkout's `_reports/`, untracked there, so that the worktree stays clean. */
const mainReports = () => join(dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir")), "_reports");
const outsideReports = (dir) => {
    const rel = relative(mainReports(), resolve(dir));
    return rel === "" || rel.startsWith("..") || isAbsolute(rel);
};
/** The second image's bytes, from the history, or an error when they are not the registered ones. */
function readAlterra(expected = ALTERRA.sha256) {
    const bytes = execFileSync("git", ["cat-file", "blob", `${ALTERRA.commit}:${ALTERRA.path}`], { cwd: ROOT, maxBuffer: 1 << 28 });
    if (shaOf(bytes) !== expected) throw new Error(`${ALTERRA.path} at ${ALTERRA.commit} hashes to ${shaOf(bytes)}, not ${expected}`);
    return bytes;
}
/** Writes the image and compiles its two targets in `dir`, under `_reports/` only. The m2 file is for its hash and as a check on the table built in memory. */
function writeAlterra(dir) {
    if (outsideReports(dir)) fail(`${dir} is not inside ${mainReports()}`);
    mkdirSync(dir, { recursive: true });
    const jpg = resolve(dir, ALTERRA.file);
    writeFileSync(jpg, readAlterra());
    const compile = (name, ...options) => process.stderr.write(execFileSync(process.execPath, [join(ROOT, "packages/nft-tracker/bin/compile-target.mjs"), jpg, "-o", resolve(dir, `${name}.wnft`), ...options], { cwd: ROOT }).toString());
    compile("alterra-shipped");
    compile("alterra-m2", "--patches", String(M2.maxPatches), "--patch-spacing", String(spacingOf(ALTERRA)));
}
/** SHA-256 of what the tracker reads of a target: the scale step and the patch table, scores apart. */
function tableSha({ patches: p, scaleStep }) {
    const u16 = (a) => Buffer.from(Array.from(a).flatMap((x) => [x & 255, x >> 8]));
    return shaOf(Buffer.concat([Buffer.from(JSON.stringify([p.count, p.patchSize, scaleStep])), u16(p.left), u16(p.top), Buffer.from(p.level), Buffer.from(p.pixels)]));
}
/** A `.wnft` as a tracking target, its image size checked. */
function targetFrom({ idx, tf }, path, image) {
    const decoded = idx.decode(new Uint8Array(readFileSync(path)));
    if (!decoded.ok) throw new Error(`${path}: ${decoded.error}`);
    const { meta, patches, pyramid } = decoded.target;
    if (meta.widthPx !== image.width || meta.heightPx !== image.height) throw new Error(`${path} is ${meta.widthPx}x${meta.heightPx}, its image ${image.width}x${image.height}`);
    return tf.trackTarget(patches, pyramid.scaleStep);
}
/** Pinball's descriptor, under #300's target names or this run's. */
function describePinball(mods, [shipped, m2]) {
    const { sw } = mods;
    return { name: "pinball", image: sw.image, frame: FRAMES.pinball, targets: { [shipped]: targetFrom(mods, join(ROOT, "examples/targets/pinball.wnft"), sw.image), [m2]: sw.target }, errorTarget: sw.target };
}
/** Alterra's descriptor, from the files `writeAlterra` left in `dir`. */
function describeAlterra(mods, dir) {
    const image = mods.im.grayFromJpegFile(join(dir, ALTERRA.file), ALTERRA.maxSide);
    if (image.width !== ALTERRA.width || image.height !== ALTERRA.height) throw new Error(`the Alterra image is ${image.width}x${image.height}, not ${ALTERRA.width}x${ALTERRA.height}`);
    const m2 = mods.tf.trackTarget(m2Table(mods, image, spacingOf(image)), mods.tt.PINBALL_STEP);
    if (tableSha(m2) !== tableSha(targetFrom(mods, join(dir, "alterra-m2.wnft"), image))) throw new Error("alterra-m2 built in memory is not compile-target's at the same options");
    return { name: "alterra", image, frame: FRAMES.alterra, targets: { "alterra-shipped": targetFrom(mods, join(dir, "alterra-shipped.wnft"), image), "alterra-m2": m2 }, errorTarget: m2 };
}
/** The four targets as `{ name: { patches, table } }`. */
const targetFacts = (images) => Object.fromEntries(images.flatMap((d) => Object.entries(d.targets)).map(([name, t]) => [name, { patches: t.patches.count, table: tableSha(t) }]));

// --- the modes ----------------------------------------------------------------------------------

/** What each run is: its images, views and seeds, at `SCALES`. */
const PLANS = {
    replay: { names: ["shipped", "m2"], views: VIEWS_294, seeds: SEEDS_294, images: (mods) => [describePinball(mods, ["shipped", "m2"])] },
    counted: { names: TARGET_NAMES, views: VIEWS_303, seeds: SEEDS_303, images: (mods, dir) => [describePinball(mods, TARGET_NAMES.slice(0, 2)), describeAlterra(mods, dir)] },
};
const declaredBy = (plan) => ({ scales: SCALES, targets: PLANS[plan].names, seeds: PLANS[plan].seeds, views: PLANS[plan].views.length, predictions: N_PREDICTIONS });
/** Why a plan's rows cannot be read, or null: the schema, then completeness. */
const planRefusal = (plan, rows) => firstRefusal(rows, PLANS[plan].names) ?? completeRefusal(declaredBy(plan), rows);
/**
 * A plan's rows, one worker thread per scale, joined in `SCALES`' order. A step depends on its own
 * inputs only, so the threads change nothing; the replay runs through this too and shows it.
 */
async function runPlan(plan, dir = null) {
    const parts = new Array(SCALES.length);
    let next = 0;
    const one = (i) => new Promise((done, bad) => {
        const t0 = Date.now();
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { tool: SCRIPT_REL, plan, dir, scale: SCALES[i] } });
        w.once("message", (text) => {
            parts[i] = JSON.parse(text);
            console.error(`scale ${SCALES[i]}: ${parts[i].length} steps, ${(Date.now() - t0) / 1000} s`);
        });
        w.once("error", bad);
        w.once("exit", (code) => (code === 0 && parts[i] ? done() : bad(new Error(`scale ${SCALES[i]}: the worker ended with ${code} and ${parts[i] ? "rows" : "no rows"}`))));
    });
    const lane = async () => {
        while (next < SCALES.length) await one(next++);
    };
    await Promise.all(Array.from({ length: THREADS }, lane)).catch((e) => fail(e.message));
    const rows = parts.flat();
    const why = planRefusal(plan, rows);
    if (why) fail(`the ${plan} run's rows: ${why}`);
    return rows;
}
async function workerMain() {
    const { plan, dir, scale } = workerData;
    const mods = await loadModules();
    const p = PLANS[plan];
    parentPort.postMessage(JSON.stringify(sweepRows(mods, { images: p.images(mods, dir), views: p.views, seeds: p.seeds, scales: [scale] })));
}

const value = (i, what) => process.argv[i] ?? fail(`${what} is required`);
/** #300's counted rows, checked against the record's hash, the schema and completeness. */
function load300(path) {
    if (!existsSync(path)) fail(`${path} missing`);
    if (sha(path) !== SIGNALS300_SHA) fail(`${path} hashes to ${sha(path)}, not ${SIGNALS300_SHA}`);
    const rows = readFileSync(path, "utf8").split("\n").filter(Boolean).slice(1).map((l) => JSON.parse(l));
    const why = planRefusal("replay", rows);
    if (why) fail(`#300's rows: ${why}`);
    return rows;
}

async function replayMode() {
    const theirs = load300(value(3, "--replay <signals.jsonl>"));
    const why = replayRefusal(await runPlan("replay"), theirs);
    if (why) fail(`the replay is not #300's run: ${why}`);
    console.log(`replay: ${theirs.length} steps, shipped, lifted, A_all and every other signal equal to #300's rows, exactly; the equivalence of F 0.6 with the shipped step holds on every step; script SHA-256 ${sha(join(ROOT, SCRIPT_REL))}, node ${process.version}`);
}

function pointMode() {
    const rows = load300(value(3, "--point <signals.jsonl>")).map((r) => ({ ...r, target: `pinball-${r.target}` }));
    const names = TARGET_NAMES.slice(0, 2);
    const p = pointOf(rows);
    if (!p) fail("no gamma has an interval");
    const kept = rows.filter((r) => isLargePrimary(r) && keepsRule(r));
    const got = { lo: p.lo.toFixed(4), hi: p.hi.toFixed(4), rightRefused: count(rows, (r) => isRight(r) && !keepsRule(r)), primaryKept: kept.length, primaryAt010: count(kept, AT_010), shipped: count(kept, (r) => r.target === names[0]), m2: count(kept, (r) => r.target === names[1]), sensitivityKept: count(rows, (r) => isLargeSens(r) && keepsRule(r)) };
    const lines = [
        `The point, from #300's counted run (signals.jsonl, SHA-256 ${SIGNALS300_SHA}, ${rows.length} rows, both targets pooled).`,
        "For each gamma from -1.50 to 0.00 by 0.01: the interval of t that refuses no right fit at any scale, keeps no large fit in the sensitivity reading at any scale, and none in the primary reading at 0.15 and above. The widest interval's gamma; t its midpoint, to three decimals.",
        `gammas with an interval: ${p.some} of ${POINT_GRID.length}; the widest: gamma ${p.gamma}, (${p.lo}, ${p.hi}], width ${p.width}, ${p.ties} of that width`,
        `gamma ${p.gamma}, t ${p.t}, from (${got.lo}, ${got.hi}]`,
        "",
        `At gamma ${GAMMA}, t ${T_POINT} on #300's fits: right refused ${got.rightRefused} of ${count(rows, isRight)}; large kept, primary ${got.primaryKept} of ${count(rows, isLargePrimary)}, of which at 0.10 ${got.primaryAt010} (shipped ${got.shipped}, m2 ${got.m2}); large kept, sensitivity ${got.sensitivityKept} of ${count(rows, isLargeSens)}.`,
        "",
        "IN-SAMPLE, no evidence for the rule: the registered conditions and floor on these same fits, to show that they can be met.",
        ...verdictLines(verdictOf(rows, names)),
    ];
    console.log(lines.join("\n"));
    if (p.gamma !== GAMMA || p.t !== T_POINT || JSON.stringify(got) !== JSON.stringify(POINT_EXPECTED)) fail(`the point is not the registered one: gamma ${p.gamma}, t ${p.t}, ${JSON.stringify(got)}; expected ${GAMMA}, ${T_POINT}, ${JSON.stringify(POINT_EXPECTED)}`);
    mkdirSync(join(ROOT, OUT_REL), { recursive: true });
    writeFileSync(join(ROOT, OUT_REL, "point.txt"), lines.join("\n") + "\n");
}

async function targetsMode() {
    const dir = value(3, "--targets <dir>");
    writeAlterra(dir);
    const mods = await loadModules();
    const facts = targetFacts(PLANS.counted.images(mods, dir));
    console.log(JSON.stringify({ targets: facts, files: Object.fromEntries(["alterra-shipped.wnft", "alterra-m2.wnft"].map((f) => [f, sha(join(dir, f))])), "pinball.wnft": sha(join(ROOT, "examples/targets/pinball.wnft")) }, null, 2));
}

async function runMode() {
    const t0 = Date.now();
    const out = value(3, "--out <dir>");
    if (outsideReports(out)) fail(`${out} is not inside ${mainReports()}`);
    if (existsSync(join(out, "signals.jsonl"))) fail(`${out} already holds a run: the counted run happens once`);
    if (git("status", "--porcelain") !== "") fail("the tree is not clean");
    const head = git("rev-parse", "HEAD");
    for (const f of [RECORD_REL, `${OUT_REL}/point.txt`, SCRIPT_REL]) if (!git("ls-tree", "HEAD", "--", f)) fail(`${f} is not committed: register first`);
    const inputs = resolve(out, "inputs");
    writeAlterra(inputs);
    const facts = targetFacts(PLANS.counted.images(await loadModules(), inputs));
    if (JSON.stringify(facts) !== JSON.stringify(EXPECTED_TARGETS)) fail(`the targets are not the registered ones: ${JSON.stringify(facts)}`);
    const header = {
        kind: "303-stage1b-aall",
        script: { path: SCRIPT_REL, commit: git("log", "-1", "--format=%H", "--", SCRIPT_REL), sha256: sha(join(ROOT, SCRIPT_REL)) },
        registration: { path: RECORD_REL, commit: git("log", "-1", "--format=%H", "--", RECORD_REL) },
        head,
        clean: true,
        scales: SCALES,
        targets: facts,
        seeds: SEEDS_303,
        views: VIEWS_303,
        predictions: N_PREDICTIONS,
        frames: FRAMES,
        rule: { gamma: GAMMA, t: T_POINT },
        floor: FLOOR,
        image: { commit: ALTERRA.commit, path: ALTERRA.path, sha256: ALTERRA.sha256 },
        inputs: Object.fromEntries(INPUTS.map((r) => [r, sha(join(ROOT, r))])),
        compiled: Object.fromEntries(["alterra-shipped.wnft", "alterra-m2.wnft"].map((f) => [f, sha(join(inputs, f))])),
        node: process.version,
        threads: THREADS,
        startedAt: new Date(t0).toISOString(),
    };
    const rows = await runPlan("counted", inputs);
    if (git("rev-parse", "HEAD") !== head || git("status", "--porcelain") !== "") fail("the tree changed during the run");
    const body = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
    const text = JSON.stringify(header) + "\n" + body;
    const summary = { steps: rows.length, seconds: (Date.now() - t0) / 1000, fatalChecks: "passed", signals: { lines: rows.length + 1, sha256: shaOf(text), rowsSha256: shaOf(body) } };
    writeFileSync(join(out, "signals.jsonl"), text);
    writeFileSync(join(out, "run-summary.json"), JSON.stringify({ header, summary }, null, 2) + "\n");
    console.log(JSON.stringify(summary));
}

function analyseMode() {
    const dir = value(3, "--analyse <dir>");
    const path = join(dir, "signals.jsonl");
    if (!existsSync(path)) fail(`${path} missing`);
    const text = readFileSync(path, "utf8");
    const cut = text.indexOf("\n") + 1;
    const head = JSON.parse(text.slice(0, cut));
    const { summary } = JSON.parse(readFileSync(join(dir, "run-summary.json"), "utf8"));
    if (head.kind !== "303-stage1b-aall" || summary.signals.sha256 !== shaOf(text)) fail("run-summary.json is not this run's");
    if (head.rule.gamma !== GAMMA || head.rule.t !== T_POINT || head.script.sha256 !== sha(join(ROOT, SCRIPT_REL))) fail("the run was made by another version of this tool");
    const rows = text.slice(cut).split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const why = planRefusal("counted", rows);
    if (why) fail(`the rows: ${why}`);
    const banner = [
        `#303, A_all with a scaled threshold on new frames. Run: head ${head.head}, clean ${head.clean}, script ${head.script.commit}, registration ${head.registration.commit}, node ${head.node}, started ${head.startedAt}.`,
        `signals.jsonl: ${summary.signals.lines} lines, SHA-256 ${summary.signals.sha256}; its ${rows.length} rows without the header line ${summary.signals.rowsSha256}.`,
        "",
    ];
    const write = (file, lines) => writeFileSync(join(dir, file), [...banner, ...lines].join("\n") + "\n");
    write("readings.txt", readings(rows, TARGET_NAMES, false));
    write("readings-sensitivity.txt", readings(rows, TARGET_NAMES, true));
    const v = verdictOf(rows, TARGET_NAMES);
    write("verdict.txt", [`VERDICT: ${v.verdict}`, "", ...verdictLines(v)]);
    console.log(`wrote readings.txt, readings-sensitivity.txt and verdict.txt in ${dir}\nVERDICT: ${v.verdict}`);
}

// --- the self-test ------------------------------------------------------------------------------

async function selfTest() {
    const fails = [];
    const T = (n, f) => {
        let ok = false;
        let note = "";
        try {
            ok = f() === true;
        } catch (e) {
            note = ` (threw: ${e.message})`;
        }
        console.log(`${ok ? "ok  " : "FAIL"} ${n}${note}`);
        if (!ok) fails.push(n);
    };

    // Fabricated rows. `A` is the raw A_all; at s 0.45 it is the value compared with t.
    const row = ({ scale = 0.45, target = "pinball-shipped", seed = 6, view = 0, prediction = 0, e = 0.2, A = 0.9, s = scale, kept = true, inliers = 12, read = 48 } = {}) => ({
        scale, target, seed, view, prediction, label: "identity",
        shipped: { ok: kept, loss: kept ? null : "poor-fit" },
        lifted: { ok: true, loss: null, inliers, rms: 0.3, s, sUsable: s !== null, e, eTarget: e / scale, cls: classOf(e, scale, false), clsSens: classOf(e, scale, true), cls92: null },
        signals: { Q: 0.5, C: 0.6, Ctarget: 0.3, Ms: s === null ? null : 0.01, Mt: s === null ? null : 1, Ain: 0.9, Aall: A, nIn: inliers, nInRead: inliers, nAttempted: 48, nAllRead: read, otherLevel: 0 },
    });
    const lost = (over = {}) => ({ ...row(over), shipped: { ok: false, loss: "too-few-patches" }, lifted: { ok: false, loss: "too-few-patches", inliers: null, rms: null, s: null, sUsable: false, e: null, eTarget: null, cls: null, clsSens: null, cls92: null }, signals: null });
    const prev = (x) => x - 2 ** -53; // the next double below, for x in [0.5, 1)

    // The rule at its edges.
    T("rule: a value exactly at t is kept, the next double below is refused", () => prev(T_POINT) < T_POINT && keepsRule(row({ A: T_POINT })) && !keepsRule(row({ A: prev(T_POINT) })));
    T("rule: a fit with no window read (A_all = -1) has no value and is refused", () => valueOf(row({ A: -1, read: 0 })) === null && !keepsRule(row({ A: -1, read: 0 })));
    T("rule: a fit with no usable s_fit has no value and is refused, whatever its A_all", () => valueOf(row({ s: null, A: 1 })) === null && !keepsRule(row({ s: null, A: 1 })) && valueOf(row({ s: null, A: 1 }), 0) === null);
    T("rule: the value is A_all / (0.45 / s_fit)^gamma: at s 0.225 and gamma -1, twice A_all", () => valueOf(row({ scale: 0.225, A: 0.3 }), -1) === 0.6 && valueOf(row({ A: 0.3 }), -1) === 0.3);
    T("rule: the threshold falls with the scale: 0.4 is refused at 0.45 and kept at 0.1", () => !keepsRule(row({ A: 0.4 })) && keepsRule(row({ scale: 0.1, A: 0.4 })));

    // The point procedure. Right fits at A = 1 and 0.5, large at 0.5 and 0.25 at half the scale: gamma -1 makes them 1 and 0.5.
    const R = (A, scale = 0.45) => row({ A, scale });
    const G = (A, scale = 0.45) => row({ A, scale, e: 8 });
    const halved = [R(1), G(0.5), R(0.5, 0.225), G(0.25, 0.225)];
    T("point: a toy set whose values halve with the scale gives gamma -1, (0.5, 1], t 0.75", () => {
        const p = pointOf(halved);
        return p.gamma === -1 && p.lo === 0.5 && p.hi === 1 && p.t === 0.75 && p.ties === 1;
    });
    T("point: a large fit at 0.10 in the primary reading only does not bound t; at 0.15 it does; in the sensitivity reading it does at 0.10", () => {
        const at = (extra) => intervalAt([R(1), G(0.5), extra], 0);
        return at(row({ scale: 0.1, e: 2, A: 0.9 })).lo === 0.5 && at(row({ scale: 0.15, e: 2, A: 0.9 })).lo === 0.9 && at(row({ scale: 0.1, e: 6, A: 0.9 })).lo === 0.9;
    });
    T("point: a small fit bounds nothing; a refused step neither", () => intervalAt([R(1), G(0.5), row({ e: 1, A: 0.99 }), lost()], 0).lo === 0.5);
    T("point: a right fit with no value leaves no interval, a tie neither, and then no point", () => !intervalAt([R(1), row({ A: -1, read: 0 })], 0).some && !intervalAt([R(0.5), G(0.5)], 0).some && pointOf([R(0.5), G(0.5)]) === null);
    T("point: of equal widths the smallest gamma is given, and the ties counted", () => {
        const p = pointOf([R(1), G(0.5)]);
        return p.gamma === -1.5 && p.ties === 151;
    });
    T("point: the grid runs from -1.50 to 0.00 by 0.01, -0.73 in it", () => POINT_GRID.length === 151 && POINT_GRID[0] === -1.5 && POINT_GRID[150] === 0 && POINT_GRID.includes(GAMMA));

    // The verdict. A whole passing set: every scale and target, five right and five large fits.
    const at045 = (v, scale) => v * Math.pow(S_SWEEP / scale, GAMMA); // the raw A_all of a value v
    const whole = [];
    for (const scale of SCALES) for (const target of TARGET_NAMES) for (let k = 0; k < 5; k++) whole.push(row({ scale, target, prediction: k, A: at045(0.95, scale) }), row({ scale, target, prediction: 10 + k, e: 8, A: at045(0.5, scale), kept: false }));
    const verdict = (rows) => verdictOf(rows, TARGET_NAMES);
    const plus = (...more) => [...whole, ...more];
    T("verdict: a clean set passes", () => verdict(whole).verdict === "PASS");
    T("verdict: condition 1, one right fit refused at any scale fails, its target and pooled", () => SCALES.every((scale) => {
        const v = verdict(plus(row({ scale, target: "alterra-m2", A: at045(0.7, scale) })));
        return v.verdict === "FAIL" && v.failed.join() === "1 alterra-m2,1 pooled";
    }));
    T("verdict: condition 2, a fit large in the sensitivity reading kept at 0.10 fails, though today keeps it too", () => {
        const v = verdict(plus(row({ scale: 0.1, e: 6, A: at045(0.9, 0.1), kept: true })));
        return v.verdict === "FAIL" && v.failed.join() === "2 pinball-shipped,2 pooled";
    });
    T("verdict: condition 3, a primary large fit kept at 0.15 fails; at 0.10 it is condition 4's", () => {
        const a = verdict(plus(row({ scale: 0.15, e: 2, A: at045(0.9, 0.15), kept: true })));
        const b = verdict(plus(row({ scale: 0.1, e: 2, A: at045(0.9, 0.1), kept: true })));
        return a.verdict === "FAIL" && a.failed.join() === "3 pinball-shipped,3 pooled" && b.verdict === "PASS";
    });
    T("verdict: condition 4, more kept than today at 0.10 fails; on one target alone it fails though pooled holds", () => {
        const kept = (target, k) => row({ scale: 0.1, target, e: 2, A: at045(0.9, 0.1), kept: k });
        const today = row({ scale: 0.1, target: "alterra-shipped", e: 2, A: at045(0.5, 0.1), kept: true });
        const one = verdict(plus(kept("pinball-m2", false)));
        const split = verdict(plus(kept("pinball-m2", false), today));
        return one.failed.join() === "4 pinball-m2,4 pooled" && split.verdict === "FAIL" && split.failed.join() === "4 pinball-m2";
    });
    T("verdict: the floor is each image's, pooled over its targets: nine right or nine large fits are NOT READABLE, named", () => {
        const drop = (target, scale, cls) => {
            const i = whole.findIndex((r) => r.target === target && r.scale === scale && r.lifted.cls === cls);
            return whole.filter((_, k) => k !== i);
        };
        const a = verdict(drop("alterra-m2", 0.2, "right"));
        const b = verdict(drop("pinball-shipped", 0.45, "large"));
        return a.verdict === "NOT READABLE" && a.missed.join() === "alterra at 0.2: 9 right, 10 large" && b.verdict === "NOT READABLE" && b.missed.join() === "pinball at 0.45: 10 right, 9 large";
    });
    T("verdict: the floor is missed where an image has no fit at all at a scale", () => verdict(whole.filter((r) => !(r.scale === 0.1 && r.target.startsWith("alterra")))).missed.join() === "alterra at 0.1: 0 right, 0 large");
    T("verdict: a failure stands before a missed floor", () => {
        const v = verdict([...whole.slice(1), row({ scale: 0.45, A: 0.5 })]);
        return v.verdict === "FAIL" && v.missed.length === 1;
    });

    // Reading 6.
    T("reading 6: the interval of t that meets the criterion, with condition 4's allowance", () => {
        const L = (A, kept) => row({ scale: 0.1, s: 0.45, e: 2, A, kept });
        const base = [R(0.95), G(0.5)];
        const one = criterionInterval([...base, L(0.9, true), L(0.8, false)]);
        const none = criterionInterval([...base, L(0.9, false), L(0.8, false)]);
        const two = criterionInterval([...base, L(0.9, true), L(0.8, true)]);
        return one.lo === 0.8 && one.hi === 0.95 && one.some && none.lo === 0.9 && two.lo === 0.5;
    });
    T("reading 6: every t in the interval meets the four conditions and no t outside does, on 200 random toy sets", () => {
        let n = 11;
        const rnd = () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648;
        return Array.from({ length: 200 }, () => {
            const rows = Array.from({ length: 14 }, () => row({ scale: rnd() < 0.5 ? 0.1 : 0.15, s: 0.45, e: [0.2, 0.2, 2, 6][Math.floor(rnd() * 4)], A: (40 + Math.floor(rnd() * 10) + (rnd() < 0.5 ? 10 : 0)) / 64, kept: rnd() < 0.5 }));
            const I = criterionInterval(rows);
            return Array.from({ length: 60 }, (_, k) => (30 + k) / 64 + 1 / 256).every((t) => conditionsOf(rows, t).every((c) => c.ok) === (I.some && t > I.lo && t <= I.hi));
        }).every(Boolean);
    });

    // The schema, completeness and the replay's comparison.
    T("schema: a whole row and a refused step pass, for each of the four targets", () => TARGET_NAMES.every((target) => rowRefusal(row({ target }), TARGET_NAMES) === null && rowRefusal(lost({ target }), TARGET_NAMES) === null));
    T("schema: lifted.eTarget missing, wrong by one bit, or null is refused", () => [undefined, null, prev(0.6), 0.2].every((x) => /eTarget/.test(rowRefusal({ ...row({ e: 0.27 }), lifted: { ...row({ e: 0.27 }).lifted, eTarget: x } }, TARGET_NAMES) ?? "")));
    T("schema: a target that is not the run's is refused, #300's names among them", () => /target/.test(rowRefusal(row({ target: "shipped" }), TARGET_NAMES) ?? "") && /target/.test(rowRefusal(row({ target: "toy-m2" }), TARGET_NAMES) ?? ""));
    T("schema: #300's clauses still act: a class that is not its error's, a missing signal", () => /cls/.test(rowRefusal({ ...row(), lifted: { ...row().lifted, cls: "large" } }, TARGET_NAMES) ?? "") && /Aall/.test(rowRefusal({ ...row(), signals: { ...row().signals, Aall: null } }, TARGET_NAMES) ?? ""));
    T("completeness: a whole set passes; a missing, a doubled, and an extra row (seed 5, view 2) are refused", () => {
        const d = { scales: [0.1, 0.45], targets: ["pinball-m2", "alterra-m2"], seeds: [6, 7], views: 2, predictions: 3 };
        const rows = [];
        for (const scale of d.scales) for (const target of d.targets) for (const seed of d.seeds) for (let view = 0; view < 2; view++) for (let prediction = 0; prediction < 3; prediction++) rows.push({ scale, target, seed, view, prediction });
        return rows.length === 48 && completeRefusal(d, rows) === null && /missing/.test(completeRefusal(d, rows.slice(1)) ?? "") && /twice/.test(completeRefusal(d, [...rows, rows[3]]) ?? "") && /extra/.test(completeRefusal(d, [...rows, { ...rows[0], seed: 5 }]) ?? "") && /extra/.test(completeRefusal(d, [...rows, { ...rows[0], view: 2 }]) ?? "");
    });
    T("replay: equal rows pass; one changed in a key, the shipped verdict, the fit by one bit, A_all by one bit, or missing, is refused", () => {
        const mine = [row({ A: 0.9 }), lost()];
        const copy = () => JSON.parse(JSON.stringify(mine));
        const bad = (f) => {
            const c = copy();
            f(c[0]);
            return replayRefusal(mine, c);
        };
        return replayRefusal(mine, copy()) === null && /key/.test(bad((r) => (r.seed = 1))) && /shipped/.test(bad((r) => (r.shipped.ok = false))) && /lifted/.test(bad((r) => (r.lifted.rms += 2 ** -54))) && /Aall/.test(bad((r) => (r.signals.Aall = prev(0.9)))) && /rows/.test(replayRefusal(mine, copy().slice(1)));
    });

    // The analysis on the fabricated set: every reading, for every group at every scale and over all.
    T("readings: each of the six is printed for every target, image and pooled, at every scale and over all, in both readings", () => [false, true].every((sens) => {
        const lines = readings(plus(lost()), TARGET_NAMES, sens);
        const groups = [...TARGET_NAMES, "pinball", "alterra", "pooled"];
        const section = (k) => {
            const a = lines.findIndex((l) => l.startsWith(`== ${k}.`));
            const b = lines.findIndex((l, i) => i > a && l.startsWith("== "));
            return a < 0 ? [] : lines.slice(a, b < 0 ? undefined : b);
        };
        const every = [1, 2, 3, 4, 5].every((k) => groups.every((g) => [...SCALES, "all"].every((s) => section(k).filter((l) => l.startsWith(`${s} ${g}: `)).length === 1)));
        return every && groups.every((g) => section(6).filter((l) => l.startsWith(`${g}: `)).length === 1) && !/NaN|undefined/.test(lines.join("\n"));
    }));
    T("readings: an error is listed with its key and its figures", () => {
        const text = readings(plus(row({ scale: 0.2, target: "alterra-m2", seed: 9, view: 1, prediction: 77, A: at045(0.7, 0.2) })), TARGET_NAMES, false).join("\n");
        return /right refused: scale 0\.2 alterra-m2 seed 9 view 1 prediction 77 \(identity\): e 0\.2 frame px, rms 0\.3, inliers 12, A_all 0\.387\d+, s_fit 0\.2, value 0\.7 against 0\.797/.test(text);
    });

    // The loop, its geometry and M2's steps, against the originals.
    const mods = await loadModules();
    const { sw, wf, tf, tt } = mods;
    const sameBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    T("M2's steps on the pinball fixture give pinballPatches(), field for field; its spacing 54 is the formula's, and 640 x 480 gives 52", () => {
        const a = m2Table(mods, sw.image, spacingOf(sw.image));
        const b = tt.pinballPatches();
        return spacingOf(sw.image) === 54 && spacingOf({ width: 640, height: 480 }) === 52 && a.count === b.count && a.patchSize === b.patchSize && ["pixels", "left", "top", "level"].every((k) => sameBytes(a[k], b[k]));
    });
    const pinball = { name: "pinball", image: sw.image, frame: FRAMES.pinball, targets: { m2: sw.target }, errorTarget: sw.target };
    const errors = sw.shippedSweepErrors();
    T("the geometry written for any image is the sweep's on pinball, bit for bit: views, start, error", () => {
        const H = VIEWS_294.map((v) => viewOf(wf, pinball, S_SWEEP, v));
        const same = (a, b) => a.length === b.length && Array.prototype.every.call(a, (x, i) => Object.is(x, b[i]));
        return H.every((h, v) => same(h, sw.VIEWS[v]) && errors.every((E) => same(aboutOf(wf, pinball, E, h), sw.about(E, h)) && Object.is(errorOf(wf, pinball, aboutOf(wf, pinball, E, h), h), sw.centreRms(sw.about(E, h), h))));
    });
    // The landscape path: the pinball fixture transposed to 640 x 512, on #294's views and seed 1.
    const { width: w0, height: h0, data: d0 } = sw.image;
    const turned = { width: h0, height: w0, data: new Uint8Array(d0.length) };
    for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) turned.data[x * h0 + y] = d0[y * w0 + x];
    const turnedTarget = tf.trackTarget(m2Table(mods, turned, spacingOf(turned)), tt.PINBALL_STEP);
    const landscape = { name: "pinball", image: turned, frame: FRAMES.alterra, targets: { "pinball-m2": turnedTarget }, errorTarget: turnedTarget };
    const seen = [];
    let rows = [];
    let thrown = null;
    try {
        rows = sweepRows(mods, { images: [landscape], views: VIEWS_294, scales: [S_SWEEP], seeds: [1], predictions: [0, 1, 20, 113, 125], onFrame: (f) => seen.push([f.width, f.height, f.data.length].join()) });
    } catch (e) {
        thrown = e;
    }
    T(`landscape: the frames are 360 x 270 and the rows whole${thrown ? ` (${thrown.message})` : ""}`, () => rows.length === 10 && seen.length === 2 && seen.every((x) => x === "360,270,97200") && rows.every((r) => rowRefusal(r, TARGET_NAMES) === null));
    T("landscape: at the identity prediction the fit is right on both views, kept by the rule and today's limit", () => rows.filter((r) => r.prediction === 0).length === 2 && rows.filter((r) => r.prediction === 0).every((r) => r.lifted.cls === "right" && r.shipped.ok && keepsRule(r)));
    T("landscape: the image's own centre lands at the frame's centre with scale 0.45; the portrait centre does not", () => {
        const H = viewOf(wf, landscape, S_SWEEP, VIEWS_294[1]);
        const near = (a, b) => Math.abs(a - b) < 1e-9;
        const ok = (c) => near(apparentScale(H, c[0], c[1]), S_SWEEP) && near(wf.project(H, c[0], c[1])[0], 179.5) && near(wf.project(H, c[0], c[1])[1], 134.5);
        return centreOf(turned).join() === "319.5,255.5" && ok(centreOf(turned)) && !ok(centreOf(sw.image));
    });
    T("landscape: the same target on a portrait descriptor (pinball's frame and pixels) is not right at the identity", () => {
        const wrong = { ...landscape, image: sw.image, frame: FRAMES.pinball };
        return sweepRows(mods, { images: [wrong], views: VIEWS_294.slice(0, 1), scales: [S_SWEEP], seeds: [1], predictions: [0] }).every((r) => r.lifted.cls !== "right");
    });

    // The guards of the counted run.
    T("the output folder must be inside the main checkout's _reports/", () => outsideReports(join(mainReports(), "x", "run")) === false && outsideReports(join(ROOT, "docs")) && outsideReports(mainReports()) && outsideReports(join(mainReports(), "..", "examples")));
    T("the second image is read from the history; another hash is refused", () => readAlterra().length === 668791 && throws(() => readAlterra("0".repeat(64)), /hashes to/));
    if (fails.length) {
        console.error(`self-test: ${fails.length} failed\n${fails.join("\n")}`);
        process.exit(1);
    }
    console.log("self-test: passed");
}
const throws = (f, re) => {
    try {
        f();
    } catch (e) {
        return re.test(e.message);
    }
    return false;
};

if (!isMainThread && workerData?.tool === SCRIPT_REL) await workerMain();
else if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const mode = process.argv[2];
    if (mode === "--self-test") await selfTest();
    else if (mode === "--replay") await replayMode();
    else if (mode === "--point") pointMode();
    else if (mode === "--targets") await targetsMode();
    else if (mode === "--out") await runMode();
    else if (mode === "--analyse") analyseMode();
    else fail("one of --self-test, --replay, --point, --targets, --out, --analyse");
}
