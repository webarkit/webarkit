/**
 * Part B1's reading against #92's reopening condition (the ruling of 2026-12-19): arm D on the
 * development run's full views at the scales up to 0.45 (0.1, 0.2, 0.305, 0.45; views C and E,
 * seed 11), with the residual limit LIFTED in this script's options (`maxFitRms: Infinity`), since
 * "refuses no right fit" cannot be read on fits today's limit has already filtered. Nothing under
 * `packages/` changes: the option is passed to `trackFrame`.
 *
 *     cd D:/kalwalt-github/webarkit-wt/ar2-study
 *     node --experimental-transform-types D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/b3-lifted.mjs
 *
 * A lifted fit with an RMS of at most 0.6 px is exactly a fit today's limit accepts; the script
 * checks that against `out/fits.jsonl`. Writes `out/b3-rows.jsonl` and `out/b3-lifted.txt`.
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hullArea, uGeom } from "./lib.mjs";
import { IMAGES, loadFits } from "./a2-analyse.mjs";

const WT = process.env.AR2_WT ?? "D:/kalwalt-github/webarkit-wt/ar2-study";
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const at = (rel) => pathToFileURL(join(WT, rel)).href;
const tool = await import(at("docs/benchmarks/ar2-study-coverage-copy.mjs"));
const { gridError, gridPoints } = await import(
    at("docs/benchmarks/2026-12-20-306-stage1-levels.mjs")
);
const { classOf } = await import(at("docs/benchmarks/2026-12-11-294-sweep-scales.mjs"));

const SCALES = [0.1, 0.2, 0.305, 0.45];
const TODAY = 0.6;
const mods = await tool.loadModules();
const { sw, wf, tf, idx } = mods;
if (sw.SHIPPED_OPTIONS.maxFitRms !== TODAY) throw new Error("today's limit is not 0.6");
const LIFTED = { ...sw.SHIPPED_OPTIONS, maxFitRms: Infinity };
const errors = sw.shippedSweepErrors();
const PLAN = tool.PLANS.dev;
const rows = [];
for (const name of IMAGES) {
    const d = tool.describe(mods, name, ["D"]);
    const target = tf.trackTarget(d.tables.D, idx.DEFAULT_SCALE_STEP);
    const grid = gridPoints(d.image);
    const area = d.image.width * d.image.height;
    for (const scale of SCALES)
        for (const x of tool.framesOf(mods, d, scale, "full", PLAN.full))
            for (const k of errors.keys()) {
                const r = tf.trackFrame(
                    x.frame,
                    target,
                    null,
                    tool.aboutOf(wf, d.image, errors[k], x.H),
                    LIFTED,
                    null,
                );
                if (!r.ok) continue;
                const e = gridError(wf, d.image, r.H, x.H);
                const { src } = r.correspondences;
                const w = r.weights;
                const inl = [];
                for (let c = 0; c < w.length; c++)
                    if (w[c] > 0) inl.push([src[2 * c], src[2 * c + 1]]);
                const ug = uGeom(r.H, src, w, grid);
                rows.push({
                    image: name,
                    scale,
                    view: x.view,
                    prediction: k,
                    e,
                    cls: classOf(e, scale, false),
                    clsSens: classOf(e, scale, true),
                    rms: r.stats.rmsError,
                    inliers: r.stats.inliers,
                    hull: hullArea(inl) / area,
                    ug,
                    u: r.stats.rmsError * ug,
                });
            }
    console.error(`${name}: ${rows.length} lifted fits so far`);
}
// A lifted fit at or under 0.6 px is today's accepted fit: the same keys and the same e as fits.jsonl's D rows on these frames.
{
    const today = new Map(
        (await loadFits())
            .filter((r) => r.arm === "D" && r.kind === "full" && r.scale <= 0.45)
            .map((r) => [`${r.image}|${r.scale}|${r.view}|${r.prediction}`, r.e]),
    );
    const mine = rows.filter((r) => r.rms <= TODAY);
    if (mine.length !== today.size)
        throw new Error(
            `${mine.length} lifted fits at or under 0.6 px, fits.jsonl has ${today.size} D fits on these frames`,
        );
    for (const r of mine)
        if (!Object.is(today.get(`${r.image}|${r.scale}|${r.view}|${r.prediction}`), r.e))
            throw new Error("a lifted fit at or under 0.6 px is not fits.jsonl's");
}
const text = rows.map((r) => JSON.stringify(r) + "\n").join("");
writeFileSync(join(OUT, "b3-rows.jsonl"), text);

const uOf = (r) => (r.u === null ? Infinity : r.u);
const f3 = (x) => (x === Infinity ? "inf" : x === -Infinity ? "-" : x.toFixed(3));
const L = [];
L.push(
    `Arm D, full views, scales ${SCALES.join(", ")}, views C and E, seed 11, the residual limit lifted: ${5 * SCALES.length * 2 * errors.length} steps, ${rows.length} lifted fits, ${rows.filter((r) => r.rms <= TODAY).length} of them at or under today's 0.6 px (equal to fits.jsonl's D fits on these frames, key and error).`,
);
L.push(
    "Rule A keeps a fit when u <= t, with no residual limit. Rule B keeps it when rms <= 0.6 px and u <= t. t0 is the largest u among the right fits a rule must not refuse: the only threshold that refuses none of them and keeps the fewest others.",
);
L.push(
    "",
    "image | scale | lifted: right, large sens., large primary | today's 0.6 px: right refused, large sens. kept, large primary kept | rule A at t0: t0, large sens. kept, large primary kept | rule B at its t0 (right fits under 0.6 px): t0, right refused (by the limit), large sens. kept, large primary kept | a t separates right from sens.-large under rule A",
);
for (const image of [...IMAGES, "pooled"])
    for (const scale of [...SCALES, "all"]) {
        const S = rows.filter(
            (r) =>
                (image === "pooled" || r.image === image) && (scale === "all" || r.scale === scale),
        );
        const right = S.filter((r) => r.cls === "right");
        const ls = S.filter((r) => r.clsSens === "large");
        const lp = S.filter((r) => r.cls === "large");
        const t0A = right.length ? Math.max(...right.map(uOf)) : -Infinity;
        const rightB = right.filter((r) => r.rms <= TODAY);
        const t0B = rightB.length ? Math.max(...rightB.map(uOf)) : -Infinity;
        const keptA = (v) => v.filter((r) => uOf(r) <= t0A).length;
        const keptB = (v) => v.filter((r) => r.rms <= TODAY && uOf(r) <= t0B).length;
        const minLs = ls.length ? Math.min(...ls.map(uOf)) : Infinity;
        L.push(
            [
                image,
                scale,
                `${right.length}, ${ls.length}, ${lp.length}`,
                `${right.length - rightB.length}, ${ls.filter((r) => r.rms <= TODAY).length}, ${lp.filter((r) => r.rms <= TODAY).length}`,
                `${f3(t0A)}, ${keptA(ls)}, ${keptA(lp)}`,
                `${f3(t0B)}, ${right.length - rightB.length}, ${keptB(ls)}, ${keptB(lp)}`,
                right.length === 0 || ls.length === 0
                    ? "nothing to separate"
                    : minLs > t0A
                      ? `yes: (${f3(t0A)}, ${f3(minLs)})`
                      : `no: the smallest sens.-large u is ${f3(minLs)}`,
            ].join(" | "),
        );
    }
// One threshold per target, and one for every target: #92's condition reads "at each scale and on each target", so
// the threshold cannot change with the scale. Rule A at the image's own t0 over its four scales, and at the pooled t0.
{
    const right = rows.filter((r) => r.cls === "right");
    const tPool = Math.max(...right.map(uOf));
    L.push(
        "",
        `One threshold, not one per scale. Rule A (u <= t, no residual limit) at each image's own t0 over its four scales, and at the one t0 of all five images (${f3(tPool)}), per scale, beside today's 0.6 px:`,
        "image | its t0 | scale | lifted: right, large sens., large primary | today's: right refused, sens. kept, primary kept | rule A at the image's t0: right refused, sens. kept, primary kept | rule A at the pooled t0: right refused, sens. kept, primary kept",
    );
    for (const image of IMAGES) {
        const mine = rows.filter((r) => r.image === image);
        const tImg = Math.max(...mine.filter((r) => r.cls === "right").map(uOf));
        for (const scale of SCALES) {
            const S = mine.filter((r) => r.scale === scale);
            const rr = S.filter((r) => r.cls === "right");
            const ls = S.filter((r) => r.clsSens === "large");
            const lp = S.filter((r) => r.cls === "large");
            const at = (t) =>
                `${rr.filter((r) => uOf(r) > t).length}, ${ls.filter((r) => uOf(r) <= t).length}, ${lp.filter((r) => uOf(r) <= t).length}`;
            L.push(
                [
                    image,
                    f3(tImg),
                    scale,
                    `${rr.length}, ${ls.length}, ${lp.length}`,
                    `${rr.filter((r) => r.rms > TODAY).length}, ${ls.filter((r) => r.rms <= TODAY).length}, ${lp.filter((r) => r.rms <= TODAY).length}`,
                    at(tImg),
                    at(tPool),
                ].join(" | "),
            );
        }
    }
    L.push(
        "The development run has 4 of #294's 11 scales from 0.10 to 0.45 and no held-out image: these figures can show which of the condition's clauses u already fails, not that it meets any.",
    );
}
L.push(
    "",
    `rows SHA-256 ${createHash("sha256").update(text).digest("hex")}; script SHA-256 ${createHash(
        "sha256",
    )
        .update(readFileSync(fileURLToPath(import.meta.url)))
        .digest("hex")}; node ${process.version}.`,
);
writeFileSync(join(OUT, "b3-lifted.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
