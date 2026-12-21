/*
 *  2026-12-21-313-stage1-coverage.mjs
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
 * #313, M16's Stage 1: a target's tracking patches chosen per cell of a grid (#89). Four arms, on
 * synthetic frames of six images, one of them held out, on full views and on views with part of the
 * target out of the frame. **It adopts nothing.** The registration and the results are the record's
 * (`2026-12-21-313-m16-stage1-coverage.md`).
 *
 *     T=docs/benchmarks/2026-12-21-313-stage1-coverage.mjs
 *     node --experimental-transform-types $T --self-test
 *     node --experimental-transform-types $T --replay <#306's rows.jsonl>
 *     node --experimental-transform-types $T --dev <dir>
 *     node --experimental-transform-types $T --out <dir>
 *     node --experimental-transform-types $T --time <dir>
 *     node --experimental-transform-types $T --analyse <dir>
 *
 * **The arms** (`tablesOf`): D, today's defaults; D64, the same rule with 64 patches; G0, one patch
 * per cell of a grid at most, from the candidate list; G, G0's picks filled up to 48 by today's
 * greedy walk. The candidate list is `selectPatches`' own, with no spacing (`candidateList`), and a
 * table made of some of its entries is those entries' rows, in the list's order (`subset`).
 *
 * **Every table is built once, in the main thread** (`describe`), and only the tables and the image
 * go to the workers: a candidate list at `f` = 1 holds about 580,000 windows.
 *
 * **One loop** (`sweepCell`) makes every row of `--replay`, `--dev` and `--out`, one image, scale and
 * kind of view (full or partial) at a time, in worker threads.
 *
 * **What stays unseen until the registration is committed** is refused by the code: `readImage`
 * refuses the held-out image (`lighthouse`), and `render` refuses views F and G and seeds 16 to 20.
 *
 * **Alterra's licence is not stated:** it is read from the history into a temporary folder, removed
 * at once, and nothing made from its pixels is written but numbers. Tables are passed to the workers
 * in memory, never written.
 *
 * `--out` and `--dev` write `rows.jsonl` (a header, then one row per step) and `run-summary.json`;
 * `--time` writes `timing.jsonl` and `time-summary.json`; `--analyse` writes `readings.txt` and
 * `verdict.txt`, all under the main checkout's `_reports/`.
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { registerHooks } from "node:module";
import { cpus, tmpdir } from "node:os";
import { dirname, join, relative, resolve, isAbsolute } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { predictionLabels } from "./2026-12-10-290-stage1-sweep.mjs";
import { TODAY } from "./2026-12-10-290-stage1-forms.mjs";
import { classOf, pct } from "./2026-12-11-294-sweep-scales.mjs";
import { SCALES14, cut, frameOf, gridError, gridPoints } from "./2026-12-20-306-stage1-levels.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DAY = "2026-12-21";
const SCRIPT_REL = `docs/benchmarks/${DAY}-313-stage1-coverage.mjs`;
const RECORD_REL = `docs/benchmarks/${DAY}-313-m16-stage1-coverage.md`;
const INPUTS = [
    "docs/benchmarks/2026-12-20-306-stage1-levels.mjs",
    "docs/benchmarks/2026-12-11-294-sweep-scales.mjs",
    "docs/benchmarks/2026-12-10-290-stage1-sweep.mjs",
    "docs/benchmarks/2026-12-10-290-stage1-forms.mjs",
    "packages/nft-tracker/ground-truth/tracking/track_frame_sweep.ts",
    "packages/nft-tracker/ground-truth/fixtures/warped_frames.ts",
    "packages/nft-tracker/src/tracking/track_frame.ts",
    "packages/nft-tracker/src/tracking/align_patch.ts",
    "packages/nft-tracker/src/tracking/frame_levels.ts",
    "packages/nft-tracker/src/tracking/frame_pyramid.ts",
    "packages/nft-tracker/src/tracking/robust_homography.ts",
    "packages/nft-tracker/src/tracking/select_patches.ts",
    "packages/nft-tracker/src/tracking/level_scale.ts",
    "packages/nft-tracker/src/tracker.ts",
    "packages/nft-tracker/bin/image.mjs",
];

const N_PREDICTIONS = 137;
const PATCH_SIZE = 16;
/** The patch budget of D, G0's grid and G. */
const BUDGET = 48;
/**
 * The views, by their name in the rows. A and B are #303's, for the self-test only; C and E are
 * #306's (its `VIEWS`, not exported); F and G are this Stage 1's counted ones.
 */
const VIEWS = {
    A: { deg: -10, perspective: [-0.0004, 0.0003], shift: [3.3, -2.7] },
    B: { deg: 25, perspective: [0.0002, 0.0006], shift: [-4.6, 1.8] },
    C: { deg: 18, perspective: [0.0005, -0.0002], shift: [2.6, 3.1] },
    E: { deg: -22, perspective: [-0.0003, -0.0005], shift: [-3.4, -2.3] },
    F: { deg: 14, perspective: [0.0004, 0.0004], shift: [-2.2, 3.6] },
    G: { deg: -17, perspective: [-0.0005, 0.0002], shift: [3.1, -1.7] },
};
/** What the counted run renders first: refused by `render` while the registration is not committed. */
const COUNTED_VIEWS = ["F", "G"];
const COUNTED_SEEDS = [16, 17, 18, 19, 20];
/** The visible fractions of a partial view, by their name in the rows. */
export const FRACTIONS = { "3/4": 3 / 4, "1/2": 1 / 2, "1/3": 1 / 3 };
/** The directions the target moves in, frame px: "left" moves it left, so its left part leaves the frame. */
export const DIRECTIONS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
/** The tolerance every partial frame's visible fraction is held to. */
const FRACTION_TOLERANCE = 0.002;
/** The images. `sha256` is the file's; a file with another is refused. */
const IMAGES = {
    pinball: { path: "packages/nft-tracker/ground-truth/fixtures/pinball-target-640.pgm", sha256: "1c82be7f22b00e04a9d878912955330e6f6a212f07da668f4ec7c94e760487e3", width: 512, height: 640 },
    alterra: { commit: "cdb130d0cdc62fdb0fd7b4e3efaf9724f37b1fa5", path: "trackables/Alterra_Ticket_1.jpg", sha256: "59e891a140418613f3c74b105c5cf1e227e111d55803f446862c1e6baff481db", width: 640, height: 480 },
    lake: { path: "examples/images/fusine-frozen-lake.jpg", sha256: "a47ace2d878b5a781462ea836fc058fa6047f8cbdde27fa2dca9eac485c9f5ac", width: 640, height: 480 },
    flowers: { path: "examples/images/bluebells-flower-bed.jpg", sha256: "f6147e485783185d5d2369eb6a934624c61b16befbcccaa73078a3aff540b7c6", width: 640, height: 480 },
    tower: { path: "examples/images/stone-bell-tower.jpg", sha256: "a08bac6d9f8e1a42d14e2c5a51388433b4372e512320791ccf5f102f0ecd8964", width: 480, height: 640 },
    lighthouse: { path: "examples/images/harbour-lighthouse.jpg", sha256: "45f4a75a9fd2ad5338d4c6b80ea9b8710d01cc36c2dffd43a404c10e1b583feb", width: 480, height: 640 },
};
export const IMAGE_NAMES = Object.keys(IMAGES);
export const HELD_OUT = "lighthouse";
const MAX_SIDE = 640;
const TMP_PREFIX = "webarkit-313-";
/**
 * D's tables, `[patches, tableSha]`: pinball's, Alterra's and the lake's from #306's tool
 * (`EXPECTED_TABLES`, not exported), the flower bed's from #306's `readings.txt` (its results).
 */
const EXPECTED_D = {
    pinball: [48, "7dd323212455f592e2e84766dfce7d38906718fb0d21982245acd5ec25ec0c42"],
    alterra: [48, "07984ad4585744e84c8b3efc09636c66e3e4b79c5f58077fe37ef5f98d9868d1"],
    lake: [39, "4173b53de97e9a038edac9908dd9904257977b6a646885d146606fce1f16d543"],
    flowers: [48, "2f7888d5a1e638623c4569f89b0ee3d2d589601e966e756b0fcc428089cf6493"],
};
/** SHA-256 of #306's counted `rows.jsonl` without its header line (its record). */
const ROWS306_SHA = "fc78a7849b8b130d2bc8c9f1049235d40beceac21d6b55961691d1f6c548e4e0";

/** The closed sets G0's and G's options are fixed from: `f`, and `c` as a fraction of `sp48`. */
export const FLOORS = [25, 5, 1];
export const SPACINGS = [0, 0.5, 1];
/**
 * G0's and G's options, fixed in Part 1 by `chooseOptions` on the development run, `[f, c / sp48]`.
 * `--dev` derives them again by the rule and stops if they differ; `--out` refuses to run without them.
 */
// On the development run of 2026-12-21 every pair failed condition 1, 2 or 3 against D on some image, so both
// enter with the rule's default, f = 25 and c = sp48 (dev.txt, "The choice").
export const CHOSEN = { G0: [25, 1], G: [25, 1] };

/** An arm's name: D, D64, G0 and G, and in `--dev` G0 and G at each pair, as `G0/25/0.5`. */
const pairName = (kind, f, c) => `${kind}/${f}/${c}`;
export const DEV_ARMS = ["D", "D64", ...["G0", "G"].flatMap((k) => FLOORS.flatMap((f) => SPACINGS.map((c) => pairName(k, f, c))))];
export const COUNTED_ARMS = ["D", "D64", "G0", "G"];
/** What an arm's table is: `{ kind, f, c }` for G0 and G (`c` as a fraction of `sp48`), `{ kind }` for D and D64; null for no arm. */
export function armSpec(arm, chosen = CHOSEN) {
    if (arm === "D" || arm === "D64") return { kind: arm };
    if (arm === "G0" || arm === "G") return chosen[arm] ? { kind: arm, f: chosen[arm][0], c: chosen[arm][1] } : null;
    const m = /^(G0|G)\/(\d+)\/([\d.]+)$/.exec(String(arm));
    if (!m || !FLOORS.includes(Number(m[2])) || !SPACINGS.includes(Number(m[3])) || arm !== pairName(m[1], Number(m[2]), Number(m[3]))) return null;
    return { kind: m[1], f: Number(m[2]), c: Number(m[3]) };
}

/** Each run. A plan's full and partial parts: their scales, views and seeds. */
export const PLANS = {
    replay: { images: ["pinball", "alterra", "lake", "flowers"], arms: ["D"], full: { scales: SCALES14, views: ["C", "E"], seeds: [11, 12, 13, 14, 15] }, partial: null },
    dev: {
        images: ["pinball", "alterra", "lake", "flowers", "tower"],
        arms: DEV_ARMS,
        full: { scales: [0.1, 0.2, 0.305, 0.45, 0.6, 1], views: ["C", "E"], seeds: [11] },
        partial: { scales: [0.45, 0.8], fractions: Object.keys(FRACTIONS), directions: Object.keys(DIRECTIONS), views: ["C", "E"], seeds: [11] },
    },
    counted: {
        images: IMAGE_NAMES,
        arms: COUNTED_ARMS,
        full: { scales: SCALES14, views: COUNTED_VIEWS, seeds: COUNTED_SEEDS },
        partial: { scales: [0.3, 0.45, 0.6, 0.8, 1], fractions: Object.keys(FRACTIONS), directions: Object.keys(DIRECTIONS), views: COUNTED_VIEWS, seeds: [16, 17] },
        timeSeed: 16,
    },
};
/** The steps of one arm on one image in a plan: full, partial, both. */
export function stepsOf(plan) {
    const full = plan.full ? plan.full.scales.length * plan.full.views.length * plan.full.seeds.length * N_PREDICTIONS : 0;
    const p = plan.partial;
    const partial = p ? p.scales.length * p.fractions.length * p.directions.length * p.views.length * p.seeds.length * N_PREDICTIONS : 0;
    return { full, partial, both: full + partial, all: (full + partial) * plan.arms.length * plan.images.length };
}
/** Every scale a row may have. */
const ALL_SCALES = [...new Set([...SCALES14, ...PLANS.dev.partial.scales, ...PLANS.counted.partial.scales])].sort((a, b) => a - b);
/** Worker threads, one image, scale and kind each. */
const THREADS = 6;

function fail(why) {
    console.error(`313-stage1-coverage: ${why}`);
    process.exit(1);
}
const git = (...a) => execFileSync("git", a, { cwd: ROOT, maxBuffer: 1 << 28 }).toString().trim();
const shaOf = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sha = (abs) => shaOf(readFileSync(abs));
const sumOf = (v) => v.reduce((s, x) => s + x, 0);

/** #303's `loadModules` (`2026-12-18-303-stage1b-aall.mjs`, not exported), as #306's tool copies it. */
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
    const mods = {
        sw: await load("packages/nft-tracker/ground-truth/tracking/track_frame_sweep.ts"),
        tf: await load("packages/nft-tracker/src/tracking/track_frame.ts"),
        idx: await load("packages/nft-tracker/src/index.ts"),
        wf: await load("packages/nft-tracker/ground-truth/fixtures/warped_frames.ts"),
        im: await load("packages/nft-tracker/bin/image.mjs"),
    };
    if (mods.sw.SHIPPED_OPTIONS.maxFitRms !== TODAY) throw new Error(`SHIPPED_OPTIONS.maxFitRms is ${mods.sw.SHIPPED_OPTIONS.maxFitRms}, not ${TODAY}`);
    return mods;
}
/** #303's `tableSha` (not exported; #306's tool copies it): SHA-256 of the scale step and the patch table, scores apart. */
export function tableSha({ patches: p, scaleStep }) {
    const u16 = (a) => Buffer.from(Array.from(a).flatMap((x) => [x & 255, x >> 8]));
    return shaOf(Buffer.concat([Buffer.from(JSON.stringify([p.count, p.patchSize, scaleStep])), u16(p.left), u16(p.top), Buffer.from(p.level), Buffer.from(p.pixels)]));
}
/** The main checkout's `_reports/` (#303's `mainReports` and `outsideReports`, not exported; #306's tool copies them). */
const mainReports = () => join(dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir")), "_reports");
const outsideReports = (dir) => {
    const rel = relative(mainReports(), resolve(dir));
    return rel === "" || rel.startsWith("..") || isAbsolute(rel);
};

// --- the images ---------------------------------------------------------------------------------

/** Whether the registration is committed at `HEAD`. */
const registrationCommitted = () => git("ls-tree", "HEAD", "--", RECORD_REL) !== "";
/** Why an image may not be decoded yet, or null. */
export function heldOutRefusal(name, registered = registrationCommitted) {
    return name === HELD_OUT && !registered() ? `${name} is held out: ${RECORD_REL} is not committed` : null;
}
/** An image file's bytes, from the tree or the history. Nothing is decoded. */
const bytesOf = (name) => {
    const I = IMAGES[name];
    return I.commit ? execFileSync("git", ["cat-file", "blob", `${I.commit}:${I.path}`], { cwd: ROOT, maxBuffer: 1 << 28 }) : readFileSync(join(ROOT, I.path));
};
/** Why an image file's SHA-256 is not the registered one, or null. Reads bytes and decodes nothing, so it reads the held-out image too. */
export function hashRefusal(name, sha256 = IMAGES[name].sha256) {
    const got = shaOf(bytesOf(name));
    return got === sha256 ? null : `${IMAGES[name].path}: SHA-256 ${got}, not ${sha256}`;
}
/** #306's `readImage` (not exported), on this tool's images: the hold-out first, then the hash, then the decode, then the size. */
function readImage(mods, name, { registered = registrationCommitted, sha256 = IMAGES[name].sha256 } = {}) {
    const held = heldOutRefusal(name, registered);
    if (held) throw new Error(held);
    const I = IMAGES[name];
    const bytes = bytesOf(name);
    if (shaOf(bytes) !== sha256) throw new Error(`${I.path}: SHA-256 ${shaOf(bytes)}, not ${sha256}`);
    let image;
    if (name === "pinball") image = mods.sw.image;
    else if (!I.commit) image = mods.im.grayFromJpegFile(join(ROOT, I.path), MAX_SIDE);
    else {
        const dir = mkdtempSync(join(tmpdir(), `${TMP_PREFIX}${process.pid}-`));
        try {
            writeFileSync(join(dir, "image.jpg"), bytes);
            image = mods.im.grayFromJpegFile(join(dir, "image.jpg"), MAX_SIDE);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    }
    if (image.width !== I.width || image.height !== I.height) throw new Error(`${name} is ${image.width}x${image.height}, not ${I.width}x${I.height}`);
    return image;
}

// --- the grid, the walks and the tables (pure) --------------------------------------------------
/** The grid over a W x H target: `gx = round(sqrt(48 W / H))` columns, `gy = round(48 / gx)` rows. */
export function gridOf(W, H) {
    const gx = Math.round(Math.sqrt((BUDGET * W) / H));
    return { gx, gy: Math.round(BUDGET / gx) };
}
/** The cell of a level-0 centre: equal cells over [0, W) x [0, H), row by row, clamped to the last row and column. */
export function cellOf(x, y, W, H, { gx, gy }) {
    const col = Math.min(gx - 1, Math.max(0, Math.floor(x / (W / gx))));
    const row = Math.min(gy - 1, Math.max(0, Math.floor(y / (H / gy))));
    return row * gx + col;
}
/** Today's spacing for a budget `n`: `Math.round(0.75 * Math.sqrt(W * H / n))`. */
export const spacingOf = ({ width, height }, n) => Math.round(0.75 * Math.sqrt((width * height) / n));
/** Whether a centre is at least `c` from every pick: `d^2 >= c^2`, as `selectPatches`' spacing grid compares. */
function clearOf(centres, picks, i, c) {
    if (c === 0) return true;
    const x = centres[2 * i];
    const y = centres[2 * i + 1];
    const c2 = c * c;
    for (const j of picks) {
        const dx = x - centres[2 * j];
        const dy = y - centres[2 * j + 1];
        if (dx * dx + dy * dy < c2) return false;
    }
    return true;
}
/** Today's greedy walk over a candidate list: in its order, take a candidate at least `spacing` from every pick, up to `n`. */
export function greedyWalk(centres, n, spacing) {
    const picks = [];
    for (let i = 0; i < centres.length / 2 && picks.length < n; i++) if (clearOf(centres, picks, i, spacing)) picks.push(i);
    return picks;
}
/** G0: one walk over the list; take a candidate if its cell has no pick yet and it is at least `c` from every pick. */
export function g0Walk(centres, W, H, grid, c) {
    const taken = new Set();
    const picks = [];
    for (let i = 0; i < centres.length / 2; i++) {
        const cell = cellOf(centres[2 * i], centres[2 * i + 1], W, H, grid);
        if (taken.has(cell) || !clearOf(centres, picks, i, c)) continue;
        taken.add(cell);
        picks.push(i);
    }
    return picks;
}
/** G: G0's picks, then a second walk from the list's start: a candidate not taken and at least `spacing` from every patch taken so far, until `n`. */
export function gFill(centres, picks, n, spacing) {
    const out = [...picks];
    const taken = new Set(picks);
    for (let i = 0; i < centres.length / 2 && out.length < n; i++) if (!taken.has(i) && clearOf(centres, out, i, spacing)) {
        out.push(i);
        taken.add(i);
    }
    return out;
}
/** The cells of the grid that hold no centre. `centres` are `[x, y]` pairs. */
export function emptyCells(centres, W, H) {
    const g = gridOf(W, H);
    return g.gx * g.gy - new Set(centres.map(([x, y]) => cellOf(x, y, W, H, g))).size;
}
/**
 * The farthest point of the target from a patch centre: the largest, over [0, W] x [0, H], of the
 * distance to the nearest centre. It is reached at a corner, where a perpendicular bisector of two
 * centres meets an edge, or at a circumcentre of three inside the rectangle, so those are the only
 * points tried: exact, not sampled.
 */
export function farthestPoint(centres, W, H) {
    const P = centres;
    const near2 = (x, y) => {
        let m = Infinity;
        for (const [a, b] of P) m = Math.min(m, (x - a) ** 2 + (y - b) ** 2);
        return m;
    };
    const inside = (x, y) => x >= -1e-9 && x <= W + 1e-9 && y >= -1e-9 && y <= H + 1e-9;
    let best = 0;
    const tryAt = (x, y) => {
        if (Number.isFinite(x) && Number.isFinite(y) && inside(x, y)) best = Math.max(best, near2(Math.min(W, Math.max(0, x)), Math.min(H, Math.max(0, y))));
    };
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) tryAt(x, y);
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        // The bisector: points with 2 (b - a) . p = |b|^2 - |a|^2.
        const [ax, ay] = P[i];
        const [bx, by] = P[j];
        const u = 2 * (bx - ax);
        const v = 2 * (by - ay);
        const w = bx * bx + by * by - ax * ax - ay * ay;
        if (v !== 0) for (const x of [0, W]) tryAt(x, (w - u * x) / v);
        if (u !== 0) for (const y of [0, H]) tryAt((w - v * y) / u, y);
        for (let k = j + 1; k < P.length; k++) {
            const [cx, cy] = P[k];
            const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
            if (d === 0) continue;
            const a2 = ax * ax + ay * ay;
            const b2 = bx * bx + by * by;
            const c2 = cx * cx + cy * cy;
            tryAt((a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d);
        }
    }
    return Math.sqrt(best);
}

// --- the tables ---------------------------------------------------------------------------------

/** The windows of the pyramid's levels: every 16 x 16 window at every position of every level. */
const windowsOf = (levels) => sumOf(levels.map((l) => Math.max(0, l.width - PATCH_SIZE + 1) * Math.max(0, l.height - PATCH_SIZE + 1)));
/**
 * The candidate list at floor `f`: `selectPatches` itself, levels 0 to 2, `minScore` `f`, no spacing,
 * `maxPatches` the windows' number, so that it keeps every window scoring `f` or more in its own
 * order. With each entry's level-0 centre, by `levelScale` as `selectPatches` computes it. `patches`
 * is null when fewer than 4 windows score `f`.
 */
export function candidateList({ idx }, image, f) {
    const built = idx.buildFramePyramid(image, { levels: 3, scaleStep: idx.DEFAULT_SCALE_STEP });
    if (!built.ok) throw new Error(`buildFramePyramid: ${built.reason}`);
    const windows = windowsOf(built.pyramid.levels);
    const r = idx.selectPatches(built.pyramid, { patchSize: PATCH_SIZE, maxPatches: windows, minScore: f, minSpacing: 0 });
    if (!r.ok) {
        if (r.reason === "too-few-patches") return { f, windows, patches: null, centres: new Float64Array(0) };
        throw new Error(`selectPatches: ${r.reason}`);
    }
    const p = r.patches;
    const off = (PATCH_SIZE - 1) / 2;
    const centres = new Float64Array(2 * p.count);
    for (let i = 0; i < p.count; i++) {
        const s = idx.levelScale(idx.DEFAULT_SCALE_STEP, p.level[i]);
        centres[2 * i] = (p.left[i] + off) / s;
        centres[2 * i + 1] = (p.top[i] + off) / s;
    }
    return { f, windows, patches: p, centres };
}
/** Some entries of a candidate list as a table: their rows, in the list's order. Null for fewer than 4. */
export function subset(p, indices) {
    const ix = [...indices].sort((a, b) => a - b);
    if (ix.length < 4) return null;
    const n = PATCH_SIZE * PATCH_SIZE;
    const pixels = new Uint8Array(ix.length * n);
    ix.forEach((i, q) => pixels.set(p.pixels.subarray(i * n, (i + 1) * n), q * n));
    return {
        patchSize: p.patchSize,
        count: ix.length,
        score: Float32Array.from(ix, (i) => p.score[i]),
        left: Uint16Array.from(ix, (i) => p.left[i]),
        top: Uint16Array.from(ix, (i) => p.top[i]),
        level: Uint8Array.from(ix, (i) => p.level[i]),
        pixels,
    };
}
/** The centres of a table, level-0 px, as `candidateList` computes them. */
function centresOf({ idx }, p) {
    const off = (PATCH_SIZE - 1) / 2;
    return Array.from({ length: p.count }, (_, i) => {
        const s = idx.levelScale(idx.DEFAULT_SCALE_STEP, p.level[i]);
        return [(p.left[i] + off) / s, (p.top[i] + off) / s];
    });
}
/** What a table is, as facts: patches, levels, `tableSha`, empty cells of the grid and the farthest point, px and in `sp48`. */
function factOf(mods, image, p) {
    if (!p) return null;
    const levels = {};
    for (const l of p.level) levels[l] = (levels[l] ?? 0) + 1;
    const centres = centresOf(mods, p);
    const far = farthestPoint(centres, image.width, image.height);
    const sp48 = spacingOf(image, BUDGET);
    return { patches: p.count, levels, sha: tableSha({ patches: p, scaleStep: mods.idx.DEFAULT_SCALE_STEP }), emptyCells: emptyCells(centres, image.width, image.height), farthestPx: far, farthestSp48: far / sp48 };
}
/**
 * An image's tables for `arms`, and the fatal checks on them: today's greedy walk with `sp48` over
 * the `f` = 25 list gives D's table, and with D64's budget and spacing D64's; D's table is #306's
 * where #306 has one. Returns the tables, their facts and the candidate lists' facts.
 */
export function tablesOf(mods, name, image, arms, chosen = CHOSEN) {
    const step = mods.idx.DEFAULT_SCALE_STEP;
    const key = (p) => tableSha({ patches: p, scaleStep: step });
    const D = cut(mods, image, BUDGET, 0, 2, 25);
    if (!D) throw new Error(`${name}: D's table is refused: the image cannot be read`);
    const D64 = cut(mods, image, 64, 0, 2, 25);
    const want = EXPECTED_D[name];
    if (want && (D.count !== want[0] || key(D) !== want[1])) throw new Error(`${name}: D's table is ${D.count} patches, ${key(D)}, not #306's ${want[0]}, ${want[1]}`);
    const W = image.width;
    const H = image.height;
    const g = gridOf(W, H);
    const sp48 = spacingOf(image, BUDGET);
    const specs = arms.map((arm) => [arm, armSpec(arm, chosen)]);
    if (specs.some(([, s]) => !s)) throw new Error(`an arm with no table rule: ${specs.filter(([, s]) => !s).map(([a]) => a).join()}`);
    const floors = [...new Set([25, ...specs.filter(([, s]) => s.f !== undefined).map(([, s]) => s.f)])];
    const tables = {};
    const lists = {};
    for (const f of floors) {
        const L = candidateList(mods, image, f);
        const cells = new Set();
        for (let i = 0; i < L.centres.length / 2; i++) cells.add(cellOf(L.centres[2 * i], L.centres[2 * i + 1], W, H, g));
        lists[f] = { windows: L.windows, candidates: L.patches?.count ?? 0, cells: cells.size };
        if (f === 25) {
            if (!L.patches) throw new Error(`${name}: no candidate list at f = 25, though D has a table`);
            const d = subset(L.patches, greedyWalk(L.centres, BUDGET, sp48));
            const d64 = subset(L.patches, greedyWalk(L.centres, 64, spacingOf(image, 64)));
            if (key(d) !== key(D)) throw new Error(`${name}: the greedy walk over the candidate list is not selectPatches' D table`);
            if (key(d64) !== key(D64)) throw new Error(`${name}: the greedy walk over the candidate list is not selectPatches' D64 table`);
        }
        for (const [arm, s] of specs) {
            if (s.f !== f) continue;
            if (!L.patches) {
                tables[arm] = null;
                continue;
            }
            const picks = g0Walk(L.centres, W, H, g, s.c * sp48);
            tables[arm] = subset(L.patches, s.kind === "G0" ? picks : gFill(L.centres, picks, BUDGET, sp48));
        }
    }
    for (const [arm, s] of specs) if (s.kind === "D") tables[arm] = D;
    else if (s.kind === "D64") tables[arm] = D64;
    const facts = Object.fromEntries(arms.map((arm) => [arm, factOf(mods, image, tables[arm])]));
    return { tables, facts, lists, sp48, grid: g };
}
/** An image with its tables, for the workers: the grey image and the tables, nothing else. */
function describe(mods, name, arms, { registered } = {}) {
    const image = readImage(mods, name, registered ? { registered } : {});
    const t = tablesOf(mods, name, image, arms);
    return { name, image: { width: image.width, height: image.height, data: image.data }, tables: t.tables, facts: t.facts, lists: t.lists, sp48: t.sp48, grid: t.grid };
}

// --- the frames, the views and the error --------------------------------------------------------

/** An image's own centre, target level-0 px. */
const centreOf = (image) => [(image.width - 1) / 2, (image.height - 1) / 2];
/** A view's homography at a scale, its shift moved by `extra` frame px (#306's `viewOf`, not exported, with `extra`). */
export const viewOf = (wf, image, scale, v, extra = [0, 0]) =>
    wf.view({ target: image, frame: frameOf(image, scale), scale, angle: (v.deg * Math.PI) / 180, perspective: v.perspective, shift: [v.shift[0] + extra[0], v.shift[1] + extra[1]] });
/** #303's `aboutOf` (not exported; #306's tool copies it): `E` applied in the frame about the image centre's place under `H`. */
function aboutOf(wf, image, E, H) {
    const [cx, cy] = wf.project(H, ...centreOf(image));
    return wf.mat3Mul(wf.mat3Mul(wf.translation(cx, cy), wf.mat3Mul(E, wf.translation(-cx, -cy))), H);
}
/** Why a frame may not be rendered yet, or null: the counted views and seeds wait for the registration. */
export function renderRefusal(view, seed, registered = registrationCommitted) {
    return (COUNTED_VIEWS.includes(view) || COUNTED_SEEDS.includes(seed)) && !registered() ? `view ${view}, seed ${seed} is a counted frame: ${RECORD_REL} is not committed` : null;
}
/** The one function that renders a frame. */
function render({ sw, wf }, image, H, scale, seed, view, registered = registrationCommitted) {
    const why = renderRefusal(view, seed, registered);
    if (why) throw new Error(why);
    return wf.renderWarp(image, H, { ...sw.RENDER, ...frameOf(image, scale), seed });
}
/** A polygon's area, by the shoelace formula, either orientation. */
export function polygonArea(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
        const [x1, y1] = poly[i];
        const [x2, y2] = poly[(i + 1) % poly.length];
        s += x1 * y2 - x2 * y1;
    }
    return Math.abs(s) / 2;
}
/** The area of a convex polygon inside [0, fw] x [0, fh]: Sutherland-Hodgman clipping against the four edges, then the shoelace. */
export function clippedArea(poly, fw, fh) {
    const edges = [
        (p) => p[0], // x >= 0
        (p) => fw - p[0], // x <= fw
        (p) => p[1], // y >= 0
        (p) => fh - p[1], // y <= fh
    ];
    let out = poly;
    for (const f of edges) {
        const input = out;
        out = [];
        for (let i = 0; i < input.length; i++) {
            const a = input[i];
            const b = input[(i + 1) % input.length];
            const fa = f(a);
            const fb = f(b);
            if (fa >= 0) out.push(a);
            if ((fa >= 0) !== (fb >= 0)) {
                const t = fa / (fa - fb);
                out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
            }
        }
        if (!out.length) return 0;
    }
    return polygonArea(out);
}
/** The true target quadrilateral in the frame: the corners of the target's pixel cells, (-0.5, -0.5) to (W - 0.5, H - 0.5), as `warped_frames.ts` renders it, under `H`. */
export const quadOf = (wf, H, { width, height }) => [[-0.5, -0.5], [width - 0.5, -0.5], [width - 0.5, height - 0.5], [-0.5, height - 0.5]].map(([x, y]) => wf.project(H, x, y));
/** The share of the true target quadrilateral's area inside [0, frame width] x [0, frame height]. */
export function visibleFraction(wf, H, image, frame) {
    const q = quadOf(wf, H, image);
    return clippedArea(q, frame.width, frame.height) / polygonArea(q);
}
/**
 * The offset along a direction at which the visible fraction `f(t)` meets `target`, by bisection.
 * `f(0)` must be at least the target (else it is refused); the bracket is found by doubling `t` from
 * 1 until `f(t)` is below the target, and then halved 200 times or to the last bit.
 */
export function partialOffset(f, target) {
    if (!(f(0) >= target)) throw new Error(`the visible fraction starts at ${f(0)}, below ${target}`);
    let lo = 0;
    let hi = 1;
    while (!(f(hi) < target)) {
        lo = hi;
        hi *= 2;
        if (hi > 2 ** 20) throw new Error(`the visible fraction does not fall below ${target}`);
    }
    for (let k = 0; k < 200 && hi - lo > 0; k++) {
        const mid = (lo + hi) / 2;
        if (mid === lo || mid === hi) break;
        if (f(mid) >= target) lo = mid;
        else hi = mid;
    }
    return Math.abs(f(lo) - target) <= Math.abs(f(hi) - target) ? lo : hi;
}
/** The grid points whose true position lies inside [0, frame width] x [0, frame height]. */
export function inViewPoints(wf, image, H, frame) {
    return gridPoints(image).filter(([x, y]) => {
        const [u, v] = wf.project(H, x, y);
        return u >= 0 && u <= frame.width && v >= 0 && v <= frame.height;
    });
}
/** The in-view error: RMS, frame px, between where `A` and `B` put the given points. */
export function inViewError(wf, points, A, B) {
    let s = 0;
    for (const [x, y] of points) {
        const [ax, ay] = wf.project(A, x, y);
        const [bx, by] = wf.project(B, x, y);
        s += (ax - bx) ** 2 + (ay - by) ** 2;
    }
    return Math.sqrt(s / points.length);
}
/** A partial view's homography: the view with its extra offset, and the fraction it reaches. */
export function partialView(wf, image, scale, v, fraction, direction) {
    const frame = frameOf(image, scale);
    const [dx, dy] = DIRECTIONS[direction];
    const at = (t) => viewOf(wf, image, scale, v, [t * dx, t * dy]);
    const t = partialOffset((s) => visibleFraction(wf, at(s), image, frame), FRACTIONS[fraction]);
    const H = at(t);
    const visible = visibleFraction(wf, H, image, frame);
    if (!(Math.abs(visible - FRACTIONS[fraction]) <= FRACTION_TOLERANCE)) throw new Error(`a partial frame at ${visible}, not ${fraction} within ${FRACTION_TOLERANCE}`);
    return { H, offset: t, visible, frame };
}

// --- the loop -----------------------------------------------------------------------------------

const LABELS = predictionLabels();
/** One step of an arm: `trackFrame`'s result, or null where the arm has no table. */
const stepOf = ({ tf, sw }, target, frame, start) => (target ? tf.trackFrame(frame, target, null, start, sw.SHIPPED_OPTIONS, null) : null);
/** The frames of one image, scale and kind: full or partial, in the plan's order (seed, view, fraction, direction). */
function framesOf(mods, d, scale, kind, part, registered) {
    const { wf } = mods;
    const out = [];
    for (const seed of part.seeds) for (const view of part.views) {
        if (kind === "full") {
            const H = viewOf(wf, d.image, scale, VIEWS[view]);
            out.push({ seed, view, fraction: null, direction: null, H, visible: null, frame: render(mods, d.image, H, scale, seed, view, registered) });
            continue;
        }
        for (const fraction of part.fractions) for (const direction of part.directions) {
            const p = partialView(wf, d.image, scale, VIEWS[view], fraction, direction);
            out.push({ seed, view, fraction, direction, H: p.H, visible: p.visible, inView: inViewPoints(wf, d.image, p.H, p.frame), frame: render(mods, d.image, p.H, scale, seed, view, registered) });
        }
    }
    return out;
}
/**
 * The loop, one image `d` (`{ name, image, tables }`), one scale and one kind: arm, seed, view,
 * fraction, direction, prediction, in that order, one row each.
 */
export function sweepCell(mods, { d, scale, kind, part, arms, predictions = null, registered = registrationCommitted }) {
    const { sw, wf, tf, idx } = mods;
    const errors = sw.shippedSweepErrors();
    if (errors.length !== N_PREDICTIONS || LABELS.length !== N_PREDICTIONS) throw new Error(`${errors.length} predictions, ${LABELS.length} labels`);
    const targets = Object.fromEntries(arms.map((arm) => [arm, d.tables[arm] ? tf.trackTarget(d.tables[arm], idx.DEFAULT_SCALE_STEP) : null]));
    const frames = framesOf(mods, d, scale, kind, part, registered);
    const rows = [];
    for (const arm of arms) for (const x of frames) for (const k of predictions ?? errors.keys()) {
        const r = stepOf(mods, targets[arm], x.frame, aboutOf(wf, d.image, errors[k], x.H));
        const ok = r !== null && r.ok;
        const e = ok ? gridError(wf, d.image, r.H, x.H) : null;
        if (ok && !Number.isFinite(e)) throw new Error(`scale ${scale} ${d.name} ${arm} seed ${x.seed} view ${x.view} prediction ${k}: error ${e}`);
        const s = r?.stats;
        const partial = kind === "partial";
        rows.push({
            scale,
            image: d.name,
            arm,
            seed: x.seed,
            view: x.view,
            fraction: x.fraction,
            direction: x.direction,
            visible: x.visible,
            prediction: k,
            label: LABELS[k],
            ok,
            loss: r === null ? "no-table" : ok ? null : r.loss,
            e,
            eTarget: ok ? e / scale : null,
            cls: ok ? classOf(e, scale, false) : null,
            clsSens: ok ? classOf(e, scale, true) : null,
            eIn: partial && ok && x.inView.length ? inViewError(wf, x.inView, r.H, x.H) : null,
            inView: partial ? x.inView.length : null,
            rms: s?.rmsError ?? null,
            inliers: s?.inliers ?? 0,
            observed: s?.observed ?? 0,
            unconverged: s?.unconverged ?? 0,
            lost: s?.lost ?? 0,
            rejected: s?.rejected ?? 0,
            culled: s?.culled ?? 0,
            failed: s?.failed ?? 0,
        });
    }
    return rows;
}

// --- the rows' checks ---------------------------------------------------------------------------
const KEYS = ["scale", "image", "arm", "seed", "view", "fraction", "direction", "visible", "prediction", "label", "ok", "loss", "e", "eTarget", "cls", "clsSens", "eIn", "inView", "rms", "inliers", "observed", "unconverged", "lost", "rejected", "culled", "failed"];
const TIME_KEYS = ["scale", "image", "arm", "view", "prediction", "ms", "ok"];
const LOSSES = ["too-few-patches", "fit-failed", "too-many-outliers", "poor-fit", "no-table"];
const ARM_NAMES = new Set([...DEV_ARMS, ...COUNTED_ARMS]);
const isCount = (x) => Number.isInteger(x) && x >= 0;
/** A row's key: scale, image, arm, seed, view, and on a partial row its fraction and direction, and the prediction. */
export const keyText = (r) => `scale ${r.scale} ${r.image} ${r.arm} seed ${r.seed} view ${r.view}${r.fraction === null || r.fraction === undefined ? "" : ` ${r.fraction} ${r.direction}`} prediction ${r.prediction}`;
/** What a row of either file says wrong of where it belongs, or null. */
function placeRefusal(r, keys) {
    if (Object.keys(r).join() !== keys.join()) return `keys ${Object.keys(r).join()}`;
    if (!ALL_SCALES.includes(r.scale)) return `scale ${r.scale}`;
    if (!IMAGE_NAMES.includes(r.image)) return `image ${r.image}`;
    if (!ARM_NAMES.has(r.arm)) return `arm ${r.arm}`;
    if (!Object.hasOwn(VIEWS, r.view)) return `view ${r.view}`;
    if (!(isCount(r.prediction) && r.prediction < N_PREDICTIONS)) return `prediction ${r.prediction}`;
    if (typeof r.ok !== "boolean") return `ok ${r.ok}`;
    return null;
}
/** Why a row cannot enter the readings, or null. `patchesOf(image, arm)` is the table's count, 0 where there is none. */
export function rowRefusal(r, patchesOf) {
    const why = placeRefusal(r, KEYS);
    if (why) return why;
    if (!isCount(r.seed)) return `seed ${r.seed}`;
    if (r.label !== LABELS[r.prediction]) return `label ${r.label}, prediction ${r.prediction} is ${LABELS[r.prediction]}`;
    const partial = r.fraction !== null || r.direction !== null;
    if (partial) {
        if (!Object.hasOwn(FRACTIONS, r.fraction)) return `fraction ${r.fraction}, direction ${r.direction}`;
        if (!Object.hasOwn(DIRECTIONS, r.direction)) return `direction ${r.direction}, fraction ${r.fraction}`;
        if (!(Number.isFinite(r.visible) && Math.abs(r.visible - FRACTIONS[r.fraction]) <= FRACTION_TOLERANCE)) return `visible ${r.visible} on a ${r.fraction} view`;
        if (!(isCount(r.inView) && r.inView <= 64)) return `inView ${r.inView}`;
        if (r.ok && r.inView > 0 ? !(Number.isFinite(r.eIn) && r.eIn >= 0) : r.eIn !== null) return `eIn ${r.eIn}, ok ${r.ok}, ${r.inView} points in view`;
    } else {
        if (r.visible !== null) return `visible ${r.visible} on a full view`;
        if (r.inView !== null) return `inView ${r.inView} on a full view`;
        if (r.eIn !== null) return `eIn ${r.eIn} on a full view`;
    }
    if (r.ok ? r.loss !== null : !LOSSES.includes(r.loss)) return `loss ${r.loss}, ok ${r.ok}`;
    const patches = patchesOf(r.image, r.arm);
    if ((r.loss === "no-table") !== (patches === 0)) return `no-table: loss ${r.loss}, a table of ${patches}`;
    for (const k of ["inliers", ...COUNTS]) if (!isCount(r[k])) return `${k} ${r[k]}`;
    const sum = COUNTS.reduce((s, k) => s + r[k], 0);
    if (sum !== patches) return `its outcomes add up to ${sum}, the table has ${patches} patches`;
    if (r.ok) {
        if (!(Number.isFinite(r.e) && r.e >= 0)) return `e ${r.e}`;
        if (!Object.is(r.eTarget, r.e / r.scale)) return `eTarget ${r.eTarget} is not e / scale`;
        if (r.cls !== classOf(r.e, r.scale, false)) return `cls ${r.cls} at e ${r.e}`;
        if (r.clsSens !== classOf(r.e, r.scale, true)) return `clsSens ${r.clsSens} at e ${r.e}`;
        if (!(Number.isFinite(r.rms) && r.rms >= 0 && r.rms <= TODAY)) return `rms ${r.rms} on an accepted fit`;
    } else {
        for (const k of ["e", "eTarget", "cls", "clsSens"]) if (r[k] !== null) return `${k} ${r[k]} on a step with no accepted fit`;
        if (r.rms !== null && !(Number.isFinite(r.rms) && r.rms >= 0)) return `rms ${r.rms}`;
    }
    return null;
}
/** Why a timing row cannot, or null: `ms` above 0, and null only where the arm has no table. */
export function timeRefusal(r, patchesOf) {
    const why = placeRefusal(r, TIME_KEYS);
    if (why) return why;
    const none = patchesOf(r.image, r.arm) === 0;
    return (none ? r.ms === null : Number.isFinite(r.ms) && r.ms > 0) ? null : `ms ${r.ms}`;
}
/**
 * Exactly one row per declared key and no other: `add(row)` gives the refusal of an extra or a doubled
 * row, `end()` that of a missing one. A full key is scale, image, arm, seed, view and prediction; a
 * partial key adds fraction and direction.
 */
export function completeness(plan, predictions = null) {
    const preds = new Set(predictions ?? Array.from({ length: N_PREDICTIONS }, (_, k) => k));
    const declared = (r) => {
        if (!plan.images.includes(r.image) || !plan.arms.includes(r.arm) || !preds.has(r.prediction)) return false;
        const full = r.fraction === null && r.direction === null;
        const p = full ? plan.full : plan.partial;
        if (!p || !p.scales.includes(r.scale) || !p.views.includes(r.view) || !p.seeds.includes(r.seed)) return false;
        return full || (p.fractions.includes(r.fraction) && p.directions.includes(r.direction));
    };
    const per = (p, extra) => (p ? p.scales.length * p.views.length * p.seeds.length * extra : 0);
    const expected = plan.images.length * plan.arms.length * preds.size * (per(plan.full, 1) + per(plan.partial, plan.partial ? plan.partial.fractions.length * plan.partial.directions.length : 0));
    const seen = new Set();
    return {
        add(r) {
            const key = keyText(r);
            if (!declared(r)) return `an extra row: ${key}`;
            if (seen.has(key)) return `a row given twice: ${key}`;
            seen.add(key);
            return null;
        },
        end() {
            return seen.size === expected ? null : `${expected - seen.size} missing rows of ${expected}`;
        },
    };
}

// --- the cells, the criterion and the readings --------------------------------------------------
const kindOf = (r) => (r.fraction === null ? "full" : "partial");
/** A running tally of rows into cells, one per image, arm, kind, scale, fraction and direction. */
export function tally() {
    const cells = new Map();
    return {
        cells,
        add(r) {
            const kind = kindOf(r);
            const key = [r.image, r.arm, kind, r.scale, r.fraction, r.direction].join("|");
            let c = cells.get(key);
            if (!c) {
                c = { image: r.image, arm: r.arm, kind, scale: r.scale, fraction: r.fraction, direction: r.direction, steps: 0, accepted: 0, right: 0, large: 0, largeSens: 0, small: 0, smallSens: 0, trueSteps: 0, trueRight: 0, noTable: 0, e: [], eIn: [], ...Object.fromEntries(COUNTS.map((k) => [k, 0])) };
                cells.set(key, c);
            }
            c.steps++;
            if (r.loss === "no-table") c.noTable++;
            if (r.ok) c.accepted++;
            if (r.cls === "right") c.right++;
            if (r.cls === "large") c.large++;
            if (r.cls === "small") c.small++;
            if (r.clsSens === "large") c.largeSens++;
            if (r.clsSens === "small") c.smallSens++;
            if (r.prediction === 0) {
                c.trueSteps++;
                if (r.cls === "right") c.trueRight++;
            }
            if (kind === "partial" && r.ok) {
                c.e.push(r.e);
                if (r.eIn !== null) c.eIn.push(r.eIn);
            }
            for (const k of COUNTS) c[k] += r[k];
        },
    };
}
/** Rows' cells. */
export function cellsOf(rows) {
    const t = tally();
    for (const r of rows) t.add(r);
    return t.cells;
}
/** The step's time by image, arm and scale, and over all scales: p50 and p95 by #294's percentile rule; null where there is no table. */
export function timesOf(rows) {
    const ms = new Map();
    for (const r of rows) for (const scale of [r.scale, "all"]) {
        const key = `${r.image}|${r.arm}|${scale}`;
        if (!ms.has(key)) ms.set(key, []);
        if (r.ms !== null) ms.get(key).push(r.ms);
    }
    return new Map(
        [...ms].map(([key, v]) => {
            v.sort((a, b) => a - b);
            return [key, { n: v.length, p50: v.length ? pct(v, 0.5) : null, p95: v.length ? pct(v, 0.95) : null }];
        }),
    );
}
/** The smallest full-view scale from which every step started at the true pose is right, up to the largest; null for none. */
export function smallestAllRight(cells, image, arm, scales) {
    let from = null;
    for (const s of [...scales].sort((a, b) => b - a)) {
        const c = must(cells, "a full cell", { image, arm, kind: "full", scale: s });
        if (!(c.trueSteps > 0 && c.trueRight === c.trueSteps)) break;
        from = s;
    }
    return from;
}
/**
 * The conditions of one arm on one image: `{ n, ok, at, text }`, `at` where it fails. Condition 4's
 * clause over all the images is `verdictOf`'s. Condition 5 only with `times`. An arm with no table
 * there has the one line that says so.
 */
export function conditionsOf(cells, times, image, arm, plan) {
    const S = plan.full.scales;
    const c = (a, q) => must(cells, `${image} ${a}`, { image, arm: a, ...q });
    if (c(arm, {}).noTable > 0) return [{ n: "table", ok: false, at: ["no table"], text: "fewer than 4 patches" }];
    const line = (n, bad, text) => ({ n, ok: bad.length === 0, at: bad, text });
    const fewer = S.map((s) => ({ s, d: c("D", { kind: "full", scale: s }).right - c(arm, { kind: "full", scale: s }).right, steps: c(arm, { kind: "full", scale: s }).steps }));
    const most = (v) => (v.length ? v.reduce((m, x) => (x.d > m.d ? x : m)) : null);
    const signed = (x) => (x ? `${x.d <= 0 ? "+" : ""}${-x.d} at ${x.s}` : "none");
    const [low, high] = [most(fewer.filter((x) => x.s <= 0.45)), most(fewer.filter((x) => x.s > 0.45))];
    const all = (a) => c(a, {});
    const accepted = all(arm).accepted;
    const allowed = (k) => Math.max(all("D")[k], Math.floor(accepted / 1000));
    const [mine, theirs] = [smallestAllRight(cells, image, arm, S), smallestAllRight(cells, image, "D", S)];
    const c3 = theirs === null || (mine !== null && mine <= theirs);
    const fr = plan.partial.fractions.map((fraction) => ({ fraction, a: c(arm, { kind: "partial", fraction }).right, d: c("D", { kind: "partial", fraction }).right }));
    const out = [
        line(1, fewer.filter((x) => (x.s <= 0.45 ? x.d > 0 : 100 * x.d > 2 * x.steps)).map((x) => x.s), `right fits beside D's, the least: ${signed(low)} up to 0.45, ${signed(high)} above`),
        line(2, [["large", "primary"], ["largeSens", "sensitivity"]].filter(([k]) => all(arm)[k] > allowed(k)).map(([, name]) => name), `large fits ${all(arm).large} of ${allowed("large")} allowed, primary (D ${all("D").large}); ${all(arm).largeSens} of ${allowed("largeSens")}, sensitivity (D ${all("D").largeSens}); ${accepted} accepted, full and partial`),
        line(3, c3 ? [] : [mine ?? "none"], `the smallest all-right scale from the true pose: ${mine ?? "none"}, D's ${theirs ?? "none"}`),
        line(4, fr.filter((x) => x.a < x.d).map((x) => x.fraction), `partial right fits per fraction: ${fr.map((x) => `${x.fraction} ${x.a} (D ${x.d})`).join(", ")}`),
    ];
    if (times) {
        const t = (a, s) => {
            const x = times.get(`${image}|${a}|${s}`);
            if (!x) throw new Error(`no time for ${image} ${a} at ${s}`);
            return x;
        };
        const ratios = S.map((s) => ({ s, r: t(arm, s).p50 / t("D", s).p50 }));
        const slowest = ratios.reduce((m, x) => (x.r > m.r ? x : m));
        out.push(line(5, S.filter((s) => !(t(arm, s).p50 <= 1.1 * t("D", s).p50)), `p50 over D's, the largest: ${slowest.r.toFixed(3)} at ${slowest.s}`));
    }
    return out;
}
/** The verdict: each arm but the control PASS or FAIL over `images`, condition 4's clause over all of them, the first to pass in the order of the arms, and the held-out image beside the others. */
export function verdictOf(cells, times, images, plan) {
    for (const image of images) for (const arm of plan.arms) {
        const key = (kind, scale, fraction = null, direction = null) => [image, arm, kind, scale, fraction, direction].join("|");
        const want = [...plan.full.scales.map((s) => key("full", s)), ...plan.partial.scales.flatMap((s) => plan.partial.fractions.flatMap((f) => plan.partial.directions.map((d) => key("partial", s, f, d))))];
        const gone = want.find((k) => !cells.has(k));
        if (gone) throw new Error(`no cell for ${gone}`);
    }
    const arms = plan.arms.filter((a) => a !== "D").map((arm) => {
        const read = images.map((image) => ({ image, conditions: conditionsOf(cells, times, image, arm, plan) }));
        const failed = read.flatMap(({ image, conditions }) => conditions.filter((c) => !c.ok).map(({ n, at }) => ({ n, image, at })));
        const total = (a) => sumOf(images.map((image) => must(cells, "partial", { image, arm: a, kind: "partial" }).right));
        const overall = { ok: total(arm) > total("D"), text: `partial right fits over the images and fractions ${total(arm)}, D's ${total("D")}; it must be more` };
        if (!overall.ok) failed.push({ n: 4, image: "all images", at: ["not more than D over all"] });
        const over = (these) => (read.some(({ image, conditions }) => these.includes(image) && conditions.some((c) => !c.ok)) ? "FAIL" : "PASS");
        const development = over(images.filter((i) => i !== HELD_OUT));
        const held = over([HELD_OUT]);
        return { arm, verdict: failed.length ? "FAIL" : "PASS", failed, read, overall, heldOut: { verdict: held, development, same: held === development } };
    });
    return { arms, first: arms.find((a) => a.verdict === "PASS")?.arm ?? null };
}
/** Part 1's rule, for one of G0 and G: of the pairs kept, the most partial right fits; ties by the higher f, then the larger c; none kept, f = 25 and c = sp48. */
export function chooseOptions(entries) {
    const kept = entries.filter((x) => x.ok).sort((a, b) => b.partialRight - a.partialRight || b.f - a.f || b.c - a.c);
    return kept.length ? { f: kept[0].f, c: kept[0].c, defaulted: false } : { f: 25, c: 1, defaulted: true };
}

/** The aggregate of the cells that match `q` (any of image, arm, kind, scale, fraction, direction; absent is any): counts summed, lists joined and sorted. */
export function sumCells(cells, q) {
    const out = { steps: 0, accepted: 0, right: 0, large: 0, largeSens: 0, small: 0, smallSens: 0, trueSteps: 0, trueRight: 0, noTable: 0, ...Object.fromEntries(COUNTS.map((k) => [k, 0])) };
    const e = [];
    const eIn = [];
    let n = 0;
    for (const c of cells.values()) {
        if (Object.entries(q).some(([k, v]) => v !== undefined && c[k] !== v)) continue;
        n++;
        for (const k of Object.keys(out)) out[k] += c[k];
        for (const x of c.e) e.push(x);
        for (const x of c.eIn) eIn.push(x);
    }
    e.sort((a, b) => a - b);
    eIn.sort((a, b) => a - b);
    return { ...out, e, eIn, n };
}
/** The outcomes that add up to a table's patches. The sixth, `failed`, any other alignment failure, is expected to be 0 (#306's). */
const COUNTS = ["observed", "unconverged", "lost", "rejected", "culled", "failed"];
/** A sum, or an error: a hole never reads as a pass. */
function must(cells, what, q) {
    const s = sumCells(cells, q);
    if (s.n === 0) throw new Error(`no cell for ${what}: ${JSON.stringify(q)}`);
    return s;
}

// --- the readings -------------------------------------------------------------------------------

/** The registered readings as lines, for a plan's images and arms. */
export function readings(cells, times, facts, lists, plan) {
    const L = [];
    const { images, arms } = plan;
    const text = (x) => (x === null || x === undefined ? "-" : String(x));
    const table = (title, head, lines) => {
        const all = [head, ...lines].map((l) => l.map(text));
        const width = all[0].map((_, i) => Math.max(...all.map((l) => l[i].length)));
        L.push("", `== ${title} ==`, ...all.map((l) => l.map((x, i) => (i < 3 ? x.padEnd(width[i]) : x.padStart(width[i]))).join(" ")));
    };
    const q = (p) => (s, k) => (s[k].length ? pct(s[k], p).toFixed(3) : null);
    L.push(
        'Classes by the grid\'s error e: right, e < 0.5 frame px; large, e / scale >= 11.11 target px (primary) or e >= 5 frame px (sensitivity); small, the rest. "-": nothing to read. Percentiles: sorted[min(n - 1, floor(p n))]. e_in: the same RMS over the grid points whose true position is inside the frame.',
    );
    const each = (fn) => images.flatMap((image) => arms.map((arm) => fn(image, arm)));
    if (plan.full) {
        const S = plan.full.scales;
        const head = ["image", "arm", "", ...S.map(String), "all"];
        const at = (image, arm, scale) => must(cells, "a full cell", { image, arm, kind: "full", scale });
        const row = (f) => each((image, arm) => [image, arm, "", ...S.map((s) => f(at(image, arm, s), image, arm, s)), f(at(image, arm, undefined), image, arm, undefined)]);
        const share = (c) => (100 * c.right) / c.steps;
        table("F1a. Full views: right fits accepted, % of the steps", head, row((c) => share(c).toFixed(1)));
        table("F1b. Full views: right fits accepted, points of the steps above D's", head, row((c, i, a, s) => (share(c) - share(at(i, "D", s))).toFixed(1)));
        table("F1c. Full views: right fits / accepted fits", head, row((c) => `${c.right}/${c.accepted}`));
        table("F2a. Full views: large wrong fits accepted, primary reading", head, row((c) => c.large));
        table("F2b. Full views: large wrong fits accepted, sensitivity reading", head, row((c) => c.largeSens));
        table("F2c. Full views: small wrong fits accepted, primary reading", head, row((c) => c.small));
        table("F2d. Full views: small wrong fits accepted, sensitivity reading", head, row((c) => c.smallSens));
        table(
            "F3. Full views: right among the steps started at the true pose; last column, the smallest scale from which all are right up to 1",
            head,
            each((image, arm) => [image, arm, "", ...S.map((s) => `${at(image, arm, s).trueRight}/${at(image, arm, s).trueSteps}`), smallestAllRight(cells, image, arm, S) ?? "none"]),
        );
        if (times) {
            const t = (image, arm, s) => {
                const x = times.get(`${image}|${arm}|${s ?? "all"}`);
                if (!x) throw new Error(`no time for ${image} ${arm} at ${s}`);
                return x;
            };
            const trow = (f) => each((image, arm) => [image, arm, "", ...S.map((s) => f(image, arm, s)), f(image, arm, undefined)]);
            const ratio = (k) => (i, a, s) => (t(i, a, s)[k] === null ? null : (t(i, a, s)[k] / t(i, "D", s)[k]).toFixed(3));
            table("F5a. Full views: the step's time, p50, ms", head, trow((i, a, s) => t(i, a, s).p50?.toFixed(3)));
            table("F5b. Full views: the step's time, p95, ms", head, trow((i, a, s) => t(i, a, s).p95?.toFixed(3)));
            table("F5c. Full views: the step's p50 over D's", head, trow(ratio("p50")));
            table("F5d. Full views: the step's p95 over D's", head, trow(ratio("p95")));
        }
        COUNTS.forEach((k, n) => table(`F6${"abcdef"[n]}. Full views: patches ${k}, the mean over the steps`, head, row((c) => (c[k] / c.steps).toFixed(1))));
    }
    if (plan.partial) {
        const P = plan.partial;
        const fd = P.fractions.flatMap((fraction) => P.directions.map((direction) => ({ fraction, direction })));
        const head = ["image", "arm", "scale", ...fd.map((x) => `${x.fraction}:${x.direction}`), ...P.fractions.map((f) => `${f}:all`), "all"];
        const at = (image, arm, scale, fraction, direction) => must(cells, "a partial cell", { image, arm, kind: "partial", scale, fraction, direction });
        const row = (f) =>
            images.flatMap((image) =>
                arms.flatMap((arm) =>
                    [...P.scales, undefined].map((scale) => [
                        image,
                        arm,
                        scale ?? "all",
                        ...fd.map((x) => f(at(image, arm, scale, x.fraction, x.direction), image, arm, scale, x.fraction, x.direction)),
                        ...P.fractions.map((fraction) => f(at(image, arm, scale, fraction, undefined), image, arm, scale, fraction, undefined)),
                        f(at(image, arm, scale, undefined, undefined), image, arm, scale, undefined, undefined),
                    ]),
                ),
            );
        const share = (c) => (100 * c.right) / c.steps;
        table("P1a. Partial views: right fits accepted, % of the steps", head, row((c) => share(c).toFixed(1)));
        table("P1b. Partial views: right fits accepted, points of the steps above D's", head, row((c, i, a, s, f, d) => (share(c) - share(at(i, "D", s, f, d))).toFixed(1)));
        table("P1c. Partial views: right fits / accepted fits", head, row((c) => `${c.right}/${c.accepted}`));
        table("P2a. Partial views: large wrong fits accepted, primary reading", head, row((c) => c.large));
        table("P2b. Partial views: large wrong fits accepted, sensitivity reading", head, row((c) => c.largeSens));
        table("P2c. Partial views: small wrong fits accepted, primary reading", head, row((c) => c.small));
        table("P2d. Partial views: small wrong fits accepted, sensitivity reading", head, row((c) => c.smallSens));
        table("P4a. Partial views: the accepted fits' whole-target error e, median, frame px", head, row((c) => q(0.5)(c, "e")));
        table("P4b. Partial views: the accepted fits' whole-target error e, 95th percentile, frame px", head, row((c) => q(0.95)(c, "e")));
        table("P4c. Partial views: the accepted fits' in-view error e_in, median, frame px", head, row((c) => q(0.5)(c, "eIn")));
        table("P4d. Partial views: the accepted fits' in-view error e_in, 95th percentile, frame px", head, row((c) => q(0.95)(c, "eIn")));
        COUNTS.forEach((k, n) => table(`P6${"abcdef"[n]}. Partial views: patches ${k}, the mean over the steps`, head, row((c) => (c[k] / c.steps).toFixed(1))));
    }
    L.push("", "== 7. The tables: patches, levels, empty cells of the grid, the farthest point of the target from a patch centre (px, and in sp48), tableSha ==");
    for (const image of images) {
        const lf = lists[image];
        L.push(`${image}: candidate lists ${Object.entries(lf).map(([f, x]) => `f = ${f}: ${x.candidates} of ${x.windows} windows, in ${x.cells} cells`).join("; ")}`);
        for (const arm of arms) {
            const f = facts[image][arm];
            L.push(`${image} ${arm}: ${f ? `${f.patches} patches (${Object.entries(f.levels).map(([l, n]) => `level ${l}: ${n}`).join(", ")}), ${f.emptyCells} empty cells, farthest point ${f.farthestPx.toFixed(1)} px, ${f.farthestSp48.toFixed(2)} sp48, ${f.sha}` : "no table (fewer than 4 patches)"}`);
        }
    }
    return L;
}

/** Whether the control's rows are #306's D rows: each key once, and ok, loss and e equal exactly; or the first difference. */
export function replayRefusal(mine, theirs) {
    const key = (r) => `${r.scale}|${r.image}|${r.seed}|${r.view}|${r.prediction}`;
    if (mine.length !== theirs.size) return `${mine.length} rows, #306 has ${theirs.size} D rows`;
    for (const a of mine) {
        const b = theirs.get(key(a));
        if (!b) return `${keyText(a)}: no such D row in #306's run`;
        if (a.ok !== b.ok) return `${keyText(a)}: ok ${a.ok}, #306's ${b.ok}`;
        if (a.loss !== b.loss) return `${keyText(a)}: loss ${a.loss}, #306's ${b.loss}`;
        if (!Object.is(a.e, b.e)) return `${keyText(a)}: e ${a.e}, #306's ${b.e}`;
    }
    return null;
}

// --- the modes ----------------------------------------------------------------------------------

/** The table facts by image and arm, and the candidate lists' facts, of described images. */
const factsOfDescs = (descs) => ({ facts: Object.fromEntries(descs.map((d) => [d.name, d.facts])), lists: Object.fromEntries(descs.map((d) => [d.name, d.lists])) });
/** The patches of an arm's table, from the facts: 0 where it has none. */
const patchesIn = (facts) => (image, arm) => facts[image]?.[arm]?.patches ?? 0;
/** A plan's jobs: one image, scale and kind each. */
const jobsOf = (plan) => plan.images.flatMap((image) => [...(plan.full?.scales ?? []).map((scale) => ({ image, scale, kind: "full" })), ...(plan.partial?.scales ?? []).map((scale) => ({ image, scale, kind: "partial" }))]);
/** A plan's rows, one worker thread per job, the last jobs first; each job's text (one JSON row a line) in the plan's order. */
async function runPlan(name, descs) {
    const plan = PLANS[name];
    const jobs = jobsOf(plan).map((j) => ({ ...j, text: null }));
    const queue = [...jobs].reverse();
    const byName = Object.fromEntries(descs.map((d) => [d.name, d]));
    const one = (job) =>
        new Promise((done, bad) => {
            const t0 = Date.now();
            const d = byName[job.image];
            const w = new Worker(fileURLToPath(import.meta.url), { workerData: { tool: SCRIPT_REL, plan: name, job: { image: job.image, scale: job.scale, kind: job.kind }, d: { name: d.name, image: d.image, tables: d.tables } } });
            w.once("message", (text) => {
                job.text = text;
                console.error(`${job.kind} scale ${job.scale} ${job.image}: ${text.split("\n").length - 1} steps, ${seconds(t0)} s`);
            });
            w.once("error", bad);
            w.once("exit", (code) => (code === 0 && job.text !== null ? done() : bad(new Error(`${job.kind} scale ${job.scale} ${job.image}: the worker ended with ${code}`))));
        });
    const lane = async () => {
        while (queue.length) await one(queue.shift());
    };
    await Promise.all(Array.from({ length: THREADS }, lane)).catch((e) => fail(e.message));
    return jobs.map((j) => j.text);
}
async function workerMain() {
    const { plan, job, d } = workerData;
    const mods = await loadModules();
    const P = PLANS[plan];
    const part = job.kind === "full" ? P.full : P.partial;
    const rows = sweepCell(mods, { d, scale: job.scale, kind: job.kind, part, arms: P.arms });
    parentPort.postMessage(rows.map((r) => JSON.stringify(r) + "\n").join(""));
}

const value = (i, what) => process.argv[i] ?? fail(`${what} is required`);
const seconds = (t0) => (Date.now() - t0) / 1000;
/** Each line of a text buffer from `from` on, parsed. */
function eachLine(buf, from, fn) {
    let at = from;
    while (at < buf.length) {
        let end = buf.indexOf(10, at);
        if (end < 0) end = buf.length;
        if (end > at) fn(JSON.parse(buf.toString("utf8", at, end)));
        at = end + 1;
    }
}
/** Writes a header line and texts to a file; returns its facts: rows, the file's SHA-256 and the rows' without the header line. */
function writeRows(path, header, texts, rows) {
    const all = createHash("sha256");
    const body = createHash("sha256");
    const fd = openSync(path, "w");
    try {
        const h = JSON.stringify(header) + "\n";
        all.update(h);
        writeSync(fd, h);
        for (const t of texts) {
            all.update(t);
            body.update(t);
            writeSync(fd, t);
        }
    } finally {
        closeSync(fd);
    }
    return { rows, sha256: all.digest("hex"), rowsSha256: body.digest("hex") };
}
/** A rows file read back, its hash checked against its summary and its tool against this one: header, summary, the buffer and where the rows start. */
function unpack(dir, file, summaryFile) {
    for (const f of [file, summaryFile]) if (!existsSync(join(dir, f))) fail(`${join(dir, f)} missing`);
    const buf = readFileSync(join(dir, file));
    const { summary } = JSON.parse(readFileSync(join(dir, summaryFile), "utf8"));
    if (summary.file.sha256 !== shaOf(buf)) fail(`${summaryFile} is not ${file}'s`);
    const end = buf.indexOf(10) + 1;
    const header = JSON.parse(buf.toString("utf8", 0, end));
    if (header.script.sha256 !== sha(join(ROOT, SCRIPT_REL))) fail(`${file} was made by another version of this tool`);
    return { header, summary, buf, from: end };
}
const clean = () => git("status", "--porcelain") === "";
/** What every header says of its run. */
const headerOf = (kind, plan, t0) => ({
    kind,
    plan,
    script: { path: SCRIPT_REL, commit: git("log", "-1", "--format=%H", "--", SCRIPT_REL) || null, sha256: sha(join(ROOT, SCRIPT_REL)) },
    registration: registrationCommitted() ? { path: RECORD_REL, commit: git("log", "-1", "--format=%H", "--", RECORD_REL) } : null,
    head: git("rev-parse", "HEAD"),
    clean: clean(),
    node: process.version,
    cpu: cpus()[0]?.model.trim() ?? null,
    startedAt: new Date(t0).toISOString(),
});
/** Every image's SHA-256, the held-out one's included, before anything is decoded. */
function checkHashes() {
    for (const name of IMAGE_NAMES) {
        const why = hashRefusal(name);
        if (why) fail(why);
    }
}
/** Checks texts' rows (schema, completeness) and tallies them. */
function checkTexts(plan, texts, facts) {
    const patchesOf = patchesIn(facts);
    const comp = completeness(plan);
    const t = tally();
    for (const text of texts) for (const line of text.split("\n")) {
        if (!line) continue;
        const r = JSON.parse(line);
        const why = rowRefusal(r, patchesOf) ?? comp.add(r);
        if (why) fail(`the rows: ${keyText(r)}: ${why}`);
        t.add(r);
    }
    const why = comp.end();
    if (why) fail(`the rows: ${why}`);
    return t;
}

/** The fatal table checks' lines, per image. */
function tableLines(descs) {
    return descs.map((d) => {
        const D = d.facts.D;
        const want = EXPECTED_D[d.name];
        return `${d.name}: the greedy walk with sp48 = ${d.sp48} over the f = 25 candidate list (${d.lists[25].candidates} windows) gives selectPatches' D table, and with 64 patches and spacing ${spacingOf(d.image, 64)} its D64 table; D: ${D.patches} patches, ${D.sha}${want ? ", equal to #306's" : ", no earlier hash"}`;
    });
}
async function replayMode() {
    const path = value(3, "--replay <#306's rows.jsonl>");
    if (!existsSync(path)) fail(`${path} missing`);
    checkHashes();
    const buf = readFileSync(path);
    const from = buf.indexOf(10) + 1;
    if (shaOf(buf.subarray(from)) !== ROWS306_SHA) fail(`${path}: its rows hash to ${shaOf(buf.subarray(from))}, not ${ROWS306_SHA}`);
    const theirs = new Map();
    let all = 0;
    eachLine(buf, from, (r) => {
        all++;
        if (r.arm === "D") theirs.set(`${r.scale}|${r.image}|${r.seed}|${r.view}|${r.prediction}`, { ok: r.ok, loss: r.loss, e: r.e });
    });
    const mods = await loadModules();
    const plan = PLANS.replay;
    const descs = plan.images.map((name) => describe(mods, name, plan.arms));
    const texts = await runPlan("replay", descs);
    checkTexts(plan, texts, factsOfDescs(descs).facts);
    const mine = texts.flatMap((t) => t.split("\n").filter(Boolean).map((l) => JSON.parse(l)));
    const why = replayRefusal(mine, theirs);
    if (why) fail(`the replay is not #306's run: ${why}`);
    console.log(`replay: ${mine.length} steps of the control on #306's counted frames (${plan.images.join(", ")}; views C and E, seeds 11 to 15, the fourteen scales): ok, loss and e equal to #306's D rows on every one, exactly; ${mine.filter((r) => r.ok).length} of them accepted.`);
    console.log(`#306's rows.jsonl without its header line: SHA-256 ${ROWS306_SHA}; its D rows, ${theirs.size} of ${all}.`);
    console.log(tableLines(descs).join("\n"));
    console.log(`script SHA-256 ${sha(join(ROOT, SCRIPT_REL))}, node ${process.version}`);
}

/** The run of a plan into a folder: `--dev` and `--out`. */
async function sweepMode(name, then = () => {}) {
    const t0 = Date.now();
    const out = value(3, `${process.argv[2]} <dir>`);
    if (outsideReports(out)) fail(`${out} is not inside ${mainReports()}`);
    if (existsSync(join(out, "rows.jsonl"))) fail(`${out} already holds a run`);
    if (name === "counted") {
        if (!clean()) fail("the tree is not clean");
        for (const f of [RECORD_REL, SCRIPT_REL]) if (!git("ls-tree", "HEAD", "--", f)) fail(`${f} is not committed: register first`);
        if (!CHOSEN.G0 || !CHOSEN.G) fail("G0's and G's options are not fixed");
    }
    checkHashes();
    const plan = PLANS[name];
    const mods = await loadModules();
    const descs = plan.images.map((i) => describe(mods, i, plan.arms));
    const { facts, lists } = factsOfDescs(descs);
    const header = {
        ...headerOf("313-stage1-coverage", name, t0),
        ...plan,
        chosen: CHOSEN,
        viewsAre: Object.fromEntries([...new Set([...(plan.full?.views ?? []), ...(plan.partial?.views ?? [])])].map((v) => [v, VIEWS[v]])),
        predictions: N_PREDICTIONS,
        heldOut: plan.images.includes(HELD_OUT) ? HELD_OUT : null,
        files: Object.fromEntries(plan.images.map((i) => [i, IMAGES[i]])),
        tables: facts,
        lists,
        sp48: Object.fromEntries(descs.map((d) => [d.name, d.sp48])),
        inputs: Object.fromEntries(INPUTS.map((r) => [r, sha(join(ROOT, r))])),
        threads: THREADS,
    };
    const texts = await runPlan(name, descs);
    const t = checkTexts(plan, texts, facts);
    if (name === "counted" && (git("rev-parse", "HEAD") !== header.head || !clean())) fail("the tree changed during the run");
    mkdirSync(out, { recursive: true });
    const file = writeRows(join(out, "rows.jsonl"), header, texts, stepsOf(plan).all);
    const summary = { seconds: seconds(t0), fatalChecks: "passed", file };
    writeFileSync(join(out, "run-summary.json"), JSON.stringify({ header, summary }, null, 2) + "\n");
    console.error(JSON.stringify(summary));
    then({ cells: t.cells, summary, descs, facts, lists });
}
/** `--dev`'s readings: per pair, arm and image, conditions 1 to 3 and the partial right fits; then the choice. */
function devCheck({ cells, summary, descs, facts, lists }) {
    const plan = PLANS.dev;
    const L = [];
    L.push(`--dev: ${summary.file.rows} steps (views C and E, seed 11; full views at ${plan.full.scales.join(", ")}; partial views at ${plan.partial.scales.join(" and ")}, every fraction and direction), the rows without their header line SHA-256 ${summary.file.rowsSha256}.`);
    L.push("These are the development figures that fix G0's and G's options by the registered rule. They are not evidence for an arm.", "");
    L.push("== The fatal table checks ==", ...tableLines(descs), "");
    L.push("== The tables ==");
    for (const d of descs) {
        L.push(`${d.name}: grid ${d.grid.gx} x ${d.grid.gy}, sp48 ${d.sp48}; candidate lists ${Object.entries(lists[d.name]).map(([f, x]) => `f = ${f}: ${x.candidates} windows in ${x.cells} cells`).join("; ")}`);
        for (const arm of plan.arms) {
            const f = facts[d.name][arm];
            L.push(`  ${arm}: ${f ? `${f.patches} patches, ${f.emptyCells} empty cells, farthest point ${f.farthestPx.toFixed(1)} px = ${f.farthestSp48.toFixed(2)} sp48, ${f.sha}` : "no table"}`);
        }
    }
    L.push("", "== Conditions 1 to 3 against D on these frames, and the right fits on partial views per fraction (3/4, 1/2, 1/3), D's beside ==");
    const entries = { G0: [], G: [] };
    for (const arm of plan.arms.filter((a) => a !== "D")) {
        const s = armSpec(arm);
        let ok = true;
        let partialRight = 0;
        for (const image of plan.images) {
            const conds = conditionsOf(cells, null, image, arm, plan).filter((c) => c.n === "table" || c.n <= 3);
            if (conds.some((c) => !c.ok)) ok = false;
            const pr = Object.keys(FRACTIONS).map((fraction) => [must(cells, "partial", { image, arm, kind: "partial", fraction }).right, must(cells, "partial", { image, arm: "D", kind: "partial", fraction }).right]);
            partialRight += sumOf(pr.map(([a]) => a));
            L.push(`${arm} ${image}: ${conds.map((c) => `${c.n === "table" ? "table" : `condition ${c.n}`} ${c.ok ? "holds" : `FAILS (${c.at.join(", ")})`}: ${c.text}`).join("; ")}; partial right ${pr.map(([a, b]) => `${a} (D ${b})`).join(", ")}`);
        }
        L.push(`${arm}: ${s.kind === "D64" ? "the reference, not chosen" : ok ? "kept" : "dropped"}; partial right fits over the five images ${partialRight}`, "");
        if (s.kind !== "D64") entries[s.kind].push({ f: s.f, c: s.c, ok, partialRight });
    }
    const chosen = { G0: chooseOptions(entries.G0), G: chooseOptions(entries.G) };
    L.push("== The choice, by the rule ==");
    for (const k of ["G0", "G"]) {
        const c = chosen[k];
        L.push(`${k}: ${c.defaulted ? "no pair is left; it enters with f = 25 and c = sp48, as the rule says" : `f = ${c.f}, c = ${c.c === 0 ? "0" : c.c === 1 ? "sp48" : "sp48 / 2"}`}`);
    }
    console.log(L.join("\n"));
    const same = ["G0", "G"].every((k) => CHOSEN[k] && CHOSEN[k][0] === chosen[k].f && CHOSEN[k][1] === chosen[k].c);
    if (!same) fail(`CHOSEN is ${JSON.stringify(CHOSEN)}, the rule gives ${JSON.stringify({ G0: [chosen.G0.f, chosen.G0.c], G: [chosen.G.f, chosen.G.c] })}: set it and run --dev again`);
    console.log(`The rule's choice is the tool's CHOSEN. script SHA-256 ${sha(join(ROOT, SCRIPT_REL))}, node ${process.version}`);
}

/**
 * One full garbage collection, run before each timed step and outside its time (#306's `collect`,
 * not exported): every arm then starts from the same heap.
 */
const collect = (() => {
    setFlagsFromString("--expose-gc");
    return runInNewContext("gc");
})();

const timeKey = (r) => `${r.scale}|${r.image}|${r.arm}|${r.view}|${r.prediction}`;
async function timeMode() {
    const t0 = Date.now();
    const dir = value(3, "--time <dir>");
    const run = unpack(dir, "rows.jsonl", "run-summary.json");
    if (existsSync(join(dir, "timing.jsonl"))) fail(`${dir} already holds a timing run`);
    const name = run.header.plan;
    if (name !== "counted") fail(`${dir} holds a ${name} run, not the counted one`);
    if (!clean()) fail("the tree is not clean");
    checkHashes();
    const plan = PLANS.counted;
    const seed = plan.timeSeed;
    const ran = new Map();
    eachLine(run.buf, run.from, (r) => {
        if (r.seed === seed && r.fraction === null) ran.set(timeKey(r), r.ok);
    });
    run.buf = null;
    const mods = await loadModules();
    const { sw, wf, tf, idx } = mods;
    const errors = sw.shippedSweepErrors();
    const header = { ...headerOf("313-stage1-coverage-time", name, t0), seed, rowsSha256: run.summary.file.rowsSha256, threads: 1 };
    const texts = [];
    let first = 0;
    for (const image of plan.images) {
        const d = describe(mods, image, plan.arms);
        for (const arm of plan.arms) if ((d.facts[arm]?.sha ?? null) !== (run.header.tables[image][arm]?.sha ?? null)) fail(`${image} ${arm}: not the run's table`);
        const targets = Object.fromEntries(plan.arms.map((arm) => [arm, d.tables[arm] ? tf.trackTarget(d.tables[arm], idx.DEFAULT_SCALE_STEP) : null]));
        for (const scale of plan.full.scales) {
            const shots = plan.full.views.map((view) => {
                const H = viewOf(wf, d.image, scale, VIEWS[view]);
                return { view, H, frame: render(mods, d.image, H, scale, seed, view) };
            });
            // One step of each arm, run first and discarded.
            for (const arm of plan.arms) stepOf(mods, targets[arm], shots[0].frame, aboutOf(wf, d.image, errors[0], shots[0].H));
            const rows = [];
            for (const { view, H, frame } of shots) for (let k = 0; k < errors.length; k++) {
                const start = aboutOf(wf, d.image, errors[k], H);
                for (let j = 0; j < plan.arms.length; j++) {
                    const arm = plan.arms[(first + j) % plan.arms.length];
                    collect();
                    const a = performance.now();
                    const r = stepOf(mods, targets[arm], frame, start);
                    const ms = performance.now() - a;
                    const row = { scale, image, arm, view, prediction: k, ms: r === null ? null : ms, ok: r !== null && r.ok };
                    if (ran.get(timeKey(row)) !== row.ok) fail(`${timeKey(row)}: ok is not the run's`);
                    rows.push(row);
                }
                first++;
            }
            texts.push(rows.map((r) => JSON.stringify(r) + "\n").join(""));
            console.error(`timed scale ${scale} ${image}, ${seconds(t0)} s`);
        }
    }
    checkTimes(plan, texts, run.header.tables);
    const file = writeRows(join(dir, "timing.jsonl"), header, texts, sumOf(texts.map((t) => t.split("\n").length - 1)));
    const summary = { seconds: seconds(t0), file };
    writeFileSync(join(dir, "time-summary.json"), JSON.stringify({ header, summary }, null, 2) + "\n");
    console.log(JSON.stringify(summary));
}
/** Checks timing rows: schema and completeness (one per scale, image, arm, view and prediction of the full views, on the timing seed). */
function checkTimes(plan, texts, facts) {
    const patchesOf = patchesIn(facts);
    const comp = completeness({ ...plan, partial: null, full: { ...plan.full, seeds: [plan.timeSeed] } });
    const rows = [];
    for (const text of texts) for (const line of text.split("\n")) {
        if (!line) continue;
        const r = JSON.parse(line);
        const why = timeRefusal(r, patchesOf) ?? comp.add({ ...r, seed: plan.timeSeed, fraction: null, direction: null });
        if (why) fail(`the timing rows: ${timeKey(r)}: ${why}`);
        rows.push(r);
    }
    const why = comp.end();
    if (why) fail(`the timing rows: ${why}`);
    return rows;
}

function analyseMode() {
    const dir = value(3, "--analyse <dir>");
    const run = unpack(dir, "rows.jsonl", "run-summary.json");
    const time = unpack(dir, "timing.jsonl", "time-summary.json");
    const name = run.header.plan;
    if (name !== "counted") fail(`${dir} holds a ${name} run, not the counted one`);
    if (time.header.plan !== name || time.header.rowsSha256 !== run.summary.file.rowsSha256) fail("the timing run is another run's");
    const plan = PLANS.counted;
    const facts = run.header.tables;
    const patchesOf = patchesIn(facts);
    const comp = completeness(plan);
    const t = tally();
    eachLine(run.buf, run.from, (r) => {
        const why = rowRefusal(r, patchesOf) ?? comp.add(r);
        if (why) fail(`the rows: ${keyText(r)}: ${why}`);
        t.add(r);
    });
    const why = comp.end();
    if (why) fail(`the rows: ${why}`);
    const times = timesOf(checkTimes(plan, [time.buf.toString("utf8", time.from)], facts));
    const v = verdictOf(t.cells, times, plan.images, plan);
    const h = run.header;
    const banner = [
        `#313, the tracking patches per grid cell. The counted run: head ${h.head}, clean ${h.clean}, script ${h.script.commit}, registration ${h.registration?.commit ?? "none"}, node ${h.node}, started ${h.startedAt}; G0 f = ${h.chosen.G0[0]}, c = ${h.chosen.G0[1]} sp48; G f = ${h.chosen.G[0]}, c = ${h.chosen.G[1]} sp48.`,
        `rows.jsonl: ${run.summary.file.rows} rows, without their header line SHA-256 ${run.summary.file.rowsSha256}; timing.jsonl: ${time.summary.file.rows} rows, ${time.summary.file.rowsSha256}, one thread, ${time.header.cpu}.`,
        "",
    ];
    const write = (file, lines) => writeFileSync(join(dir, file), [...banner, ...lines].join("\n") + "\n");
    write("readings.txt", readings(t.cells, times, facts, h.lists, plan));
    write("verdict.txt", verdictLines(v));
    console.log([`wrote readings.txt and verdict.txt in ${dir}`, ...v.arms.map((a) => `${a.arm}: ${a.verdict}`)].join("\n"));
}
/** The verdict's lines. */
export function verdictLines(v) {
    const failedText = (a) => a.failed.map((f) => `${f.n === "table" ? "its table" : `condition ${f.n}`} on ${f.image} (${f.at.join(", ")})`).join("; ");
    return [
        ...v.arms.map((a) => `${a.arm}: ${a.verdict}${a.failed.length ? `: ${failedText(a)}` : ""}`),
        "",
        v.first ? `The first to pass, the simplest change first: ${v.first}` : "No arm passes.",
        "",
        ...v.arms.map((a) => `on the held-out image, ${a.arm}: ${a.heldOut.verdict}; on the development images: ${a.heldOut.development}; ${a.heldOut.same ? "the same" : "NOT the same"} (each image's own conditions; condition 4's clause over all the images apart)`),
        "",
        ...v.arms.flatMap((a) => [
            ...a.read.flatMap(({ image, conditions }) => conditions.map((c) => `${a.arm} ${image} ${c.n === "table" ? "table" : `condition ${c.n}`}: ${c.ok ? "holds" : `FAILS (${c.at.join(", ")})`}; ${c.text}`)),
            `${a.arm} all images condition 4, over the images and the three fractions together: ${a.overall.ok ? "holds" : "FAILS"}; ${a.overall.text}`,
        ]),
    ];
}

// --- the self-test ------------------------------------------------------------------------------

const throws = (f, re) => {
    try {
        f();
    } catch (e) {
        return re.test(e.message);
    }
    return false;
};

async function selfTest() {
    const fails = [];
    let n = 0;
    const T = (name, f) => {
        n++;
        let ok = false;
        let note = "";
        try {
            ok = f() === true;
        } catch (e) {
            note = ` (threw: ${e.message})`;
        }
        console.log(`${ok ? "ok  " : "FAIL"} ${name}${note}`);
        if (!ok) fails.push(name);
    };
    const mods = await loadModules();
    const { sw, wf } = mods;
    const pin = sw.image;
    const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
    const safe = (f) => {
        try {
            return f();
        } catch (e) {
            console.log(`setup threw: ${e.message}`);
            return null;
        }
    };
    const C = (...xy) => Float64Array.from(xy.flat());
    const sorted = (v) => (v ? [...v].sort((a, b) => a - b).join() : String(v));

    // The grid.
    T("grid: 8 x 6 for 4:3 (640 x 480), 6 x 8 for 3:4 (480 x 640) and for 4:5 (512 x 640)", () => {
        const g = (w, h) => `${gridOf(w, h)?.gx}x${gridOf(w, h)?.gy}`;
        return g(640, 480) === "8x6" && g(480, 640) === "6x8" && g(512, 640) === "6x8";
    });
    T("cell: a centre on a cell's left or top edge is in that cell, a hair before it in the one before; cells row by row", () => {
        const g = gridOf(640, 480);
        return cellOf(80, 10, 640, 480, g) === 1 && cellOf(79.999, 10, 640, 480, g) === 0 && cellOf(0, 80, 640, 480, g) === 8 && cellOf(0, 79.999, 640, 480, g) === 0 && cellOf(7.5, 7.5, 640, 480, g) === 0;
    });
    T("cell: at the image's far edge, and beyond it, the last column and row", () => {
        const g = gridOf(640, 480);
        return cellOf(640, 480, 640, 480, g) === 47 && cellOf(639.9, 10, 640, 480, g) === 7 && cellOf(700, 500, 640, 480, g) === 47;
    });
    T("sp: Math.round(0.75 sqrt(W H / n)): 62 for pinball at 48, 60 for 640 x 480 and 480 x 640 at 48, 52 at 64", () => spacingOf({ width: 512, height: 640 }, 48) === 62 && spacingOf({ width: 640, height: 480 }, 48) === 60 && spacingOf({ width: 480, height: 640 }, 48) === 60 && spacingOf({ width: 640, height: 480 }, 64) === 52);

    // The walks.
    T("greedy walk: in the list's order, a candidate closer than the spacing to a pick is skipped, one exactly at it is taken; it stops at the budget", () => {
        const c = C([0, 0], [10, 0], [20, 0], [30, 0], [39.9, 0]);
        return greedyWalk(c, 48, 20)?.join() === "0,2" && greedyWalk(c, 1, 20)?.join() === "0" && greedyWalk(c, 48, 0)?.join() === "0,1,2,3,4";
    });
    const g8 = gridOf(640, 480);
    T("G0 with c = 0: the first candidate of each cell, in the list's order, and no other", () => g0Walk(C([10, 10], [20, 20], [100, 10], [90, 15], [10, 100]), 640, 480, g8, 0)?.join() === "0,2,4");
    T("G0 with c > 0: a candidate of an empty cell closer than c to a pick is skipped; one at c or farther is taken", () => g0Walk(C([75, 10], [85, 10], [150, 10], [105, 10]), 640, 480, g8, 30)?.join() === "0,2" && g0Walk(C([75, 10], [105, 10]), 640, 480, g8, 30)?.join() === "0,1");
    T("G0: a cell with no candidate gives up its slot: 2 picks from 2 cells of 48", () => g0Walk(C([10, 10], [600, 450], [20, 20]), 640, 480, g8, 0)?.join() === "0,1");
    T("G: G0's picks, then from the list's start the candidates not taken and at least sp from every patch taken, up to the budget", () => {
        const c = C([0, 0], [5, 0], [100, 0], [130, 0], [200, 0], [300, 0]);
        return sorted(gFill(c, [2], 4, 50)) === "0,2,4,5" && sorted(gFill(c, [2], 2, 50)) === "0,2" && sorted(gFill(c, [0, 1, 2, 3], 4, 50)) === "0,1,2,3" && sorted(gFill(c, [5], 48, 50)) === "0,2,4,5";
    });
    T("a table of some entries: those rows, in the list's order, pixels with them; fewer than 4 is none", () => {
        const p = { patchSize: 16, count: 6, score: Float32Array.from([9, 8, 7, 6, 5, 4]), left: Uint16Array.from([0, 1, 2, 3, 4, 5]), top: Uint16Array.from([5, 4, 3, 2, 1, 0]), level: Uint8Array.from([0, 1, 2, 0, 1, 2]), pixels: Uint8Array.from({ length: 6 * 256 }, (_, i) => Math.floor(i / 256)) };
        const t = subset(p, [4, 0, 2, 5]);
        return t.count === 4 && [...t.left].join() === "0,2,4,5" && [...t.score].join() === "9,7,5,4" && t.pixels[0] === 0 && t.pixels[256] === 2 && t.pixels[3 * 256 + 255] === 5 && subset(p, [1, 2, 3]) === null;
    });
    T("empty cells: centres in three cells of 48 leave 45", () => emptyCells([[10, 10], [12, 14], [100, 10], [600, 470]], 640, 480) === 45);
    T("farthest point: one centre at a corner of a 640 x 480 target is the diagonal away; on 40 random sets, at least a fine brute force and within its step", () => {
        if (!near(farthestPoint([[0, 0]], 640, 480), Math.hypot(640, 480))) return false;
        let s = 11;
        const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
        for (let k = 0; k < 40; k++) {
            const pts = Array.from({ length: 3 + (k % 9) }, () => [rnd() * 64, rnd() * 48]);
            let brute = 0;
            for (let y = 0; y <= 240; y++) for (let x = 0; x <= 320; x++) brute = Math.max(brute, Math.min(...pts.map(([a, b]) => Math.hypot(x / 5 - a, y / 5 - b))));
            const exact = farthestPoint(pts, 64, 48);
            if (!(exact >= brute - 1e-9 && exact - brute < 0.15)) return false;
        }
        return true;
    });

    // The partial views.
    const sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const at = (dx, dy, p = sq) => p.map(([x, y]) => [x + dx, y + dy]);
    T("area: a 10 x 10 square is 100 either way round; a triangle of legs 10 is 50", () => near(polygonArea(sq), 100) && near(polygonArea([...sq].reverse()), 100) && near(polygonArea([[0, 0], [10, 0], [0, 10]]), 50));
    T("clipping: inside, whole; half out on the left, half; out, 0; over the whole frame, the frame; across a corner, a quarter", () => near(clippedArea(at(20, 20), 100, 50), 100) && near(clippedArea(at(-5, 20), 100, 50), 50) && near(clippedArea(at(-20, 20), 100, 50), 0) && near(clippedArea([[-10, -10], [200, -10], [200, 100], [-10, 100]], 100, 50), 5000) && near(clippedArea(at(-5, -5), 100, 50), 25) && near(clippedArea(at(95, 45), 100, 50), 25));
    T("visible fraction: a 100 x 100 target (its cells' corners at -0.5 and 99.5) straddling a 200 x 200 frame's left edge by half is 1/2; inside, 1", () => {
        const img = { width: 100, height: 100 };
        return near(visibleFraction(wf, wf.translation(-49.5, 50), img, { width: 200, height: 200 }), 0.5) && near(visibleFraction(wf, wf.translation(50, 50), img, { width: 200, height: 200 }), 1);
    });
    T("bisection: the offset where a falling fraction meets the target; rising then falling, the far crossing; starting below, refused", () => {
        const lin = (t) => Math.max(0, 1 - t / 100);
        const hump = (t) => (t < 10 ? 0.86 + 0.003 * t : Math.max(0, 0.89 - (t - 10) / 100));
        return near(partialOffset(lin, 0.5), 50, 1e-6) && near(partialOffset(hump, 0.85), 14, 1e-6) && throws(() => partialOffset(lin, 1.5), /starts/);
    });
    T("partial views on pinball, view A at 0.45: every fraction and direction within 1e-6 of its target, and the target moved that way", () => {
        const c0 = wf.project(viewOf(wf, pin, 0.45, VIEWS.A), ...centreOf(pin));
        return Object.keys(FRACTIONS).every((fr) =>
            Object.entries(DIRECTIONS).every(([dir, [dx, dy]]) => {
                const p = partialView(wf, pin, 0.45, VIEWS.A, fr, dir);
                const c = wf.project(p.H, ...centreOf(pin));
                return near(p.visible, FRACTIONS[fr], 1e-6) && p.offset > 0 && (c[0] - c0[0]) * dx + (c[1] - c0[1]) * dy > 0;
            }),
        );
    });
    T("in-view error: the grid points inside the frame only; a fit off by (3, 4) frame px is 5 on them, and none is 0", () => {
        const p = partialView(wf, pin, 0.45, VIEWS.A, "1/2", "left");
        const pts = inViewPoints(wf, pin, p.H, p.frame);
        const inside = pts.every(([x, y]) => {
            const [u, v] = wf.project(p.H, x, y);
            return u >= 0 && u <= p.frame.width && v >= 0 && v <= p.frame.height;
        });
        const all = gridPoints(pin).filter(([x, y]) => {
            const [u, v] = wf.project(p.H, x, y);
            return u >= 0 && u <= p.frame.width && v >= 0 && v <= p.frame.height;
        });
        return pts.length > 8 && pts.length < 64 && pts.length === all.length && inside && near(inViewError(wf, pts, wf.mat3Mul(wf.translation(3, 4), p.H), p.H), 5, 1e-9) && inViewError(wf, pts, p.H, p.H) === 0;
    });

    // What stays unseen.
    T("hold-out: the lighthouse is refused while the registration is not committed, and no other image is", () => /held out/.test(heldOutRefusal("lighthouse", () => false) ?? "") && heldOutRefusal("lighthouse", () => true) === null && IMAGE_NAMES.filter((i) => i !== "lighthouse").every((i) => heldOutRefusal(i, () => false) === null) && throws(() => readImage(mods, "lighthouse", { registered: () => false }), /held out/));
    T("render: views F and G, and seeds 16 to 20, are refused while the registration is not committed; C and E at 11 to 15 are not", () =>
        ["F", "G"].every((v) => /counted/.test(renderRefusal(v, 11, () => false) ?? "")) && COUNTED_SEEDS.every((s) => /counted/.test(renderRefusal("C", s, () => false) ?? "")) && renderRefusal("C", 11, () => false) === null && renderRefusal("E", 15, () => false) === null && renderRefusal("F", 16, () => true) === null && throws(() => render(mods, pin, viewOf(wf, pin, 0.45, VIEWS.F), 0.45, 11, "F", () => false), /counted/));
    T("images: all six hash as registered, the held-out one by its bytes alone; another SHA-256 is refused, for a file, the history and the fixture", () => IMAGE_NAMES.every((i) => hashRefusal(i) === null) && ["lighthouse", "lake", "alterra", "pinball"].every((i) => /SHA-256/.test(hashRefusal(i, "0".repeat(64)) ?? "")) && ["lake", "alterra", "pinball"].every((name) => throws(() => readImage(mods, name, { sha256: "0".repeat(64) }), /SHA-256/)));
    T("images: the tower is read at 480 x 640, Alterra at 640 x 480, and Alterra leaves no file behind", () => {
        const t = readImage(mods, "tower");
        const a = readImage(mods, "alterra");
        return t.width === 480 && t.height === 640 && a.width === 640 && a.height === 480 && !readdirSync(tmpdir()).some((f) => f.startsWith(TMP_PREFIX + process.pid));
    });

    // The tables, on pinball.
    const L25 = candidateList(mods, pin, 25);
    T("the candidate list on pinball at f = 25: every window scoring 25 or more, in selectPatches' order (score descending, then level, top, left)", () => {
        const p = L25.patches;
        for (let i = 1; i < p.count; i++) {
            const a = [-p.score[i - 1], p.level[i - 1], p.top[i - 1], p.left[i - 1]];
            const b = [-p.score[i], p.level[i], p.top[i], p.left[i]];
            const k = a.findIndex((x, j) => x !== b[j]);
            if (k < 0 || a[k] > b[k]) return false;
        }
        return p.score[p.count - 1] >= 25 && p.count < L25.windows;
    });
    T("the candidate list on pinball at f = 25: 249,993 windows in 46 cells, as the maintainer's look counted them", () => {
        const cells = new Set();
        const g = gridOf(512, 640);
        for (let i = 0; i < L25.centres.length / 2; i++) cells.add(cellOf(L25.centres[2 * i], L25.centres[2 * i + 1], 512, 640, g));
        return L25.patches.count === 249993 && cells.size === 46;
    });
    const T0 = safe(() => tablesOf(mods, "pinball", pin, ["D", "D64", "G0/25/1", "G/1/0", "G/25/0.5"])) ?? { tables: {}, facts: {} };
    T("the tables on pinball: the greedy walk over the list is D's and D64's (tablesOf throws otherwise), and D is #306's", () => T0.facts.D.sha === EXPECTED_D.pinball[1] && T0.facts.D.patches === 48 && T0.facts.D64.patches === 64);
    T("the tables on pinball: G0 holds one patch per cell at most and keeps c from its picks; G holds 48, in the list's order", () => {
        const cs = centresOf(mods, T0.tables["G0/25/1"]);
        const cells = cs.map(([x, y]) => cellOf(x, y, 512, 640, T0.grid));
        const spaced = cs.every((a, i) => cs.every((b, j) => i === j || Math.hypot(a[0] - b[0], a[1] - b[1]) >= 62));
        const G = T0.tables["G/1/0"];
        return new Set(cells).size === cells.length && cells.length <= 48 && spaced && G.count === 48 && [...G.score].every((s, i, v) => i === 0 || v[i - 1] >= s);
    });
    T("the tables on pinball: D's 11 empty cells and its farthest point, 162 px and 2.61 sp48, as the maintainer's look found", () => T0.facts.D.emptyCells === 11 && Math.round(T0.facts.D.farthestPx) === 162 && T0.facts.D.farthestSp48.toFixed(2) === "2.61");
    T("the tables: another image's D hash is refused (pinball's pixels named the lake)", () => throws(() => tablesOf(mods, "lake", pin, ["D"]), /not #306's/));

    // The loop, on frames already read: #303's views A and B, seed 6.
    const dPin = { name: "pinball", image: pin, tables: T0.tables };
    const arms2 = ["D", "G0/25/1"];
    const fullRows = safe(() => sweepCell(mods, { d: dPin, scale: 0.45, kind: "full", part: { views: ["A", "B"], seeds: [6] }, arms: arms2, predictions: [0, 1, 135] })) ?? [];
    const counts = (image, arm) => T0.facts[arm]?.patches ?? 0;
    T("loop, full views: one whole row per arm, seed, view and prediction, in that order, the schema holding on each as read back", () => fullRows.length === 12 && fullRows.map((r) => r.arm).join() === "D,D,D,D,D,D,G0/25/1,G0/25/1,G0/25/1,G0/25/1,G0/25/1,G0/25/1" && fullRows.every((r) => rowRefusal(JSON.parse(JSON.stringify(r)), counts) === null));
    T("loop, full views: at the true pose every arm is right on both views", () => fullRows.filter((r) => r.prediction === 0).every((r) => r.ok && r.cls === "right"));
    const partRows = safe(() => sweepCell(mods, { d: dPin, scale: 0.45, kind: "partial", part: { views: ["A"], seeds: [6], fractions: ["3/4", "1/3"], directions: ["left", "down"] }, arms: arms2, predictions: [0] })) ?? [];
    T("loop, partial views: a row per arm, fraction and direction, its visible fraction and in-view count beside it, the schema holding", () => partRows.length === 8 && partRows.every((r) => rowRefusal(JSON.parse(JSON.stringify(r)), counts) === null) && partRows.every((r) => Math.abs(r.visible - FRACTIONS[r.fraction]) < 1e-6 && r.inView > 0 && r.inView < 64) && partRows.filter((r) => r.ok).every((r) => r.eIn !== null) && partRows.some((r) => r.ok));
    T("loop: a counted view is refused before the registration", () => throws(() => sweepCell(mods, { d: dPin, scale: 0.45, kind: "full", part: { views: ["F"], seeds: [6] }, arms: ["D"], predictions: [0], registered: () => false }), /counted/));
    T("loop: an arm with no table gives whole rows that say so", () => {
        const r = sweepCell(mods, { d: { ...dPin, tables: { ...T0.tables, "G/25/0.5": null } }, scale: 0.2, kind: "full", part: { views: ["A"], seeds: [6] }, arms: ["G/25/0.5"], predictions: [0, 5] });
        return r.length === 2 && r.every((x) => x.loss === "no-table" && rowRefusal(x, (i, a) => (a === "G/25/0.5" ? 0 : counts(i, a))) === null);
    });

    // The schema: a negative case for each field the verdict reads.
    const good = fullRows.find((r) => r.ok && r.arm === "D") ?? {};
    const goodP = partRows.find((r) => r.ok) ?? {};
    const bad = (over, re, base = good) => re.test(rowRefusal({ ...base, ...over }, counts) ?? "");
    T("schema: a scale, image, arm, seed, view or prediction that is not one of this tool's is refused", () => bad({ scale: "0.45" }, /scale/) && bad({ scale: 0.5 }, /scale/) && bad({ image: "pinbal" }, /image/) && bad({ arm: "G0/25/0.25" }, /arm/) && bad({ arm: "G1" }, /arm/) && bad({ seed: 6.5 }, /seed/) && bad({ view: 0 }, /view/) && bad({ prediction: 137 }, /prediction/) && bad({ prediction: null }, /prediction/));
    T("schema: a label that is not its prediction's is refused, so that prediction 0 is the true pose", () => bad({ label: "shift 1 px at 0.0°" }, /label/));
    T("schema: ok that is not a boolean, or with a loss, or not ok with none, is refused", () => bad({ ok: 1 }, /ok/) && bad({ loss: "poor-fit" }, /loss/) && bad({ ok: false }, /loss/) && bad({ ok: false, loss: "bad" }, /loss/));
    T("schema: an error missing, not finite or negative, or an e / scale one bit off, is refused", () => bad({ e: null }, /\be\b/) && bad({ e: NaN }, /\be\b/) && bad({ e: -0.1 }, /\be\b/) && bad({ eTarget: good.eTarget + 2 ** -50 }, /eTarget/));
    T("schema: a class that is not its error's is refused, in each reading", () => bad({ cls: "large" }, /cls/) && bad({ cls: null }, /cls/) && bad({ clsSens: "small" }, /clsSens/));
    T("schema: a refused step with an error, a class or an in-view error is refused", () => {
        const lost = { ...goodP, ok: false, loss: "poor-fit", e: null, eTarget: null, cls: null, clsSens: null, eIn: null, rms: 0.9 };
        const f = (over) => rowRefusal({ ...lost, ...over }, counts);
        return f({}) === null && /\be\b/.test(f({ e: 0.2 }) ?? "") && /cls/.test(f({ cls: "right" }) ?? "") && /eIn/.test(f({ eIn: 0.2 }) ?? "");
    });
    T("schema: a fraction without a direction, a direction without a fraction, one that is no fraction or no direction, is refused", () => bad({ fraction: "1/2" }, /fraction|direction/) && bad({ direction: "left" }, /fraction|direction/) && bad({ fraction: "2/3" }, /fraction/, goodP) && bad({ direction: "north" }, /direction/, goodP));
    T("schema: a partial row whose visible fraction is more than 0.002 off is refused, and a full row with one", () => bad({ visible: FRACTIONS[goodP.fraction] + 0.0021 }, /visible/, goodP) && bad({ visible: null }, /visible/, goodP) && bad({ visible: 1 }, /visible/) && rowRefusal({ ...goodP, visible: FRACTIONS[goodP.fraction] + 0.0019 }, counts) === null);
    T("schema: in-view figures on a full row, none on an accepted partial one, or a count outside 0 to 64, are refused", () => bad({ eIn: 0.1 }, /eIn/) && bad({ inView: 10 }, /inView/) && bad({ eIn: null }, /eIn/, goodP) && bad({ eIn: -1 }, /eIn/, goodP) && bad({ inView: 65 }, /inView/, goodP) && bad({ inView: 2.5 }, /inView/, goodP) && bad({ inView: 0 }, /eIn/, goodP));
    T("schema: outcomes that do not add up to the table's patches, or are negative, are refused; so is an RMS above 0.6 on an accepted fit", () => bad({ culled: good.culled + 1 }, /patches/) && bad({ lost: -1, culled: good.culled + good.lost + 1 }, /lost/) && bad({ rms: 0.61 }, /rms/) && bad({ rms: null }, /rms/));
    T("schema: no-table on an arm that has one is refused, and a missing or an extra key", () => {
        const { loss: _, ...short } = good;
        return bad({ ok: false, loss: "no-table", e: null, eTarget: null, cls: null, clsSens: null }, /no-table/) && /keys/.test(rowRefusal(short, counts) ?? "") && bad({ extra: 1 }, /keys/);
    });
    const time = { scale: 0.45, image: "pinball", arm: "D", view: "A", prediction: 3, ms: 1.5, ok: true };
    T("schema, the time: a whole row passes; ms null, 0, negative or text, and another scale, image, arm, view or prediction, are refused", () => timeRefusal(time, counts) === null && [null, 0, -1, "1.5", NaN].every((ms) => /ms/.test(timeRefusal({ ...time, ms }, counts) ?? "")) && ["scale", "image", "arm", "view", "prediction"].every((k) => new RegExp(k).test(timeRefusal({ ...time, [k]: "x" }, counts) ?? "")));
    T("completeness: a whole set passes; a missing, a doubled and an extra row are refused, full and partial", () => {
        const plan = { images: ["pinball"], arms: arms2, full: { scales: [0.45], views: ["A", "B"], seeds: [6] }, partial: { scales: [0.45], views: ["A"], seeds: [6], fractions: ["3/4", "1/3"], directions: ["left", "down"] } };
        const run = (p, rows, preds) => {
            const c = completeness(p, preds);
            for (const r of rows) {
                const why = c.add(r);
                if (why) return why;
            }
            return c.end();
        };
        const both = [...fullRows, ...partRows];
        const fullOnly = { ...plan, partial: null };
        const partOnly = { ...plan, full: null };
        return (
            run(fullOnly, fullRows, [0, 1, 135]) === null &&
            run(partOnly, partRows, [0]) === null &&
            /missing/.test(run(partOnly, partRows.slice(1), [0]) ?? "") &&
            /twice/.test(run(partOnly, [...partRows, partRows[0]], [0]) ?? "") &&
            /extra/.test(run(partOnly, [...partRows, { ...partRows[0], direction: "up" }], [0]) ?? "") &&
            /extra/.test(run(partOnly, [...partRows, { ...partRows[0], fraction: "1/2" }], [0]) ?? "") &&
            /missing/.test(run(plan, fullRows, [0, 1, 135]) ?? "") &&
            [["seed", 11], ["view", "C"], ["image", "lake"], ["scale", 0.1], ["prediction", 2], ["arm", "D64"]].every(([k, v]) => /extra/.test(run(fullOnly, [...fullRows, { ...fullRows[0], [k]: v }], [0, 1, 135]) ?? "")) &&
            /extra/.test(run(fullOnly, [...fullRows, partRows[0]], [0, 1, 135]) ?? "") &&
            both.length === 20
        );
    });

    // The cells.
    T("cells: the counts, the true pose's steps and the partial errors of a small set", () => {
        const r = (over) => ({ ...goodP, prediction: 5, ok: true, loss: null, cls: "right", clsSens: "right", e: 0.2, eIn: 0.1, ...over });
        const t = cellsOf([r({ prediction: 0 }), r({}), r({ cls: "large", clsSens: "small", e: 4.9, eIn: 0.3 }), r({ cls: "large", clsSens: "large", e: 6, eIn: null }), r({ cls: "small", clsSens: "small", e: 1, eIn: 0.2 }), r({ prediction: 0, ok: false, loss: "poor-fit", cls: null, clsSens: null, e: null, eIn: null })]);
        const c = sumCells(t, { image: "pinball", arm: goodP.arm, kind: "partial" });
        return c.steps === 6 && c.accepted === 5 && c.right === 2 && c.large === 2 && c.largeSens === 1 && c.small === 1 && c.smallSens === 2 && c.trueSteps === 2 && c.trueRight === 1 && c.e.join() === "0.2,0.2,1,4.9,6" && c.eIn.join() === "0.1,0.1,0.2,0.3" && c.noTable === 0;
    });
    T("times: p50 and p95 are the sorted values' elements at min(n - 1, floor(p n))", () => {
        const c = timesOf(Array.from({ length: 20 }, (_, i) => ({ ...time, ms: 20 - i }))).get("pinball|D|0.45");
        return c?.p50 === 11 && c.p95 === 20 && c.n === 20;
    });

    // The verdict. A fabricated counted set in which every arm passes on every image, then one fault at a time.
    const plan = PLANS.counted;
    const world = (change = () => {}) => {
        const cells = new Map();
        const times = new Map();
        const put = (o) => cells.set([o.image, o.arm, o.kind, o.scale, o.fraction, o.direction].join("|"), { e: [], eIn: [], ...Object.fromEntries(COUNTS.map((k) => [k, 0])), small: 0, smallSens: 0, ...o });
        for (const image of IMAGE_NAMES) for (const arm of COUNTED_ARMS) {
            for (const scale of plan.full.scales) {
                put({ image, arm, kind: "full", scale, fraction: null, direction: null, steps: 1370, accepted: 700, right: 690, large: arm === "D" ? 1 : 0, largeSens: arm === "D" ? 1 : 0, trueSteps: 10, trueRight: 10, noTable: 0 });
                times.set(`${image}|${arm}|${scale}`, { p50: 1, p95: 2, n: 274 });
            }
            for (const scale of plan.partial.scales) for (const fraction of plan.partial.fractions) for (const direction of plan.partial.directions) put({ image, arm, kind: "partial", scale, fraction, direction, steps: 548, accepted: 400, right: arm === "D" ? 300 : 301, large: 0, largeSens: 0, trueSteps: 4, trueRight: 4, noTable: 0 });
        }
        const cell = (image, arm, kind, scale, fraction = null, direction = null) => cells.get([image, arm, kind, scale, fraction, direction].join("|"));
        change(cell, (image, arm, scale) => times.get(`${image}|${arm}|${scale}`), cells);
        return verdictOf(cells, times, IMAGE_NAMES, plan);
    };
    const of = (v, arm) => v.arms.find((a) => a.arm === arm);
    const only = (v, arm, text) => of(v, arm).verdict === "FAIL" && of(v, arm).failed.map((f) => `${f.n} ${f.image} ${f.at.join("+")}`).join() === text && v.arms.filter((a) => a.arm !== arm).every((a) => a.verdict === "PASS");
    T("verdict: a clean set: the three arms pass, the control has no verdict, and D64, the simplest change, comes first", () => {
        const v = world();
        return v.arms.map((a) => `${a.arm} ${a.verdict}`).join() === "D64 PASS,G0 PASS,G PASS" && v.first === "D64";
    });
    T("verdict: condition 1, one right fit fewer than D's at 0.45 fails, as many passes", () => only(world((c) => (c("lake", "G", "full", 0.45).right = 689)), "G", "1 lake 0.45") && of(world((c) => (c("lake", "G", "full", 0.45).right = 690)), "G").verdict === "PASS");
    T("verdict: condition 1 above 0.45, 27 fewer of 1,370 passes and 28 fails, at 0.60, 0.80 and 1.00", () => [0.6, 0.8, 1].every((s) => of(world((c) => (c("flowers", "G0", "full", s).right = 663)), "G0").verdict === "PASS" && only(world((c) => (c("flowers", "G0", "full", s).right = 662)), "G0", `1 flowers ${s}`)));
    T("verdict: condition 2 sums full and partial steps: D's 41 (above the 33 that 0.1% allows) allow 41 and not 42, in each reading on its own", () => {
        const f = (k, m) =>
            world((c) => {
                c("alterra", "D", "full", 0.1)[k] += 27;
                c("alterra", "D64", "partial", 0.3, "1/2", "up")[k] = m;
            });
        return of(f("large", 41), "D64").verdict === "PASS" && only(f("large", 42), "D64", "2 alterra primary") && of(f("largeSens", 41), "D64").verdict === "PASS" && only(f("largeSens", 42), "D64", "2 alterra sensitivity");
    });
    T("verdict: condition 2's tolerance is 0.1% of the arm's accepted fits, full and partial together, rounded down", () => {
        // 14 full cells of 700 and 60 partial ones of 400: 33,800 accepted, 33 allowed with D at 0.
        const f = (extra, large) =>
            of(
                world((c) => {
                    for (const s of plan.full.scales) c("pinball", "D", "full", s).large = 0;
                    c("pinball", "G", "full", 0.1).accepted += extra;
                    c("pinball", "G", "partial", 1, "1/3", "left").large = large;
                }),
                "G",
            ).verdict;
        return f(0, 33) === "PASS" && f(0, 34) === "FAIL" && f(199, 34) === "FAIL" && f(200, 34) === "PASS";
    });
    T("verdict: condition 3, the arm's smallest all-right scale larger than D's fails, as small passes, D with none holds, the arm with none where D has one fails", () => {
        const miss = (arm, s) => (c) => (c("tower", arm, "full", s).trueRight = 9);
        return only(world(miss("G0", 0.15)), "G0", "3 tower 0.2") && of(world((c) => [miss("D", 0.15), miss("G0", 0.15)].forEach((m) => m(c))), "G0").verdict === "PASS" && of(world((c) => [miss("D", 1), miss("G0", 1)].forEach((m) => m(c))), "G0").verdict === "PASS" && only(world((c) => [miss("D", 0.15), miss("G0", 1)].forEach((m) => m(c))), "G0", "3 tower none");
    });
    T("verdict: condition 4, one right fit fewer than D's at one fraction on one image fails; as many at every fraction but no more over all fails the clause over all the images", () => {
        const one = world((c) => {
            for (const s of plan.partial.scales) for (const d of plan.partial.directions) c("lake", "G", "partial", s, "1/3", d).right = 300;
            c("lake", "G", "partial", 0.6, "1/3", "down").right = 299;
        });
        const none = world((c, _t, cells) => {
            for (const x of cells.values()) if (x.kind === "partial" && x.arm === "G") x.right = 300;
        });
        return only(one, "G", "4 lake 1/3") && of(none, "G").verdict === "FAIL" && of(none, "G").failed.map((f) => `${f.n} ${f.image}`).join() === "4 all images" && of(none, "G0").verdict === "PASS";
    });
    T("verdict: condition 5, 1.10 times D's p50 passes and a little more fails, at every scale", () => plan.full.scales.every((s) => of(world((_, t) => (t("lake", "D64", s).p50 = 1.1)), "D64").verdict === "PASS" && only(world((_, t) => (t("lake", "D64", s).p50 = 1.1000001)), "D64", `5 lake ${s}`)));
    T("verdict: an arm with no table on an image fails there, by name, and its missing fits fail the clause over all the images", () =>
        only(
            world((c, t, cells) => {
                for (const x of cells.values()) if (x.image === "flowers" && x.arm === "G0") Object.assign(x, { accepted: 0, right: 0, trueRight: 0, noTable: x.steps });
                for (const s of plan.full.scales) t("flowers", "G0", s).p50 = null;
            }),
            "G0",
            "table flowers no table,4 all images not more than D over all",
        ));
    T("verdict: with D64 failing, G0 comes first; with D64 and G0, G; with all three, none", () => {
        const f = (arms) => world((c) => arms.forEach((a) => (c("lake", a, "full", 0.2).right = 0))).first;
        return f(["D64"]) === "G0" && f(["D64", "G0"]) === "G" && f(["D64", "G0", "G"]) === null;
    });
    T("verdict: the held-out image beside the development ones: the same verdict when both pass or both fail, else not", () => {
        const f = (...images) => of(world((c) => images.forEach((i) => (c(i, "G", "full", 0.2).right = 0))), "G").heldOut;
        return f().same === true && f("lake", "lighthouse").same === true && f("lighthouse").same === false && f("lighthouse").verdict === "FAIL" && f("lake").same === false && f("lake").development === "FAIL";
    });
    T("verdict: a missing cell or time is an error, never a pass", () => throws(() => verdictOf(new Map(), new Map(), IMAGE_NAMES, plan), /no cell|no time/) && throws(() => world((_c, _t, cells) => cells.delete([...cells.keys()].find((k) => k.startsWith("tower|G|partial")))), /no cell/));
    T("the choice: dropped pairs left out; the most partial right fits; ties by the higher f, then the larger c; none left, f = 25 and c = sp48", () => {
        const e = (f, c, ok, partialRight) => ({ f, c, ok, partialRight });
        const pick = (v) => {
            const x = chooseOptions(v);
            return x ? `${x.f}/${x.c}${x.defaulted ? "!" : ""}` : "none";
        };
        return pick([e(25, 0, true, 10), e(5, 0, true, 12), e(1, 1, false, 99)]) === "5/0" && pick([e(1, 1, true, 12), e(5, 0, true, 12)]) === "5/0" && pick([e(5, 0, true, 12), e(5, 0.5, true, 12), e(1, 1, true, 12)]) === "5/0.5" && pick([e(1, 1, false, 1), e(5, 0, false, 2)]) === "25/1!";
    });
    T("arms: names parse to their rules; G0 and G need the chosen options", () => armSpec("G0/5/0.5")?.f === 5 && armSpec("G/1/1")?.c === 1 && armSpec("G0/5/0.25") === null && armSpec("G0/3/0") === null && armSpec("G0", { G0: [5, 0.5] })?.f === 5 && armSpec("G", { G: null }) === null && armSpec("D64")?.kind === "D64");

    // The readings.
    T("readings: each is printed for every image and arm, every column, with no hole", () => {
        const tp = { images: ["pinball", "lake"], arms: ["D", "G"], full: { scales: [0.45, 1], views: ["A"], seeds: [6] }, partial: { scales: [0.45], views: ["A"], seeds: [6], fractions: ["3/4", "1/2", "1/3"], directions: Object.keys(DIRECTIONS) } };
        const R = [];
        const M = [];
        for (const image of tp.images) for (const arm of tp.arms) {
            for (const scale of tp.full.scales) for (const prediction of [0, 1]) {
                R.push({ ...good, scale, image, arm, prediction });
                M.push({ ...time, scale, image, arm, prediction });
            }
            for (const fraction of tp.partial.fractions) for (const direction of tp.partial.directions) R.push({ ...goodP, image, arm, fraction, direction, prediction: 0 });
        }
        const facts = Object.fromEntries(tp.images.map((i) => [i, { D: T0.facts.D, G: T0.facts["G/1/0"] }]));
        const lists = Object.fromEntries(tp.images.map((i) => [i, { 25: { windows: 1, candidates: 1, cells: 1 } }]));
        const Lr = readings(cellsOf(R), timesOf(M), facts, lists, tp);
        const sections = Lr.join("\n").split(/^== /m).slice(1);
        const fullT = ["F1a", "F1b", "F1c", "F2a", "F2b", "F2c", "F2d", "F3", "F5a", "F5b", "F5c", "F5d", "F6a", "F6b", "F6c", "F6d", "F6e", "F6f"];
        const partT = ["P1a", "P1b", "P1c", "P2a", "P2b", "P2c", "P2d", "P4a", "P4b", "P4c", "P4d", "P6a", "P6b", "P6c", "P6d", "P6e", "P6f"];
        const lines = (t) => sections.find((x) => x.startsWith(`${t}.`))?.split("\n").map((l) => l.trim().split(/\s+/)) ?? [];
        const fullOk = fullT.every((t) => tp.images.every((i) => tp.arms.every((a) => lines(t).filter((l) => l[0] === i && l[1] === a && l.length === 2 + tp.full.scales.length + 1).length === 1)));
        const partOk = partT.every((t) => tp.images.every((i) => tp.arms.every((a) => lines(t).filter((l) => l[0] === i && l[1] === a && l.length === 3 + 12 + 3 + 1).length === 2)));
        return fullOk && partOk && sections.some((x) => x.startsWith("7.")) && !/NaN|undefined/.test(Lr.join("\n"));
    });
    T("replay: equal rows pass; another ok, loss, error by one bit, a row #306 has not, or another count, is refused", () => {
        const mine = { scale: 0.1, image: "pinball", arm: "D", seed: 11, view: "E", fraction: null, direction: null, prediction: 4, ok: true, loss: null, e: 0.3 };
        const theirs = (o = {}) => new Map([["0.1|pinball|11|E|4", { ok: true, loss: null, e: 0.3, ...o }]]);
        const f = (m, t = {}) => replayRefusal([{ ...mine, ...m }], theirs(t));
        return f({}) === null && /ok/.test(f({ ok: false }) ?? "") && /loss/.test(f({ ok: false, loss: "poor-fit" }, { ok: false, loss: "too-few-patches" }) ?? "") && /\be\b/.test(f({ e: 0.3 + 2 ** -54 }) ?? "") && /no such/.test(f({ view: "C" }) ?? "") && /rows/.test(replayRefusal([mine, mine], theirs()) ?? "");
    });
    T("plans: 52,060 steps per arm and image in the counted run, 1,249,440 in all; the replay 76,720; --dev 822,000, on views C and E, seed 11, without the lighthouse", () => {
        const c = stepsOf(PLANS.counted);
        const d = PLANS.dev;
        return c.full === 19180 && c.partial === 32880 && c.both === 52060 && c.all === 1249440 && stepsOf(PLANS.replay).all === 76720 && stepsOf(d).all === 822000 && [d.full, d.partial].every((p) => p.views.join() === "C,E" && p.seeds.join() === "11") && !d.images.includes("lighthouse") && !PLANS.replay.images.includes("lighthouse") && d.arms.length === 20;
    });
    T("timing: the collection before a timed step frees what the step before it left", () => {
        const held = () => process.memoryUsage().heapUsed;
        const leave = () => Array.from({ length: 1 << 18 }, (_, k) => ({ k })).length && held();
        collect();
        const before = held();
        const full = leave();
        collect();
        return full - before > 4e6 && held() - before < 1e6;
    });
    T("the output folder must be inside the main checkout's _reports/", () => outsideReports(join(mainReports(), "x", "run")) === false && outsideReports(join(ROOT, "docs")) && outsideReports(mainReports()) && outsideReports(join(mainReports(), "..", "examples")));

    if (fails.length) {
        console.error(`self-test: ${fails.length} of ${n} failed`);
        process.exit(1);
    }
    console.log(`self-test: passed, ${n} checks`);
}

const MODES = { "--self-test": selfTest, "--replay": replayMode, "--dev": () => sweepMode("dev", devCheck), "--out": () => sweepMode("counted"), "--time": timeMode, "--analyse": analyseMode };
if (!isMainThread && workerData?.tool === SCRIPT_REL) await workerMain();
else if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await (MODES[process.argv[2]] ?? (() => fail(`one of ${Object.keys(MODES).join(", ")}`)))();
