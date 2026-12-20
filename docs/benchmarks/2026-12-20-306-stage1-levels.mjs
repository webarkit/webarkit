/*
 *  2026-12-20-306-stage1-levels.mjs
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
 * #306, M15's Stage 1: which pyramid levels a target's tracking patches are cut from. Five arms, on
 * synthetic frames of four images, one of them held out. **It adopts nothing.** The registration and
 * the results are the record's (`2026-12-20-306-m15-stage1-levels.md`).
 *
 *     T=docs/benchmarks/2026-12-20-306-stage1-levels.mjs
 *     node --experimental-transform-types $T --self-test
 *     node --experimental-transform-types $T --replay <#303's signals.jsonl>
 *     node --experimental-transform-types $T --dev <dir>
 *     node --experimental-transform-types $T --out <dir>
 *     node --experimental-transform-types $T --time <dir>
 *     node $T --analyse <dir>
 *
 * **The arms** (`armTables`): D, today's defaults; C3 and C5, 48 patches from levels 3 to 5 and 5 to
 * 7; B, 24 fine and 24 coarse in one table; S, four tables, one per octave, of which a step uses the
 * one that fits its prediction's scale (`bandOf`). Every table is `selectPatches`' own choice, on a
 * pyramid whose levels below the arm's are zeros (`cut`).
 *
 * **One loop** (`sweepCell`) makes every row of `--replay`, `--dev` and `--out`, one scale and image
 * at a time, in worker threads: a step depends on its own inputs only. `--dev` is the counted run on
 * frames already read, and `--time` and `--analyse` read its folder as they read the counted one's,
 * so that nothing in the counted run is executed for the first time.
 *
 * **The held-out image** (`flowers`) is refused by `readImage` until the registration is committed.
 *
 * **Alterra's licence is not stated:** it is read from the history into a temporary folder, removed
 * at once, and nothing made from its pixels is written but numbers.
 *
 * `--out` and `--dev` write `rows.jsonl` (a header, then one row per step) and `run-summary.json`;
 * `--time` writes `timing.jsonl` and `time-summary.json`; `--analyse` writes `readings.txt` and
 * `verdict.txt`, all under the main checkout's `_reports/`.
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { cpus, tmpdir } from "node:os";
import { dirname, join, relative, resolve, isAbsolute } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { predictionLabels } from "./2026-12-10-290-stage1-sweep.mjs";
import { TODAY, apparentScale } from "./2026-12-10-290-stage1-forms.mjs";
import { SCALES, classOf, pct } from "./2026-12-11-294-sweep-scales.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DAY = "2026-12-20";
const SCRIPT_REL = `docs/benchmarks/${DAY}-306-stage1-levels.mjs`;
const RECORD_REL = `docs/benchmarks/${DAY}-306-m15-stage1-levels.md`;
const INPUTS = [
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
    "packages/nft-tracker/src/tracker.ts",
    "packages/nft-tracker/bin/image.mjs",
];

/** #294's eleven scales and the three above them. */
export const SCALES14 = [...SCALES, 0.6, 0.8, 1];
/** The arms, the control first and then the simplest change first. */
export const ARMS = ["D", "C3", "C5", "B", "S"];
/** S's bands: the first level of each. */
const BANDS = [0, 3, 6, 9];
const N_PREDICTIONS = 137;
/** The views, by their name in the rows: A and B are #303's, C and E this run's. */
const VIEWS = {
    A: { deg: -10, perspective: [-0.0004, 0.0003], shift: [3.3, -2.7] },
    B: { deg: 25, perspective: [0.0002, 0.0006], shift: [-4.6, 1.8] },
    C: { deg: 18, perspective: [0.0005, -0.0002], shift: [2.6, 3.1] },
    E: { deg: -22, perspective: [-0.0003, -0.0005], shift: [-3.4, -2.3] },
};
/** The images. `sha256` is the file's; a file with another is refused. */
const IMAGES = {
    pinball: { path: "packages/nft-tracker/ground-truth/fixtures/pinball-target-640.pgm", sha256: "1c82be7f22b00e04a9d878912955330e6f6a212f07da668f4ec7c94e760487e3", width: 512, height: 640 },
    alterra: { commit: "cdb130d0cdc62fdb0fd7b4e3efaf9724f37b1fa5", path: "trackables/Alterra_Ticket_1.jpg", sha256: "59e891a140418613f3c74b105c5cf1e227e111d55803f446862c1e6baff481db", width: 640, height: 480 },
    lake: { path: "examples/images/fusine-frozen-lake.jpg", sha256: "a47ace2d878b5a781462ea836fc058fa6047f8cbdde27fa2dca9eac485c9f5ac", width: 640, height: 480 },
    flowers: { path: "examples/images/bluebells-flower-bed.jpg", sha256: "f6147e485783185d5d2369eb6a934624c61b16befbcccaa73078a3aff540b7c6", width: 640, height: 480 },
};
export const IMAGE_NAMES = Object.keys(IMAGES);
export const HELD_OUT = "flowers";
const MAX_SIDE = 640;
const TMP_PREFIX = "webarkit-306-";
/** The development tables: patches and `tableSha`. S's band 0 is D and its band 3 is C3. */
const EXPECTED_TABLES = Object.fromEntries(Object.entries({
    pinball: {
        D: [48, "7dd323212455f592e2e84766dfce7d38906718fb0d21982245acd5ec25ec0c42"],
        C3: [48, "93a756983d59b228dda2fb798487a5c3c07c56da8063061607610427a0ce7cf6"],
        C5: [48, "f22167255b0b8a9f57796a3c15395665f91d56f8da3aa18bf42ea8e4621c62a7"],
        B: [48, "bb0ac96cb5a78f5423b4719c18cc638f546f08b79c347f778ee35ba7903988bf"],
        S0: [48, "7dd323212455f592e2e84766dfce7d38906718fb0d21982245acd5ec25ec0c42"],
        S3: [48, "93a756983d59b228dda2fb798487a5c3c07c56da8063061607610427a0ce7cf6"],
        S6: [48, "24be593f5641f31d2130fe1df8f1e7c841f7b242c4f3a4644d3e626177215878"],
        S9: [45, "c12bcdb91b716654411d795dfc51a2c23ba8429efe5e60a0b62875e6c697fdbf"],
    },
    alterra: {
        D: [48, "07984ad4585744e84c8b3efc09636c66e3e4b79c5f58077fe37ef5f98d9868d1"],
        C3: [48, "8f3944aae0a02a9f665bc1b2788f3cee5b15ce22101ef02966d309f90eecf4bb"],
        C5: [48, "e2e8cb1caff61e078a329ce2adaddf4387326f55061c2ec0acc409c8721fc795"],
        B: [48, "5d5e8868fe19f54af223eff45acd25226067fb9aba7b7c6230ae8b4339e7d72f"],
        S0: [48, "07984ad4585744e84c8b3efc09636c66e3e4b79c5f58077fe37ef5f98d9868d1"],
        S3: [48, "8f3944aae0a02a9f665bc1b2788f3cee5b15ce22101ef02966d309f90eecf4bb"],
        S6: [48, "5f8eedc55d1f7883a09ceb67fb72a8ea09e64b933082b2b01c40db73e5742889"],
        S9: [45, "481bb53dd470c999553bb9f70e06aeaa0d8c07e101b9b0aa865b7c18eb2fa772"],
    },
    lake: {
        D: [39, "4173b53de97e9a038edac9908dd9904257977b6a646885d146606fce1f16d543"],
        C3: [39, "d5670bd18f47d214b320d0ab616f11e41bce3efc3ba7e9104d3c5aa2797c6d4b"],
        C5: [35, "ff3561f73b75e83ee62d5730fa6645f3ad668d21e9a2e01837e3d60ae4c07f5b"],
        B: [46, "f0e8eb946ee65fa4d7f687d03508b35b07353e35d876a4700e144ad486b7ea39"],
        S0: [39, "4173b53de97e9a038edac9908dd9904257977b6a646885d146606fce1f16d543"],
        S3: [39, "d5670bd18f47d214b320d0ab616f11e41bce3efc3ba7e9104d3c5aa2797c6d4b"],
        S6: [35, "12edb22192ae1a7d1b57d107a4fb13cc18682b4155470b29aacb1129e32ed808"],
        S9: [22, "79801229bc907eb965a12b0ed47ea5eaba1c21ce822cf8d24d141fd896b0e88b"],
    },
}).map(([image, t]) => [image, Object.fromEntries(Object.entries(t).map(([k, [patches, sha]]) => [k, { patches, sha }]))]));
/** The maintainer's development figures: right / accepted / large (primary), one cell per scale. `--dev` must give them exactly. */
const DEV_EXPECTED = `
pinball D  10/23/1 124/141/3 191/205/8 233/244/6 254/263/6 267/278/2 283/290/4 286/289/1 299/304/4 305/306/0 310/313/1 302/304/0 300/301/0 299/299/0
pinball C3 191/202/1 288/299/3 321/336/1 339/344/0 345/345/0 344/344/0 343/343/0 339/339/0 335/335/0 335/337/0 331/331/0 322/322/0 308/308/0 292/292/0
pinball C5 291/293/1 352/352/0 356/356/0 356/356/0 356/356/0 356/356/0 356/356/0 356/356/0 356/356/0 354/354/0 343/347/0 326/328/0 308/308/0 296/296/0
pinball B  211/235/9 319/322/2 344/344/0 344/344/0 341/341/0 339/339/0 340/340/0 337/337/0 341/341/0 338/338/0 336/336/0 319/319/0 305/305/0 292/292/0
pinball S  356/356/0 354/354/0 356/356/0 348/353/0 348/348/0 344/344/0 343/343/0 339/339/0 335/335/0 335/337/0 331/332/1 302/304/0 300/301/0 299/299/0
alterra D  0/0/0 0/0/0 0/46/1 13/127/5 81/178/5 100/204/3 160/223/1 170/238/6 206/229/2 233/248/1 259/275/5 288/289/0 298/299/0 296/299/1
alterra C3 174/216/26 264/287/5 305/313/5 333/333/0 326/326/0 328/328/0 335/335/0 322/322/0 327/327/0 327/327/0 321/322/0 321/321/0 314/314/0 304/304/0
alterra C5 273/300/24 341/349/8 365/365/0 365/366/0 376/376/0 365/365/0 372/372/0 380/380/0 371/371/0 364/364/0 354/356/0 323/323/0 308/308/0 292/292/0
alterra B  219/224/1 278/281/1 318/318/0 319/321/2 315/316/1 311/311/0 306/306/0 309/309/0 314/314/0 319/319/0 322/322/0 312/312/0 296/296/0 288/288/0
alterra S  347/347/0 355/355/0 364/364/0 374/374/0 326/326/0 328/328/0 335/335/0 322/322/0 327/327/0 327/327/0 321/322/0 288/289/0 298/299/0 296/299/1
lake    D  0/0/0 0/0/0 0/1/0 2/11/0 9/24/0 23/45/0 36/64/0 46/75/0 70/93/0 90/111/0 122/142/0 231/241/0 283/287/0 287/293/0
lake    C3 18/49/11 160/228/6 281/322/5 312/334/2 331/344/0 343/353/0 346/351/0 350/355/0 348/352/0 346/352/0 344/348/0 330/330/0 308/308/0 302/302/0
lake    C5 230/284/8 336/345/0 357/360/0 352/355/0 353/355/0 351/354/0 352/355/0 354/354/0 350/352/0 343/346/0 336/338/0 320/320/0 306/306/0 292/292/0
lake    B  96/215/16 284/318/0 333/348/0 336/354/0 332/352/0 331/347/0 325/335/0 325/335/0 316/325/0 313/320/0 316/325/0 306/311/0 296/296/0 292/292/0
lake    S  351/351/0 344/349/0 351/351/0 345/351/0 332/344/0 343/353/0 346/351/0 350/355/0 348/352/0 346/352/0 341/344/0 231/241/0 283/287/0 287/293/0
`.trim().split("\n").map((l) => l.trim().split(/\s+/).join(" "));
/** SHA-256 of #303's counted `signals.jsonl`, header included (its record). */
const SIGNALS303_SHA = "d54f85aab347a4ee2ec2bd3196c0931135ae93d4bbdb52d8e9fc9703e6bf384f";
/** Each run. `timeSeed` is the timing run's one seed. */
export const PLANS = {
    replay: { scales: SCALES, images: ["pinball", "alterra"], arms: ["D"], views: ["A", "B"], seeds: [6, 7, 8, 9, 10] },
    dev: { scales: SCALES14, images: ["pinball", "alterra", "lake"], arms: ARMS, views: ["A", "B"], seeds: [6, 7], timeSeed: 6 },
    counted: { scales: SCALES14, images: IMAGE_NAMES, arms: ARMS, views: ["C", "E"], seeds: [11, 12, 13, 14, 15], timeSeed: 11 },
};
/** Worker threads, one scale of one image each. */
const THREADS = 6;

function fail(why) {
    console.error(`306-stage1-levels: ${why}`);
    process.exit(1);
}
export const cellKey = (image, arm, scale) => `${image}|${arm}|${scale}`;
const git = (...a) => execFileSync("git", a, { cwd: ROOT, maxBuffer: 1 << 28 }).toString().trim();
const shaOf = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sha = (abs) => shaOf(readFileSync(abs));

/** #303's `loadModules` (`2026-12-18-303-stage1b-aall.mjs`, not exported), without what this tool does not use. */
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
/** #303's `tableSha` (not exported): SHA-256 of what the tracker reads of a target, the scale step and the patch table, scores apart. */
function tableSha({ patches: p, scaleStep }) {
    const u16 = (a) => Buffer.from(Array.from(a).flatMap((x) => [x & 255, x >> 8]));
    return shaOf(Buffer.concat([Buffer.from(JSON.stringify([p.count, p.patchSize, scaleStep])), u16(p.left), u16(p.top), Buffer.from(p.level), Buffer.from(p.pixels)]));
}
/** The main checkout's `_reports/` (#303's `mainReports` and `outsideReports`, not exported). */
const mainReports = () => join(dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir")), "_reports");
const outsideReports = (dir) => {
    const rel = relative(mainReports(), resolve(dir));
    return rel === "" || rel.startsWith("..") || isAbsolute(rel);
};

// --- the images ---------------------------------------------------------------------------------

/** Whether the registration is committed at `HEAD`. */
const registrationCommitted = () => git("ls-tree", "HEAD", "--", RECORD_REL) !== "";
/** Why an image may not be read yet, or null. */
export function heldOutRefusal(name, registered = registrationCommitted) {
    return name === HELD_OUT && !registered() ? `${name} is held out: ${RECORD_REL} is not committed` : null;
}
/** An image as the tracker's grey pixels, its file's SHA-256 and its size checked. Alterra's bytes pass through a temporary folder. */
function readImage(mods, name, { registered = registrationCommitted, sha256 = IMAGES[name].sha256 } = {}) {
    const held = heldOutRefusal(name, registered);
    if (held) throw new Error(held);
    const I = IMAGES[name];
    const bytes = I.commit ? execFileSync("git", ["cat-file", "blob", `${I.commit}:${I.path}`], { cwd: ROOT, maxBuffer: 1 << 28 }) : readFileSync(join(ROOT, I.path));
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

// --- the arms -----------------------------------------------------------------------------------

const PATCH_SIZE = 16;
/**
 * A table of at most `n` patches from the pyramid's levels `from` to `to`: the levels below `from`
 * are zeros, so that their windows score 0 and `selectPatches` itself takes none of them. Null when
 * it refuses for too few patches; any other refusal is an error.
 */
export function cut({ idx }, image, n, from, to, minScore) {
    const built = idx.buildFramePyramid(image, { levels: to + 1, scaleStep: idx.DEFAULT_SCALE_STEP });
    if (!built.ok) throw new Error(`buildFramePyramid: ${built.reason}`);
    const levels = built.pyramid.levels.map((l, i) => (i < from ? { ...l, data: new Uint8Array(l.data.length) } : l));
    const minSpacing = Math.round(0.75 * Math.sqrt((image.width * image.height) / n));
    const r = idx.selectPatches({ scaleStep: built.pyramid.scaleStep, levels }, { patchSize: PATCH_SIZE, maxPatches: n, minScore, minSpacing });
    if (!r.ok) {
        if (r.reason === "too-few-patches") return null;
        throw new Error(`selectPatches: ${r.reason}`);
    }
    if (r.patches.level.some((l) => l < from || l > to)) throw new Error(`a patch outside levels ${from} to ${to}`);
    return r.patches;
}
/** Two tables as one, `a`'s patches first. */
export function joined(a, b) {
    const both = (k) => {
        const out = new a[k].constructor(a[k].length + b[k].length);
        out.set(a[k]);
        out.set(b[k], a[k].length);
        return out;
    };
    return { patchSize: a.patchSize, count: a.count + b.count, score: both("score"), left: both("left"), top: both("top"), level: both("level"), pixels: both("pixels") };
}
/** The arms' tables on an image, as tracking targets: null for an arm that has none, and S's by band, a refused band left out. */
export function armTables(mods, image) {
    const target = (t) => t && mods.tf.trackTarget(t, mods.idx.DEFAULT_SCALE_STEP);
    const D = target(cut(mods, image, 48, 0, 2, 25));
    if (!D) throw new Error("D's table is refused: the image cannot be read");
    const coarse = Object.fromEntries(BANDS.slice(1).map((b) => [b, target(cut(mods, image, 48, b, b + 2, 0.5))]));
    const [fine, half] = [cut(mods, image, 24, 0, 2, 25), cut(mods, image, 24, 5, 7, 0.5)];
    return {
        D,
        C3: coarse[3],
        C5: target(cut(mods, image, 48, 5, 7, 0.5)),
        B: fine && half ? target(joined(fine, half)) : null,
        S: Object.fromEntries([[0, D], ...Object.entries(coarse)].filter(([, t]) => t)),
    };
}
/** An image's tables as facts: `{ patches, levels, sha }`, S's as S0, S3, S6 and S9; null for one that is refused. */
function tableFacts(tables) {
    const { S, ...one } = tables;
    const fact = (t) => {
        if (!t) return null;
        const levels = {};
        for (const l of t.patches.level) levels[l] = (levels[l] ?? 0) + 1;
        return { patches: t.patches.count, levels, sha: tableSha(t) };
    };
    return Object.fromEntries([...Object.entries(one), ...BANDS.map((b) => [`S${b}`, S[b] ?? null])].map(([k, t]) => [k, fact(t)]));
}
/** The patches of the table a row's step used, from the facts by image: 0 where the arm has none. */
const patchesIn = (facts) => (image, arm, band) => facts[image]?.[arm === "S" ? `S${band}` : arm]?.patches ?? 0;
/** An image with its tables, the development ones' hashes checked. */
function describe(mods, name) {
    const image = readImage(mods, name);
    const tables = armTables(mods, image);
    const facts = tableFacts(tables);
    for (const [k, want] of Object.entries(EXPECTED_TABLES[name] ?? {})) {
        if (facts[k]?.patches !== want.patches || facts[k]?.sha !== want.sha) throw new Error(`${name}'s table ${k} is ${facts[k]?.patches} patches, ${facts[k]?.sha}, not ${want.patches}, ${want.sha}`);
    }
    return { name, image, tables, facts };
}
/** S's band for a prediction's scale `s`: of the bands there are, the largest whose own scale, `step^-b`, is at least `s`; 0 when none is, or when `s` is not usable. */
export function bandOf(s, bands, step) {
    if (!(Number.isFinite(s) && s > 0)) return 0;
    return bands.reduce((best, b) => (b > best && step ** -b >= s * (1 - 1e-9) ? b : best), 0);
}
/** One step of an arm: `{ band, r }`, `r` null where the arm has no table. S's choice of its band is part of it. */
export function stepOf({ tf, sw, idx }, arm, tables, frame, start, centre) {
    let band = null;
    let table = tables[arm];
    if (arm === "S") {
        band = bandOf(apparentScale(start, centre[0], centre[1]), Object.keys(table).map(Number), idx.DEFAULT_SCALE_STEP);
        table = table[band];
    }
    return { band, r: table ? tf.trackFrame(frame, table, null, start, sw.SHIPPED_OPTIONS, null) : null };
}

// --- the frames, the error and the loop ---------------------------------------------------------

/** The frame's size at a scale. */
export function frameOf({ width, height }, scale) {
    const [long, short] = scale <= 0.45 ? [360, 270] : [960, 720];
    return width > height ? { width: long, height: short } : { width: short, height: long };
}
/** The error's 64 points: the centres of an 8 x 8 grid of the image, target px, row by row. */
export function gridPoints({ width, height }) {
    return Array.from({ length: 64 }, (_, k) => [(((k % 8) + 0.5) / 8) * width - 0.5, ((Math.floor(k / 8) + 0.5) / 8) * height - 0.5]);
}
const rmsBetween = (wf, points, A, B) => {
    let s = 0;
    for (const [x, y] of points) {
        const [ax, ay] = wf.project(A, x, y);
        const [bx, by] = wf.project(B, x, y);
        s += (ax - bx) ** 2 + (ay - by) ** 2;
    }
    return Math.sqrt(s / points.length);
};
/** The error: RMS, frame px, between where `A` and `B` put the grid's points. */
export const gridError = (wf, image, A, B) => rmsBetween(wf, gridPoints(image), A, B);

/** An image's own centre, target level-0 px. */
const centreOf = (image) => [(image.width - 1) / 2, (image.height - 1) / 2];
/** A view's homography at a scale. */
const viewOf = (wf, image, scale, v) => wf.view({ target: image, frame: frameOf(image, scale), scale, angle: (v.deg * Math.PI) / 180, perspective: v.perspective, shift: v.shift });
/** #303's `aboutOf` (not exported): `E` applied in the frame about the image centre's place under `H`. */
function aboutOf(wf, image, E, H) {
    const [cx, cy] = wf.project(H, ...centreOf(image));
    return wf.mat3Mul(wf.mat3Mul(wf.translation(cx, cy), wf.mat3Mul(E, wf.translation(-cx, -cy))), H);
}
const LABELS = predictionLabels();
const render = ({ sw, wf }, image, H, scale, seed) => wf.renderWarp(image, H, { ...sw.RENDER, ...frameOf(image, scale), seed });
/** Whether two steps' results are the same, bit for bit. */
const sameStep = (a, b) => a.ok === b.ok && JSON.stringify([a.loss, a.stats, [...a.outcomes]]) === JSON.stringify([b.loss, b.stats, [...b.outcomes]]) && (!a.ok || a.H.every((x, i) => Object.is(x, b.H[i])));

/**
 * The loop, one scale of one image `d` (`{ name, image, tables }`): arm, seed, view, prediction, in
 * that order, one row each. With `d.points303`, each accepted fit's error at those points too
 * (`e303`). Throws when S at band 0 is not D.
 */
export function sweepCell(mods, { d, scale, arms, views, seeds, predictions = null }) {
    const { sw, wf } = mods;
    const errors = sw.shippedSweepErrors();
    if (errors.length !== N_PREDICTIONS || LABELS.length !== N_PREDICTIONS) throw new Error(`${errors.length} predictions, ${LABELS.length} labels`);
    const centre = centreOf(d.image);
    const steps = [];
    for (const seed of seeds) for (const view of views) {
        const H = viewOf(wf, d.image, scale, VIEWS[view]);
        const frame = render(mods, d.image, H, scale, seed);
        for (const k of predictions ?? errors.keys()) steps.push({ seed, view, k, H, frame, start: aboutOf(wf, d.image, errors[k], H), D: null });
    }
    const rows = [];
    for (const arm of arms) for (const x of steps) {
        const { band, r } = stepOf(mods, arm, d.tables, x.frame, x.start, centre);
        const where = `scale ${scale} ${d.name} ${arm} seed ${x.seed} view ${x.view} prediction ${x.k}`;
        if (arm === "D") x.D = r;
        if (band === 0 && !sameStep(r, x.D)) throw new Error(`${where}: S at band 0 is not D's step`);
        const ok = r !== null && r.ok;
        const e = ok ? gridError(wf, d.image, r.H, x.H) : null;
        if (ok && !Number.isFinite(e)) throw new Error(`${where}: error ${e}`);
        const s = r?.stats;
        const row = {
            scale,
            image: d.name,
            arm,
            seed: x.seed,
            view: x.view,
            prediction: x.k,
            label: LABELS[x.k],
            band,
            ok,
            loss: r === null ? "no-table" : ok ? null : r.loss,
            e,
            eTarget: ok ? e / scale : null,
            cls: ok ? classOf(e, scale, false) : null,
            clsSens: ok ? classOf(e, scale, true) : null,
            rms: s?.rmsError ?? null,
            inliers: s?.inliers ?? 0,
            observed: s?.observed ?? 0,
            unconverged: s?.unconverged ?? 0,
            lost: s?.lost ?? 0,
            rejected: s?.rejected ?? 0,
            culled: s?.culled ?? 0,
            failed: s?.failed ?? 0,
        };
        if (d.points303) row.e303 = ok ? rmsBetween(wf, d.points303, r.H, x.H) : null;
        rows.push(row);
    }
    return rows;
}

// --- the rows' checks ---------------------------------------------------------------------------

const KEYS = ["scale", "image", "arm", "seed", "view", "prediction", "label", "band", "ok", "loss", "e", "eTarget", "cls", "clsSens", "rms", "inliers", "observed", "unconverged", "lost", "rejected", "culled", "failed"];
const TIME_KEYS = ["scale", "image", "arm", "view", "prediction", "ms", "ok"];
/** The outcomes that add up to a table's patches. The sixth, any other alignment failure, is expected to be 0. */
const COUNTS = ["observed", "unconverged", "lost", "rejected", "culled", "failed"];
const LOSSES = ["too-few-patches", "fit-failed", "too-many-outliers", "poor-fit", "no-table"];
const keyText = (r) => `scale ${r.scale} ${r.image} ${r.arm} seed ${r.seed} view ${r.view} prediction ${r.prediction}`;
const isCount = (x) => Number.isInteger(x) && x >= 0;
/** What a row of either file says wrong of where it belongs, or null. */
function placeRefusal(r, keys) {
    if (Object.keys(r).join() !== keys.join()) return `keys ${Object.keys(r).join()}`;
    if (!SCALES14.includes(r.scale)) return `scale ${r.scale}`;
    if (!IMAGE_NAMES.includes(r.image)) return `image ${r.image}`;
    if (!ARMS.includes(r.arm)) return `arm ${r.arm}`;
    if (!Object.hasOwn(VIEWS, r.view)) return `view ${r.view}`;
    if (!(isCount(r.prediction) && r.prediction < N_PREDICTIONS)) return `prediction ${r.prediction}`;
    if (typeof r.ok !== "boolean") return `ok ${r.ok}`;
    return null;
}
/** Why a row cannot enter the readings, or null. `patchesOf(image, arm, band)` is the table's count, 0 where there is none. */
export function rowRefusal(r, patchesOf) {
    const why = placeRefusal(r, KEYS);
    if (why) return why;
    if (!isCount(r.seed)) return `seed ${r.seed}`;
    if (r.label !== LABELS[r.prediction]) return `label ${r.label}, prediction ${r.prediction} is ${LABELS[r.prediction]}`;
    if (r.arm === "S" ? !BANDS.includes(r.band) : r.band !== null) return `band ${r.band} on ${r.arm}`;
    if (r.ok ? r.loss !== null : !LOSSES.includes(r.loss)) return `loss ${r.loss}, ok ${r.ok}`;
    const patches = patchesOf(r.image, r.arm, r.band);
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
/** Why a timing row cannot, or null: `ms` is above 0, and null only where the arm has no table. */
export function timeRefusal(r, patchesOf) {
    const why = placeRefusal(r, TIME_KEYS);
    if (why) return why;
    const none = r.arm !== "S" && patchesOf(r.image, r.arm, null) === 0;
    return (none ? r.ms === null : Number.isFinite(r.ms) && r.ms > 0) ? null : `ms ${r.ms}`;
}
/** Exactly one row per declared scale, image, arm, seed, view and prediction, and no other; or the refusal. */
export function completeRefusal({ scales, images, arms, seeds, views, predictions = Array.from({ length: N_PREDICTIONS }, (_, k) => k) }, rows) {
    const left = new Set();
    for (const scale of scales) for (const image of images) for (const arm of arms) for (const seed of seeds) for (const view of views) for (const prediction of predictions) left.add(keyText({ scale, image, arm, seed, view, prediction }));
    const declared = new Set(left);
    for (const r of rows) {
        const key = keyText(r);
        if (!declared.has(key)) return `an extra row: ${key}`;
        if (!left.delete(key)) return `a row given twice: ${key}`;
    }
    return left.size ? `${left.size} missing rows, the first: ${[...left][0]}` : null;
}
/** Whether the control's rows are #303's shipped ones, in its order: the key, ok, loss, and each accepted fit's error at #303's points, exactly; or the first difference. */
export function replayRefusal(mine, theirs) {
    if (mine.length !== theirs.length) return `${mine.length} rows, #303 has ${theirs.length}`;
    for (let i = 0; i < mine.length; i++) {
        const [a, b] = [mine[i], theirs[i]];
        const differs = (what, x, y) => `row ${i + 1}, ${keyText(a)}: ${what} ${x}, #303's ${y}`;
        const key = keyText({ ...b, image: b.target.replace("-shipped", ""), arm: "D", view: "AB"[b.view] });
        if (keyText(a) !== key) return differs("the key", keyText(a), key);
        if (a.ok !== b.shipped.ok) return differs("ok", a.ok, b.shipped.ok);
        if (a.loss !== b.shipped.loss) return differs("loss", a.loss, b.shipped.loss);
        if (a.ok && !Object.is(a.e303, b.lifted.e)) return differs("the error", a.e303, b.lifted.e);
    }
    return null;
}

// --- the cells, the criterion and the readings --------------------------------------------------

/** The rows' counts by image, arm and scale, and over all scales (`all`). */
export function cellsOf(rows) {
    const cells = new Map();
    for (const r of rows) for (const scale of [r.scale, "all"]) {
        const key = cellKey(r.image, r.arm, scale);
        if (!cells.has(key)) cells.set(key, { steps: 0, accepted: 0, right: 0, large: 0, largeSens: 0, small: 0, smallSens: 0, trueSteps: 0, trueRight: 0, noTable: 0, errors: [], bands: {}, ...Object.fromEntries(COUNTS.map((k) => [k, 0])) });
        const c = cells.get(key);
        c.steps++;
        if (r.loss === "no-table") c.noTable++;
        if (r.ok) c.accepted++;
        if (r.cls === "right") {
            c.right++;
            c.errors.push(r.e);
        }
        if (r.cls === "large") c.large++;
        if (r.cls === "small") c.small++;
        if (r.clsSens === "large") c.largeSens++;
        if (r.clsSens === "small") c.smallSens++;
        if (r.prediction === 0) {
            c.trueSteps++;
            if (r.cls === "right") c.trueRight++;
        }
        if (r.band !== null) c.bands[r.band] = (c.bands[r.band] ?? 0) + 1;
        for (const k of COUNTS) c[k] += r[k];
    }
    for (const c of cells.values()) c.errors.sort((a, b) => a - b);
    return cells;
}
/** The step's time by image, arm and scale, and over all scales: p50 and p95 by #294's percentile rule; null where there is no table. */
export function timesOf(rows) {
    const ms = new Map();
    for (const r of rows) for (const scale of [r.scale, "all"]) {
        const key = cellKey(r.image, r.arm, scale);
        if (!ms.has(key)) ms.set(key, []);
        if (r.ms !== null) ms.get(key).push(r.ms);
    }
    return new Map([...ms].map(([key, v]) => {
        v.sort((a, b) => a - b);
        return [key, { n: v.length, p50: v.length ? pct(v, 0.5) : null, p95: v.length ? pct(v, 0.95) : null }];
    }));
}
/** A cell or a time, or an error: a hole never reads as a pass. */
function take(map, what, image, arm, scale) {
    const x = map.get(cellKey(image, arm, scale));
    if (!x) throw new Error(`no ${what} for ${image} ${arm} at ${scale}`);
    return x;
}
const sumOf = (v) => v.reduce((s, x) => s + x, 0);
/** The four conditions of one arm on one image: `{ n, ok, at, text }`, `at` where it fails. An arm with no table there has the one line that says so. */
export function conditionsOf(cells, times, image, arm) {
    const c = (a, s) => take(cells, "cell", image, a, s);
    const t = (a, s) => take(times, "time", image, a, s);
    if (SCALES14.some((s) => c(arm, s).noTable > 0)) return [{ n: "table", ok: false, at: ["no table"], text: "selectPatches refuses its table" }];
    const line = (n, bad, text) => ({ n, ok: bad.length === 0, at: bad, text });
    const fewer = SCALES14.map((s) => ({ s, d: c("D", s).right - c(arm, s).right, steps: c(arm, s).steps }));
    const most = (v) => v.reduce((m, x) => (x.d > m.d ? x : m));
    const [low, high] = [most(fewer.filter((x) => x.s <= 0.45)), most(fewer.filter((x) => x.s > 0.45))];
    const signed = (x) => `${x.d < 0 ? "+" : ""}${0 - x.d} at ${x.s}`;
    const total = (a, k) => sumOf(SCALES14.map((s) => c(a, s)[k]));
    const accepted = total(arm, "accepted");
    const allowed = (k) => Math.max(total("D", k), Math.floor(accepted / 1000));
    const notAll = SCALES14.filter((s) => s >= 0.15 && !(c(arm, s).trueSteps > 0 && c(arm, s).trueRight === c(arm, s).trueSteps));
    const ratios = SCALES14.map((s) => ({ s, r: t(arm, s).p50 / t("D", s).p50 }));
    const slowest = ratios.reduce((m, x) => (x.r > m.r ? x : m));
    return [
        line(1, fewer.filter((x) => (x.s <= 0.45 ? x.d > 0 : 100 * x.d > 2 * x.steps)).map((x) => x.s), `right fits less D's, the lowest: ${signed(low)} up to 0.45, ${signed(high)} above`),
        line(2, [["large", "primary"], ["largeSens", "sensitivity"]].filter(([k]) => total(arm, k) > allowed(k)).map(([, name]) => name), `large fits ${total(arm, "large")} of ${allowed("large")} allowed, primary (D ${total("D", "large")}); ${total(arm, "largeSens")} of ${allowed("largeSens")}, sensitivity (D ${total("D", "largeSens")}); ${accepted} accepted`),
        line(3, notAll, notAll.length ? `right from the true pose: ${notAll.map((s) => `${c(arm, s).trueRight} of ${c(arm, s).trueSteps} at ${s}`).join(", ")}` : "every step from the true pose is right from 0.15 up"),
        line(4, SCALES14.filter((s) => !(t(arm, s).p50 <= 1.1 * t("D", s).p50)), `p50 over D's, the largest: ${slowest.r.toFixed(3)} at ${slowest.s}`),
    ];
}
/** The verdict: each arm but the control PASS or FAIL over `images`, the first to pass in the order of `ARMS`, and the held-out image beside the others. */
export function verdictOf(cells, times, images) {
    const arms = ARMS.filter((a) => a !== "D").map((arm) => {
        const read = images.map((image) => ({ image, conditions: conditionsOf(cells, times, image, arm) }));
        const failed = read.flatMap(({ image, conditions }) => conditions.filter((c) => !c.ok).map(({ n, at }) => ({ n, image, at })));
        const over = (these) => (failed.some((f) => these.includes(f.image)) ? "FAIL" : "PASS");
        const development = over(images.filter((i) => i !== HELD_OUT));
        return { arm, verdict: over(images), failed, read, heldOut: images.includes(HELD_OUT) ? { verdict: over([HELD_OUT]), development, same: over([HELD_OUT]) === development } : null };
    });
    return { arms, first: arms.find((a) => a.verdict === "PASS")?.arm ?? null };
}
/** The verdict's lines. */
function verdictLines(v) {
    const failedText = (a) => a.failed.map((f) => `${f.n === "table" ? "its table" : `condition ${f.n}`} on ${f.image} (${f.at.join(", ")})`).join("; ");
    return [
        ...v.arms.map((a) => `${a.arm}: ${a.verdict}${a.failed.length ? `: ${failedText(a)}` : ""}`),
        "",
        v.first ? `The first to pass, the simplest change first: ${v.first}` : "No arm passes.",
        "",
        ...v.arms.filter((a) => a.heldOut).map((a) => `on the held-out image, ${a.arm}: ${a.heldOut.verdict}; on the development images: ${a.heldOut.development}; ${a.heldOut.same ? "the same" : "NOT the same"}`),
        "",
        ...v.arms.flatMap((a) => a.read.flatMap(({ image, conditions }) => conditions.map((c) => `${a.arm} ${image} ${c.n === "table" ? "table" : `condition ${c.n}`}: ${c.ok ? "holds" : `FAILS (${c.at.join(", ")})`}; ${c.text}`))),
    ];
}

/** The bytes a patch takes in a `.wnft`: its pixels, and score, left, top and level (the format's 5.7). */
const PATCH_BYTES = PATCH_SIZE * PATCH_SIZE + 4 + 2 + 2 + 1;
/** The eight registered readings as lines: a table per reading, a line per image and arm, a column per scale and one over all. */
export function readings(cells, times, facts, images) {
    const COLS = [...SCALES14, "all"];
    const L = [];
    const table = (title, cell, last = (image, arm) => cell(image, arm, "all")) => {
        const lines = [["image", "arm", ...COLS.map(String)]];
        for (const image of images) for (const arm of ARMS) lines.push([image, arm, ...SCALES14.map((s) => cell(image, arm, s)), last(image, arm)].map((x) => (x === null ? "-" : String(x))));
        const width = lines[0].map((_, i) => Math.max(...lines.map((l) => l[i].length)));
        L.push("", `== ${title} ==`, ...lines.map((l) => l.map((x, i) => (i < 2 ? x.padEnd(width[i]) : x.padStart(width[i]))).join(" ")));
    };
    const c = (...k) => take(cells, "cell", ...k);
    const t = (...k) => take(times, "time", ...k);
    const share = (i, a, s) => (100 * c(i, a, s).right) / c(i, a, s).steps;
    L.push(`Classes by the grid's error e: right, e < 0.5 frame px; large, e / scale >= 11.11 target px (primary) or e >= 5 frame px (sensitivity); small, the rest. "-": nothing to read. Percentiles: sorted[min(n - 1, floor(p n))].`);
    table("1a. Right fits accepted, % of the steps", (i, a, s) => share(i, a, s).toFixed(1));
    table("1b. Right fits accepted, points of the steps above D's", (i, a, s) => (share(i, a, s) - share(i, "D", s)).toFixed(1));
    table("1c. Right fits / accepted fits", (i, a, s) => `${c(i, a, s).right}/${c(i, a, s).accepted}`);
    table("2a. Large wrong fits accepted, primary reading", (i, a, s) => c(i, a, s).large);
    table("2b. Large wrong fits accepted, sensitivity reading", (i, a, s) => c(i, a, s).largeSens);
    table("2c. Small wrong fits accepted, primary reading", (i, a, s) => c(i, a, s).small);
    table("2d. Small wrong fits accepted, sensitivity reading", (i, a, s) => c(i, a, s).smallSens);
    table(
        "3. Right among the steps started at the true pose; last column, the smallest scale from which all are right up to 1",
        (i, a, s) => `${c(i, a, s).trueRight}/${c(i, a, s).trueSteps}`,
        (i, a) => {
            let from = "none";
            for (const s of [...SCALES14].reverse()) {
                if (c(i, a, s).trueRight !== c(i, a, s).trueSteps) break;
                from = s;
            }
            return from;
        },
    );
    const error = (p) => (i, a, s) => (c(i, a, s).errors.length ? pct(c(i, a, s).errors, p).toFixed(3) : null);
    table("4a. The right fits' error, median, frame px", error(0.5));
    table("4b. The right fits' error, 95th percentile, frame px", error(0.95));
    const ms = (k) => (i, a, s) => t(i, a, s)[k]?.toFixed(3) ?? null;
    const ratio = (k) => (i, a, s) => (t(i, a, s)[k] === null ? null : (t(i, a, s)[k] / t(i, "D", s)[k]).toFixed(3));
    table("5a. The step's time, p50, ms", ms("p50"));
    table("5b. The step's time, p95, ms", ms("p95"));
    table("5c. The step's p50 over D's", ratio("p50"));
    table("5d. The step's p95 over D's", ratio("p95"));
    COUNTS.forEach((k, n) => table(`6${"abcdef"[n]}. Patches ${k}, the mean over all the steps`, (i, a, s) => (c(i, a, s)[k] / c(i, a, s).steps).toFixed(1)));
    L.push("", `== 7. The tables: patches, by level, and their bytes (${PATCH_BYTES} a patch) ==`);
    for (const image of images) for (const arm of ARMS) {
        const parts = arm === "S" ? BANDS.map((b) => `S${b}`) : [arm];
        const patches = sumOf(parts.map((k) => facts[image][k]?.patches ?? 0));
        const part = (k) => {
            const f = facts[image][k];
            const name = arm === "S" ? `band ${k.slice(1)}: ` : "";
            return `${name}${f ? `${f.patches} (${Object.entries(f.levels).map(([l, n]) => `level ${l}: ${n}`).join(", ")}), ${f.sha}` : "refused"}`;
        };
        L.push(`${image} ${arm}: ${patches} patches, ${patches * PATCH_BYTES} bytes; ${parts.map(part).join("; ")}`);
    }
    L.push("", "== 8. S's steps by band (0/3/6/9) ==", `image ${COLS.join(" ")}`);
    for (const image of images) L.push(`${image} ${COLS.map((s) => BANDS.map((b) => c(image, "S", s).bands[b] ?? 0).join("/")).join(" ")}`);
    return L;
}
/** The development table's lines: right / accepted / large (primary) by image, arm and scale. */
export const devTable = (cells, images, scales) => images.flatMap((image) => ARMS.map((arm) => `${image} ${arm} ${scales.map((s) => take(cells, "cell", image, arm, s)).map((c) => `${c.right}/${c.accepted}/${c.large}`).join(" ")}`));

// --- the modes ----------------------------------------------------------------------------------

/** #303's m2 centres on an image, the points of its error (its `m2Table` and `spacingOf`, not exported); for the replay only. */
function points303({ idx, tf, sw }, name, image) {
    const list = ({ centres, patches }) => Array.from({ length: patches.count }, (_, q) => [centres[2 * q], centres[2 * q + 1]]);
    if (name === "pinball") return list(sw.target);
    const built = idx.buildFramePyramid(image, { levels: 3, scaleStep: idx.DEFAULT_SCALE_STEP });
    const r = built.ok ? idx.selectPatches(built.pyramid, { patchSize: 16, maxPatches: 64, minScore: 25, minSpacing: Math.round(0.75 * Math.sqrt((image.width * image.height) / 64)) }) : built;
    if (!r.ok) throw new Error(`#303's m2 target: ${r.reason}`);
    return list(tf.trackTarget(r.patches, idx.DEFAULT_SCALE_STEP));
}
/** Every image's table facts by name, the hashes checked. */
const factsOf = (mods, images) => Object.fromEntries(images.map((name) => [name, describe(mods, name).facts]));
/** Why a plan's rows cannot be read, or null: the schema, then completeness. */
function planRefusal(plan, rows, facts) {
    const patchesOf = patchesIn(facts);
    for (const r of rows) {
        const why = rowRefusal(r, patchesOf);
        if (why) return `${keyText(r)}: ${why}`;
    }
    return completeRefusal(plan, rows);
}
/** Why a plan's timing rows cannot be read, or null. */
function timesRefusal(plan, rows, facts) {
    const patchesOf = patchesIn(facts);
    for (const r of rows) {
        const why = timeRefusal(r, patchesOf);
        if (why) return `${keyText(r)}: ${why}`;
    }
    return completeRefusal({ ...plan, seeds: [plan.timeSeed] }, rows.map((r) => ({ ...r, seed: plan.timeSeed })));
}
/** A plan's rows, one worker thread per scale and image, the largest frames first, joined in the plan's order. */
async function runPlan(name) {
    const plan = PLANS[name];
    const jobs = plan.scales.flatMap((scale) => plan.images.map((image) => ({ scale, image, rows: null })));
    const queue = [...jobs].reverse();
    const one = (job) => new Promise((done, bad) => {
        const t0 = Date.now();
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { tool: SCRIPT_REL, plan: name, scale: job.scale, image: job.image } });
        w.once("message", (text) => {
            job.rows = JSON.parse(text);
            console.error(`scale ${job.scale} ${job.image}: ${job.rows.length} steps, ${seconds(t0)} s`);
        });
        w.once("error", bad);
        w.once("exit", (code) => (code === 0 && job.rows ? done() : bad(new Error(`scale ${job.scale} ${job.image}: the worker ended with ${code} and ${job.rows ? "rows" : "no rows"}`))));
    });
    const lane = async () => {
        while (queue.length) await one(queue.shift());
    };
    await Promise.all(Array.from({ length: THREADS }, lane)).catch((e) => fail(e.message));
    return jobs.flatMap((j) => j.rows);
}
async function workerMain() {
    const { plan, scale, image } = workerData;
    const mods = await loadModules();
    const d = describe(mods, image);
    if (plan === "replay") d.points303 = points303(mods, image, d.image);
    const { arms, views, seeds } = PLANS[plan];
    parentPort.postMessage(JSON.stringify(sweepCell(mods, { d, scale, arms, views, seeds })));
}

const value = (i, what) => process.argv[i] ?? fail(`${what} is required`);
const seconds = (t0) => (Date.now() - t0) / 1000;
/** A header line and rows as a file's text, and what its summary says of it. */
function pack(header, rows) {
    const body = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
    const text = JSON.stringify(header) + "\n" + body;
    return { text, facts: { rows: rows.length, sha256: shaOf(text), rowsSha256: shaOf(body) } };
}
/** Such a file read back, its hash checked against its summary, its tool against this one. */
function unpack(dir, file, summaryFile) {
    for (const f of [file, summaryFile]) if (!existsSync(join(dir, f))) fail(`${join(dir, f)} missing`);
    const text = readFileSync(join(dir, file), "utf8");
    const { summary } = JSON.parse(readFileSync(join(dir, summaryFile), "utf8"));
    if (summary.file.sha256 !== shaOf(text)) fail(`${summaryFile} is not ${file}'s`);
    const end = text.indexOf("\n") + 1;
    const header = JSON.parse(text.slice(0, end));
    if (header.script.sha256 !== sha(join(ROOT, SCRIPT_REL))) fail(`${file} was made by another version of this tool`);
    return { header, summary, rows: text.slice(end).split("\n").filter(Boolean).map((l) => JSON.parse(l)) };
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

async function replayMode() {
    const path = value(3, "--replay <signals.jsonl>");
    if (!existsSync(path)) fail(`${path} missing`);
    if (sha(path) !== SIGNALS303_SHA) fail(`${path} hashes to ${sha(path)}, not ${SIGNALS303_SHA}`);
    const theirs = readFileSync(path, "utf8").split("\n").filter(Boolean).slice(1).map((l) => JSON.parse(l)).filter((r) => r.target.endsWith("-shipped"));
    const facts = factsOf(await loadModules(), PLANS.replay.images);
    const mine = await runPlan("replay");
    const why = planRefusal(PLANS.replay, mine.map(({ e303: _, ...r }) => r), facts) ?? replayRefusal(mine, theirs);
    if (why) fail(`the replay is not #303's run: ${why}`);
    console.log(`replay: ${mine.length} steps of the control, pinball and Alterra, on #303's frames: ok and loss equal to #303's shipped step on every one, and on the ${mine.filter((r) => r.ok).length} accepted ones its error at the m2 centres equal to #303's, exactly.`);
    console.log("For information, the accepted fits whose class changes from #303's error to the grid's:");
    for (const image of PLANS.replay.images) {
        const pairs = mine.map((r, i) => [r, theirs[i].lifted]).filter(([r]) => r.image === image && r.ok);
        const moved = (k) => {
            const n = {};
            for (const [r, L] of pairs) if (r[k] !== L[k]) n[`${L[k]} to ${r[k]}`] = (n[`${L[k]} to ${r[k]}`] ?? 0) + 1;
            return `${sumOf(Object.values(n))}${Object.keys(n).length ? ` (${Object.entries(n).map(([from, count]) => `${from} ${count}`).join(", ")})` : ""}`;
        };
        console.log(`${image}: of ${pairs.length} accepted, primary ${moved("cls")}; sensitivity ${moved("clsSens")}`);
    }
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
    }
    const plan = PLANS[name];
    const facts = factsOf(await loadModules(), plan.images);
    const header = {
        ...headerOf("306-stage1-levels", name, t0),
        ...plan,
        viewsAre: Object.fromEntries(plan.views.map((v) => [v, VIEWS[v]])),
        predictions: N_PREDICTIONS,
        heldOut: plan.images.includes(HELD_OUT) ? HELD_OUT : null,
        files: Object.fromEntries(plan.images.map((i) => [i, IMAGES[i]])),
        tables: facts,
        inputs: Object.fromEntries(INPUTS.map((r) => [r, sha(join(ROOT, r))])),
        threads: THREADS,
    };
    const rows = await runPlan(name);
    const why = planRefusal(plan, rows, facts);
    if (why) fail(`the rows: ${why}`);
    if (name === "counted" && (git("rev-parse", "HEAD") !== header.head || !clean())) fail("the tree changed during the run");
    const { text, facts: file } = pack(header, rows);
    const summary = { seconds: seconds(t0), fatalChecks: "passed", file };
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "rows.jsonl"), text);
    writeFileSync(join(out, "run-summary.json"), JSON.stringify({ header, summary }, null, 2) + "\n");
    console.error(JSON.stringify(summary));
    then(rows, summary);
}
function devCheck(rows, summary) {
    const got = devTable(cellsOf(rows), PLANS.dev.images, SCALES14);
    const differ = got.map((l, i) => [l, DEV_EXPECTED[i]]).filter(([a, b]) => a !== b);
    console.log(["right / accepted / large (primary) fits, one cell per scale:", `image arm ${SCALES14.join(" ")}`, ...got].join("\n"));
    if (differ.length || got.length !== DEV_EXPECTED.length) fail(`not the development table:\n${differ.map(([a, b]) => `  this run: ${a}\n  table:    ${b}`).join("\n")}`);
    console.log(`dev: ${rows.length} steps; all ${got.length * SCALES14.length} cells equal to the development table; the rows without their header line, SHA-256 ${summary.file.rowsSha256}`);
    console.log(`script SHA-256 ${sha(join(ROOT, SCRIPT_REL))}, node ${process.version}`);
}

/**
 * One full garbage collection, run before each timed step and outside its time: every arm then starts
 * from the same heap. Without it V8's collections fall into step with the rotation of the arms, and
 * their cost stays on the same arm.
 */
const collect = (() => {
    setFlagsFromString("--expose-gc");
    return runInNewContext("gc");
})();

async function timeMode() {
    const t0 = Date.now();
    const dir = value(3, "--time <dir>");
    const run = unpack(dir, "rows.jsonl", "run-summary.json");
    if (existsSync(join(dir, "timing.jsonl"))) fail(`${dir} already holds a timing run`);
    const name = run.header.plan;
    if (name === "counted" && !clean()) fail("the tree is not clean");
    const { scales, images, arms, views, timeSeed: seed } = PLANS[name];
    const mods = await loadModules();
    const { sw, wf } = mods;
    const errors = sw.shippedSweepErrors();
    const described = images.map((i) => describe(mods, i));
    const ran = new Map(run.rows.filter((r) => r.seed === seed).map((r) => [keyText(r), r.ok]));
    run.rows = null; // the collections below then have little to walk
    const header = { ...headerOf("306-stage1-levels-time", name, t0), seed, rowsSha256: run.summary.file.rowsSha256, threads: 1 };
    const rows = [];
    let first = 0;
    for (const scale of scales) for (const d of described) {
        const centre = centreOf(d.image);
        const shots = views.map((view) => {
            const H = viewOf(wf, d.image, scale, VIEWS[view]);
            return { view, H, frame: render(mods, d.image, H, scale, seed) };
        });
        // One step of each arm, run first and discarded.
        for (const arm of arms) stepOf(mods, arm, d.tables, shots[0].frame, aboutOf(wf, d.image, errors[0], shots[0].H), centre);
        for (const { view, H, frame } of shots) for (let k = 0; k < errors.length; k++) {
            const start = aboutOf(wf, d.image, errors[k], H);
            for (let j = 0; j < arms.length; j++) {
                const arm = arms[(first + j) % arms.length];
                collect();
                const a = performance.now();
                const { r } = stepOf(mods, arm, d.tables, frame, start, centre);
                const ms = performance.now() - a;
                const row = { scale, image: d.name, arm, view, prediction: k, ms: r === null ? null : ms, ok: r !== null && r.ok };
                if (ran.get(keyText({ ...row, seed })) !== row.ok) fail(`${keyText({ ...row, seed })}: ok is not the run's`);
                rows.push(row);
            }
            first++;
        }
        console.error(`timed scale ${scale} ${d.name}, ${seconds(t0)} s`);
    }
    const why = timesRefusal(PLANS[name], rows, run.header.tables);
    if (why) fail(`the timing rows: ${why}`);
    const { text, facts: file } = pack(header, rows);
    const summary = { seconds: seconds(t0), file };
    writeFileSync(join(dir, "timing.jsonl"), text);
    writeFileSync(join(dir, "time-summary.json"), JSON.stringify({ header, summary }, null, 2) + "\n");
    console.log(JSON.stringify(summary));
}

function analyseMode() {
    const dir = value(3, "--analyse <dir>");
    const run = unpack(dir, "rows.jsonl", "run-summary.json");
    const time = unpack(dir, "timing.jsonl", "time-summary.json");
    const name = run.header.plan;
    if (time.header.plan !== name || time.header.rowsSha256 !== run.summary.file.rowsSha256) fail("the timing run is another run's");
    const { images } = PLANS[name];
    const why = planRefusal(PLANS[name], run.rows, run.header.tables) ?? timesRefusal(PLANS[name], time.rows, run.header.tables);
    if (why) fail(`the rows: ${why}`);
    const [cells, times] = [cellsOf(run.rows), timesOf(time.rows)];
    const v = verdictOf(cells, times, images);
    const h = run.header;
    const banner = [
        `#306, the levels the tracking patches come from. ${name === "counted" ? "The counted run" : "NOT THE COUNTED RUN: a trial of the tool on frames already read, no evidence for an arm"}: head ${h.head}, clean ${h.clean}, script ${h.script.commit}, registration ${h.registration?.commit ?? "none"}, node ${h.node}, started ${h.startedAt}.`,
        `rows.jsonl: ${run.summary.file.rows} rows, without their header line SHA-256 ${run.summary.file.rowsSha256}; timing.jsonl: ${time.summary.file.rows} rows, ${time.summary.file.rowsSha256}, one thread, ${time.header.cpu}.`,
        "",
    ];
    const write = (file, lines) => writeFileSync(join(dir, file), [...banner, ...lines].join("\n") + "\n");
    write("readings.txt", readings(cells, times, h.tables, images));
    write("verdict.txt", verdictLines(v));
    console.log([`wrote readings.txt and verdict.txt in ${dir}`, ...v.arms.map((a) => `${a.arm}: ${a.verdict}`)].join("\n"));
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
    const { sw, wf, tf } = mods;
    const pin = sw.image;
    const step = mods.idx.DEFAULT_SCALE_STEP;

    // S's choice.
    const all = [0, 3, 6, 9];
    T("band: exactly at a band's own scale, that band: 1, 0.5, 0.25 and 0.125 give 0, 3, 6 and 9", () => [[1, 0], [0.5, 3], [0.25, 6], [0.125, 9]].every(([s, b]) => bandOf(s, all, step) === b));
    T("band: a tie that rounding spoils, 0.275 / 1.1, is band 6; a relative 1e-6 above each band's scale is the next finer one", () => bandOf(0.275 / 1.1, all, step) === 6 && bandOf(0.25 * (1 + 5e-10), all, step) === 6 && [[0.5, 0], [0.25, 3], [0.125, 6]].every(([s, b]) => bandOf(s * (1 + 1e-6), all, step) === b));
    T("band: above 1 no band's scale is enough, band 0; far below 0.125, band 9", () => bandOf(1.12, all, step) === 0 && bandOf(0.01, all, step) === 9);
    T("band: an unusable scale (NaN, 0, negative, infinite) is band 0", () => [NaN, 0, -0.2, Infinity, undefined].every((s) => bandOf(s, all, step) === 0));
    T("band: a band left out gives the next finer one that is there", () => bandOf(0.1, [0, 3, 6], step) === 6 && bandOf(0.2, [0, 3, 9], step) === 3 && bandOf(0.1, [0], step) === 0);

    // The error.
    const same = (a, b) => a.length === b.length && Array.prototype.every.call(a, (x, i) => Object.is(x, b[i]));
    T("grid: 64 points, the first, the second and the last of 640 x 480 at (39.5, 29.5), (119.5, 29.5) and (599.5, 449.5)", () => {
        const p = gridPoints({ width: 640, height: 480 });
        return p.length === 64 && p[0].join() === "39.5,29.5" && p.some((x) => x.join() === "119.5,29.5") && p[63].join() === "599.5,449.5";
    });
    T("error: a known shift of (3, 4) frame px is 5, and none is 0", () => {
        const H = wf.view({ target: pin, frame: { width: 270, height: 360 }, scale: 0.3, angle: 0.2 });
        return Math.abs(gridError(wf, pin, wf.mat3Mul(wf.translation(3, 4), H), H) - 5) < 1e-9 && gridError(wf, pin, H, H) === 0;
    });
    T("error: it is an RMS: a scaling about the origin by 1.01 gives 0.01 times the points' RMS distance from it", () => {
        const rms = Math.sqrt(gridPoints(pin).reduce((s, [x, y]) => s + x * x + y * y, 0) / 64);
        return Math.abs(gridError(wf, pin, wf.scaling(1.01), wf.IDENTITY) - 0.01 * rms) < 1e-9;
    });

    // The frames.
    T("frames: 360 x 270 and 270 x 360 up to 0.45, 960 x 720 and 720 x 960 above", () => {
        const f = (w, h, s) => Object.values(frameOf({ width: w, height: h }, s) ?? {}).join("x");
        return f(640, 480, 0.45) === "360x270" && f(512, 640, 0.1) === "270x360" && f(640, 480, 0.6) === "960x720" && f(512, 640, 1) === "720x960";
    });

    // The tables.
    T("cut: from level 3, no patch below it, and the pixels are the level's own, not the zeros", () => {
        const t = cut(mods, pin, 48, 3, 5, 0.5);
        const built = mods.idx.buildFramePyramid(pin, { levels: 6, scaleStep: step }).pyramid.levels;
        return t.count === 48 && [...t.level].every((l) => l >= 3 && l <= 5) && Array.from({ length: t.count }, (_, q) => q).every((q) => {
            const L = built[t.level[q]];
            return Array.from({ length: 256 }, (_, i) => i).every((i) => t.pixels[q * 256 + i] === L.data[(t.top[q] + (i >> 4)) * L.width + t.left[q] + (i & 15)]);
        });
    });
    T("cut: patches keep the spacing 0.75 sqrt(W H / n), rounded: 62 at 48 on 512 x 640", () => {
        const c = tf.trackTarget(cut(mods, pin, 48, 5, 7, 0.5), step).centres;
        let least = Infinity;
        for (let i = 0; i < c.length / 2; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(c[2 * i] - c[2 * j], c[2 * i + 1] - c[2 * j + 1]));
        return least >= 62 && least < 70;
    });
    T("cut: the input image is not changed by the zeros", () => {
        const before = shaOf(pin.data);
        cut(mods, pin, 48, 3, 5, 0.5);
        return cut(mods, pin, 24, 3, 5, 0.5).count === 24 && shaOf(pin.data) === before;
    });
    const T0 = armTables(mods, pin);
    T("B's order: its first 24 patches are cut(24, 0, 2, 25)'s, its last 24 cut(24, 5, 7, 0.5)'s, field for field", () => {
        const [a, b, B] = [cut(mods, pin, 24, 0, 2, 25), cut(mods, pin, 24, 5, 7, 0.5), T0.B.patches];
        return B.count === 48 && B.patchSize === 16 && ["left", "top", "level", "score"].every((k) => same(B[k].slice(0, 24), a[k]) && same(B[k].slice(24), b[k])) && same(B.pixels.slice(0, 24 * 256), a.pixels) && same(B.pixels.slice(24 * 256), b.pixels) && [...a.level].every((l) => l <= 2) && [...b.level].every((l) => l >= 5);
    });
    T("the tables: S's band 0 is D's and its band 3 C3's; D is the shipped pinball table, by its hash", () => tableSha(T0.S[0]) === tableSha(T0.D) && tableSha(T0.S[3]) === tableSha(T0.C3) && tableSha(T0.D) === EXPECTED_TABLES.pinball.D.sha && Object.keys(T0.S).join() === "0,3,6,9");
    // A crop whose level 9 is narrower than a patch, and an image of fine noise only.
    const crop = { width: 120, height: 160, data: new Uint8Array(120 * 160) };
    for (let y = 0; y < 160; y++) for (let x = 0; x < 120; x++) crop.data[y * 120 + x] = pin.data[(y + 240) * pin.width + x + 200];
    const noise = { width: 640, height: 480, data: new Uint8Array(640 * 480) };
    let seed = 7;
    for (let i = 0; i < noise.data.length; i++) noise.data[i] = 128 + (((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) < 0.5 ? -7 : 7);
    T("a refused table: on a small crop S's band 9 is left out, and the tables else stand", () => {
        const t = armTables(mods, crop);
        return Object.keys(t.S).join() === "0,3,6" && t.C3 !== null && t.D !== null;
    });
    const Tn = armTables(mods, noise);
    T("a refused table: on fine noise C3 and C5 have none, B has none though its fine half stands, and S keeps band 0 only", () => Tn.D !== null && Tn.C3 === null && Tn.C5 === null && cut(mods, noise, 24, 0, 2, 25) !== null && Tn.B === null && Object.keys(Tn.S).join() === "0");
    T("a refused table: on a flat image D is refused, and that stops the tool", () => throws(() => armTables(mods, { width: 640, height: 480, data: new Uint8Array(640 * 480).fill(128) }), /D's table/));

    // The loop, on frames already read: #303's view A and B, seed 6.
    const lab = { name: "pinball", image: pin, tables: T0 };
    const look = (d, over = {}) => sweepCell(mods, { d, scale: 0.45, arms: ARMS, views: ["A", "B"], seeds: [6], predictions: [0, 1, 135], ...over });
    const rows = look(lab);
    const counts = (facts) => (image, arm, band) => (arm === "S" ? facts[`S${band}`] : facts[arm])?.patches ?? 0;
    const pinCounts = counts(tableFacts(T0));
    T("loop: one whole row per arm, seed, view and prediction, in that order, and the schema holds on each as read back", () => rows.length === 30 && rows.map((r) => r.arm).join("").startsWith("DDDDDDC3") && rows.every((r) => rowRefusal(JSON.parse(JSON.stringify(r)), pinCounts) === null));
    T("loop: at the true pose every arm is right on both views", () => rows.filter((r) => r.prediction === 0).length === 10 && rows.filter((r) => r.prediction === 0).every((r) => r.ok && r.cls === "right"));
    T("loop: S is band 3 at 0.45 and band 0 from a prediction 1.12 times too large; there its row is D's, at band 3 C3's", () => {
        const f = (arm, k) => rows.filter((r) => r.arm === arm && r.prediction === k).map(({ arm: _, band: __, ...r }) => JSON.stringify(r)).join();
        return rows.filter((r) => r.arm === "S").map((r) => r.band).join() === "3,3,0,3,3,0" && f("S", 135) === f("D", 135) && f("S", 0) === f("C3", 0) && rows.filter((r) => r.arm !== "S").every((r) => r.band === null);
    });
    T("loop: S's step at band 0 is compared with D's, and a difference stops the run", () => throws(() => look({ ...lab, tables: { ...T0, S: { ...T0.S, 0: T0.C5 } } }, { predictions: [135] }), /band 0/));
    T("loop: an arm with no table gives whole rows that say so, and S there steps with band 0 at any scale", () => {
        const r = sweepCell(mods, { d: { name: "lake", image: noise, tables: Tn }, scale: 0.2, arms: ARMS, views: ["A"], seeds: [6], predictions: [0, 5] });
        return r.length === 10 && r.every((x) => rowRefusal(x, counts(tableFacts(Tn))) === null) && r.filter((x) => ["C3", "C5", "B"].includes(x.arm)).every((x) => x.loss === "no-table") && r.filter((x) => x.arm === "S").every((x) => x.band === 0 && x.loss !== "no-table");
    });

    // The schema: a negative case for each field the verdict reads.
    const good = rows.find((r) => r.arm === "S" && r.ok);
    const bad = (over, re) => re.test(rowRefusal({ ...good, ...over }, pinCounts) ?? "");
    T("schema: scale, image, arm, seed, view or prediction that is not one of this tool's is refused", () => bad({ scale: "0.45" }, /scale/) && bad({ scale: 0.5 }, /scale/) && bad({ image: "pinbal" }, /image/) && bad({ arm: "C4" }, /arm/) && bad({ seed: 6.5 }, /seed/) && bad({ view: 0 }, /view/) && bad({ prediction: 137 }, /prediction/) && bad({ prediction: null }, /prediction/));
    T("schema: a label that is not its prediction's is refused, so that prediction 0 is the true pose", () => bad({ label: "shift 1 px at 0.0°" }, /label/));
    T("schema: ok that is not a boolean, or with a loss, or not ok with none, is refused", () => bad({ ok: 1 }, /ok/) && bad({ loss: "poor-fit" }, /loss/) && bad({ ok: false }, /loss/) && bad({ ok: false, loss: "bad" }, /loss/));
    T("schema: an error that is missing, not finite or negative, or an e / scale one bit off, is refused", () => bad({ e: null }, /\be\b/) && bad({ e: NaN }, /\be\b/) && bad({ e: -0.1 }, /\be\b/) && bad({ eTarget: good.eTarget + 2 ** -50 }, /eTarget/) && bad({ eTarget: undefined }, /eTarget|keys/));
    T("schema: a class that is not its error's is refused, in each reading", () => bad({ cls: "large" }, /cls/) && bad({ cls: null }, /cls/) && bad({ clsSens: "small" }, /clsSens/));
    T("schema: a refused step with an error or a class is refused", () => {
        const lost = { ...good, ok: false, loss: "poor-fit", e: null, eTarget: null, cls: null, clsSens: null, rms: 0.9 };
        const f = (over) => rowRefusal({ ...lost, ...over }, pinCounts);
        return f({}) === null && /\be\b/.test(f({ e: 0.2 }) ?? "") && /cls/.test(f({ cls: "right" }) ?? "");
    });
    T("schema: a band on another arm, none on S, or one that is no band, is refused", () => bad({ arm: "D" }, /band/) && bad({ band: null }, /band/) && bad({ band: 4 }, /band/));
    T("schema: outcomes that do not add up to the table's patches, or are negative, are refused; so is an RMS above 0.6 on an accepted fit", () => bad({ culled: good.culled + 1 }, /patches/) && bad({ lost: -1, culled: good.culled + good.lost + 1 }, /lost/) && bad({ rms: 0.61 }, /rms/) && bad({ rms: null }, /rms/));
    T("schema: no-table on an arm that has one is refused, and a missing or an extra key", () => {
        const { loss: _, ...short } = good;
        return bad({ ok: false, loss: "no-table", band: null, e: null, eTarget: null, cls: null, clsSens: null }, /no-table|band/) && /keys/.test(rowRefusal(short, pinCounts) ?? "") && bad({ extra: 1 }, /keys/);
    });
    const time = { scale: 0.45, image: "pinball", arm: "S", view: "A", prediction: 3, ms: 1.5, ok: true };
    T("schema, the time: a whole row passes; ms null, 0, negative or text, and another scale, image, arm or view, are refused", () => timeRefusal(time, pinCounts) === null && [null, 0, -1, "1.5", NaN].every((ms) => /ms/.test(timeRefusal({ ...time, ms }, pinCounts) ?? "")) && ["scale", "image", "arm", "view", "prediction"].every((k) => new RegExp(k).test(timeRefusal({ ...time, [k]: "x" }, pinCounts) ?? "")));
    T("completeness: a whole set passes; a missing, a doubled and an extra row are refused", () => {
        const plan = { scales: [0.45], images: ["pinball"], arms: ARMS, views: ["A", "B"], seeds: [6], predictions: [0, 1, 135] };
        return completeRefusal(plan, rows) === null && /missing/.test(completeRefusal(plan, rows.slice(1)) ?? "") && /twice/.test(completeRefusal(plan, [...rows, rows[2]]) ?? "") && [["seed", 11], ["view", "C"], ["image", "lake"], ["scale", 0.1], ["prediction", 2], ["arm", "X"]].every(([k, v]) => /extra/.test(completeRefusal(plan, [...rows, { ...rows[0], [k]: v }]) ?? ""));
    });

    // The cells.
    T("cells: the counts, the true pose's steps and the bands of a small set", () => {
        const r = (over) => ({ ...good, arm: "S", band: 3, prediction: 5, ok: true, loss: null, cls: "right", clsSens: "right", e: 0.2, ...over });
        const c = cellsOf([r({ prediction: 0 }), r({}), r({ cls: "large", clsSens: "small", e: 4.9 }), r({ cls: "large", clsSens: "large", e: 6, band: 0 }), r({ cls: "small", clsSens: "small", e: 1 }), r({ prediction: 0, ok: false, loss: "poor-fit", cls: null, clsSens: null, e: null })]).get("pinball|S|0.45");
        return c.steps === 6 && c.accepted === 5 && c.right === 2 && c.large === 2 && c.largeSens === 1 && c.small === 1 && c.smallSens === 2 && c.trueSteps === 2 && c.trueRight === 1 && c.bands[3] === 5 && c.bands[0] === 1 && c.errors.join() === "0.2,0.2" && c.noTable === 0;
    });
    T("times: p50 and p95 are the sorted values' elements at min(n - 1, floor(p n))", () => {
        const c = timesOf(Array.from({ length: 20 }, (_, i) => ({ ...time, ms: 20 - i }))).get("pinball|S|0.45");
        return c.p50 === 11 && c.p95 === 20 && c.n === 20;
    });

    // The verdict. A fabricated set in which every arm passes on every image, then one fault at a time.
    const world = (change = () => {}) => {
        const cells = new Map();
        const times = new Map();
        for (const image of IMAGE_NAMES) for (const arm of ARMS) for (const scale of SCALES14) {
            cells.set(cellKey(image, arm, scale), { steps: 1370, accepted: 700, right: 690, large: arm === "D" ? 1 : 0, largeSens: arm === "D" ? 1 : 0, trueSteps: 10, trueRight: 10, noTable: 0 });
            times.set(cellKey(image, arm, scale), { p50: 1, p95: 2, n: 274 });
        }
        change((image, arm, scale) => cells.get(cellKey(image, arm, scale)), (image, arm, scale) => times.get(cellKey(image, arm, scale)));
        return verdictOf(cells, times, IMAGE_NAMES);
    };
    const of = (v, arm) => v.arms.find((a) => a.arm === arm);
    const only = (v, arm, text) => of(v, arm).verdict === "FAIL" && of(v, arm).failed.map((f) => `${f.n} ${f.image} ${f.at.join("+")}`).join() === text && v.arms.filter((a) => a.arm !== arm).every((a) => a.verdict === "PASS");
    T("verdict: a clean set: the four arms pass, the control has no verdict, and C3, the simplest change, comes first", () => {
        const v = world();
        return v.arms.map((a) => `${a.arm} ${a.verdict}`).join() === "C3 PASS,C5 PASS,B PASS,S PASS" && v.first === "C3";
    });
    T("verdict: condition 1, one right fit fewer than D's at 0.45 fails, as many passes", () => only(world((c) => (c("lake", "S", 0.45).right = 689)), "S", "1 lake 0.45") && of(world((c) => (c("lake", "S", 0.45).right = 690)), "S").verdict === "PASS");
    T("verdict: condition 1 above 0.45, 27 fewer of 1,370 (under 2 points) passes and 28 fails, at 0.60, 0.80 and 1.00", () => [0.6, 0.8, 1].every((s) => of(world((c) => (c("flowers", "B", s).right = 663)), "B").verdict === "PASS" && only(world((c) => (c("flowers", "B", s).right = 662)), "B", `1 flowers ${s}`)));
    T("verdict: condition 2 is summed over the scales: D's 14 allow 14 and not 15, in each reading on its own", () => {
        const spread = (k, m) => world((c) => SCALES14.forEach((s, i) => (c("alterra", "C5", s)[k] = i === 0 ? m - 13 : 1)));
        return of(spread("large", 14), "C5").verdict === "PASS" && only(spread("large", 15), "C5", "2 alterra primary") && of(spread("largeSens", 14), "C5").verdict === "PASS" && only(spread("largeSens", 15), "C5", "2 alterra sensitivity");
    });
    T("verdict: condition 2's tolerance is 0.1% of the arm's accepted fits, rounded down: with D at 0, 9,999 accepted allow 9 and not 10, 10,000 allow 10", () => {
        const f = (accepted, large) => of(world((c) => SCALES14.forEach((s, i) => {
            c("pinball", "S", s).accepted = i === 0 ? accepted - 13 * 700 : 700;
            c("pinball", "D", s).large = 0;
            if (i === 0) c("pinball", "S", s).large = large;
        })), "S").verdict;
        return f(9999, 9) === "PASS" && f(9999, 10) === "FAIL" && f(10000, 10) === "PASS";
    });
    T("verdict: condition 3, nine of ten from the true pose at 0.15 fails, at 0.10 does not", () => only(world((c) => (c("flowers", "C3", 0.15).trueRight = 9)), "C3", "3 flowers 0.15") && of(world((c) => (c("flowers", "C3", 0.1).trueRight = 0)), "C3").verdict === "PASS");
    T("verdict: condition 4, 1.10 times D's p50 passes and a little more fails, at every scale", () => SCALES14.every((s) => of(world((_, t) => (t("lake", "B", s).p50 = 1.1)), "B").verdict === "PASS" && only(world((_, t) => (t("lake", "B", s).p50 = 1.1000001)), "B", `4 lake ${s}`)));
    T("verdict: an arm with no table on an image fails there, by name", () => only(world((c, t) => SCALES14.forEach((s) => {
        Object.assign(c("flowers", "C5", s), { accepted: 0, right: 0, trueRight: 0, noTable: 1370 });
        t("flowers", "C5", s).p50 = null;
    })), "C5", "table flowers no table"));
    T("verdict: with C3 and C5 failing, B comes first; with all failing, none", () => {
        const f = (arms) => world((c) => arms.forEach((a) => (c("lake", a, 0.2).right = 0))).first;
        return f(["C3", "C5"]) === "B" && f(["C3", "C5", "B"]) === "S" && f(["C3", "C5", "B", "S"]) === null;
    });
    T("verdict: the held-out image beside the development ones: the same verdict when both pass or both fail, else not", () => {
        const f = (...images) => of(world((c) => images.forEach((i) => (c(i, "S", 0.2).right = 0))), "S").heldOut;
        return f().same === true && f("lake", "flowers").same === true && f("flowers").same === false && f("flowers").verdict === "FAIL" && f("lake").same === false && f("lake").development === "FAIL";
    });
    T("verdict: a missing cell or time is an error, never a pass", () => {
        const cells = new Map();
        return throws(() => verdictOf(cells, new Map(), IMAGE_NAMES), /no cell/);
    });

    // The readings.
    T("readings: each of the eight is printed for every image and arm, at every scale and over all, with no hole", () => {
        const R = [];
        const M = [];
        for (const scale of SCALES14) for (const image of IMAGE_NAMES) for (const arm of ARMS) for (const prediction of [0, 1]) {
            R.push({ ...good, scale, image, arm, prediction, band: arm === "S" ? 3 : null });
            M.push({ ...time, scale, image, arm, prediction });
        }
        const facts = Object.fromEntries(IMAGE_NAMES.map((i) => [i, tableFacts(T0)]));
        const L = readings(cellsOf(R), timesOf(M), facts, IMAGE_NAMES);
        const sections = L.join("\n").split(/^== /m).slice(1);
        const titles = ["1a", "1b", "1c", "2a", "2b", "2c", "2d", "3", "4a", "4b", "5a", "5b", "5c", "5d", "6a", "6b", "6c", "6d", "6e", "6f"];
        return titles.every((t) => {
            const s = sections.find((x) => x.startsWith(`${t}.`));
            return s !== undefined && IMAGE_NAMES.every((i) => ARMS.every((a) => s.split("\n").map((l) => l.trim().split(/\s+/)).filter((l) => l[0] === i && l[1] === a && l.length === 2 + SCALES14.length + 1).length === 1));
        }) && sections.some((x) => x.startsWith("7.")) && sections.some((x) => x.startsWith("8.")) && !/NaN|undefined/.test(L.join("\n"));
    });

    // The development table, the replay and the hold-out.
    T("dev: the registered table is whole, 15 lines of 14 cells, and a changed cell is named", () => DEV_EXPECTED.length === 15 && DEV_EXPECTED.every((l) => l.split(/\s+/).length === 16) && devTable(cellsOf(rows), ["pinball"], [0.45])[1] === `pinball C3 ${cellsOf(rows).get("pinball|C3|0.45").right}/${cellsOf(rows).get("pinball|C3|0.45").accepted}/${cellsOf(rows).get("pinball|C3|0.45").large}`);
    T("replay: equal rows pass; another ok, loss, error by one bit, or key is refused", () => {
        const mine = { scale: 0.1, image: "pinball", arm: "D", seed: 6, view: "B", prediction: 4, ok: true, loss: null, e303: 0.3 };
        const theirs = { scale: 0.1, target: "pinball-shipped", seed: 6, view: 1, prediction: 4, shipped: { ok: true, loss: null }, lifted: { e: 0.3 } };
        const f = (m, t = {}) => replayRefusal([{ ...mine, ...m }], [{ ...theirs, ...t }]);
        return f({}) === null && /ok/.test(f({ ok: false }) ?? "") && /loss/.test(f({ ok: false, loss: "poor-fit" }, { shipped: { ok: false, loss: "too-few-patches" } }) ?? "") && /error/.test(f({ e303: 0.3 + 2 ** -54 }) ?? "") && /key/.test(f({ view: "A" }) ?? "") && /rows/.test(replayRefusal([mine], []) ?? "");
    });
    T("hold-out: the flowers are refused while the registration is not committed, and no other image is", () => /held out/.test(heldOutRefusal("flowers", () => false) ?? "") && heldOutRefusal("flowers", () => true) === null && heldOutRefusal("lake", () => false) === null && throws(() => readImage(mods, "flowers", { registered: () => false }), /held out/));
    T("images: another SHA-256 is refused, for the file, the history and the fixture", () => ["lake", "alterra", "pinball"].every((name) => throws(() => readImage(mods, name, { sha256: "0".repeat(64) }), /SHA-256/)));
    T("images: the lake and Alterra are read at 640 x 480, and Alterra leaves no file behind", () => ["lake", "alterra"].every((name) => {
        const i = readImage(mods, name);
        return i.width === 640 && i.height === 480 && i.data.length === 307200;
    }) && !readdirSync(tmpdir()).some((f) => f.startsWith(TMP_PREFIX + process.pid)));
    T("plans: the development ones use only #303's views and seeds up to 10 and no held-out image; the counted one is 383,600 steps of new ones", () => {
        const steps = (p) => p.scales.length * p.images.length * p.arms.length * p.views.length * p.seeds.length * 137;
        return ["replay", "dev"].every((k) => PLANS[k].views.join("") === "AB" && PLANS[k].seeds.every((s) => s <= 10) && !PLANS[k].images.includes("flowers")) && steps(PLANS.counted) === 383600 && PLANS.counted.views.join("") === "CE" && PLANS.counted.seeds.join() === "11,12,13,14,15" && steps(PLANS.replay) === 30140 && steps(PLANS.dev) === 115080;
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
