/**
 * The check of `u_geom` against a Monte Carlo, once, on 20 fits of arm D, four per image, chosen by
 * a rule fixed before the run: in `out/fits.jsonl`'s order, the first right fit on a full view at
 * 0.45, the first right fit on a partial view at 0.8, and the first two large fits (either
 * reading); where an image has fewer than two large D fits, the next right fits on partial views at
 * 0.45 take their place.
 *
 * Each step is run again (the frames are rendered again through the tool's own `framesOf`), its
 * inliers' fitted positions are jittered with Gaussian noise, the homography is fitted again with
 * the same weights, and the RMS over the 8 x 8 grid between the refit and the fit is compared with
 * sigma x u_geom.
 *
 * Three readings, per fit:
 *  (b) the formula's own model: noise sigma / sqrt(w_i) on inlier i, a weighted least-squares refit
 *      with the fit's weights. The ratio must be 1: this is the check of the code.
 *  (a) the same refit under EQUAL noise sigma on every inlier: how far the registered form
 *      (J^T W J)^-1 is from the covariance under equal noise (the sandwich form's ratio beside it).
 *  (c) the tracker's own estimator: `robustHomography` started at the fit, on the OBSERVED places
 *      jittered with equal noise: what the IRLS's reweighting adds.
 *
 *     cd D:/kalwalt-github/webarkit-wt/ar2-study
 *     node --experimental-transform-types D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/a3-montecarlo.mjs
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
    mulberry32,
    normalFrom,
    pct,
    project,
    refitHomography,
    rmsBetween,
    sortNum,
    uGeom,
} from "./lib.mjs";
import { IMAGES, isLarge, loadFits } from "./a2-analyse.mjs";

const WT = process.env.AR2_WT ?? "D:/kalwalt-github/webarkit-wt/ar2-study";
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const at = (rel) => pathToFileURL(join(WT, rel)).href;
const tool = await import(at("docs/benchmarks/ar2-study-coverage-copy.mjs"));
const { gridError, gridPoints } = await import(
    at("docs/benchmarks/2026-12-20-306-stage1-levels.mjs")
);

const TRIALS = 2000;
const fits = (await loadFits()).filter((r) => r.arm === "D");
const chosen = [];
for (const image of IMAGES) {
    const mine = fits.filter((r) => r.image === image);
    const picks = [
        mine.find((r) => r.cls === "right" && r.kind === "full" && r.scale === 0.45),
        mine.find((r) => r.cls === "right" && r.kind === "partial" && r.scale === 0.8),
        ...mine.filter(isLarge).slice(0, 2),
    ].filter(Boolean);
    for (const r of mine) {
        if (picks.length >= 4) break;
        if (r.cls === "right" && r.kind === "partial" && r.scale === 0.45 && !picks.includes(r))
            picks.push(r);
    }
    if (picks.length !== 4) throw new Error(`${image}: ${picks.length} fits chosen`);
    chosen.push(...picks);
}

const mods = await tool.loadModules();
const { sw, wf, tf, idx } = mods;
const { robustHomography } = await import(
    at("packages/nft-tracker/src/tracking/robust_homography.ts")
);
const errors = sw.shippedSweepErrors();
const PLAN = tool.PLANS.dev;
const lines = [
    "image kind scale view fraction direction prediction | class inliers u_geom | (b) sigma 0.02, 0.2 | (a) equal noise: registered form, sandwich form | (c) the tracker's IRLS, equal noise 0.2",
];
const ratios = { b002: [], b02: [], a: [], aSandwich: [], c: [] };
const frameCache = new Map();
for (const image of IMAGES) {
    const d = tool.describe(mods, image, ["D"]);
    const target = tf.trackTarget(d.tables.D, idx.DEFAULT_SCALE_STEP);
    const grid = gridPoints(d.image);
    for (const rec of chosen.filter((r) => r.image === image)) {
        const key = `${image}|${rec.kind}|${rec.scale}`;
        if (!frameCache.has(key))
            frameCache.set(
                key,
                tool.framesOf(
                    mods,
                    d,
                    rec.scale,
                    rec.kind,
                    rec.kind === "full" ? PLAN.full : PLAN.partial,
                ),
            );
        const x = frameCache
            .get(key)
            .find(
                (fr) =>
                    fr.view === rec.view &&
                    fr.fraction === rec.fraction &&
                    fr.direction === rec.direction,
            );
        const start = tool.aboutOf(wf, d.image, errors[rec.prediction], x.H);
        const r = tool.stepOf(mods, target, x.frame, start);
        if (!r.ok) throw new Error("the step is not accepted on its second run");
        const e = gridError(wf, d.image, r.H, x.H);
        if (!Object.is(e, rec.e) || r.stats.inliers !== rec.inliers)
            throw new Error(`the step's second run differs: e ${e} against ${rec.e}`);
        const { src, dst } = r.correspondences;
        const w = r.weights;
        const n = w.length;
        const ug = uGeom(r.H, src, w, grid);
        const ugSandwich = uGeom(r.H, src, w, grid, { sandwich: true });
        if (ug !== rec.ug)
            throw new Error(`u_geom ${ug} on the second run, ${rec.ug} in fits.jsonl`);
        const fitted = new Float64Array(2 * n);
        for (let i = 0; i < n; i++) {
            const [u, v] = project(r.H, src[2 * i], src[2 * i + 1]);
            fitted[2 * i] = u;
            fitted[2 * i + 1] = v;
        }
        const seedOf = (salt) => (chosen.indexOf(rec) + 1) * 1000 + salt;
        const run = (sigma, model, salt) => {
            const normal = normalFrom(mulberry32(seedOf(salt)));
            let sum = 0;
            let done = 0;
            const jit = new Float64Array(2 * n);
            for (let t = 0; t < TRIALS; t++) {
                for (let i = 0; i < n; i++) {
                    const s =
                        model === "formula" ? (w[i] > 0 ? sigma / Math.sqrt(w[i]) : 0) : sigma;
                    const base = model === "irls" ? dst : fitted;
                    jit[2 * i] = base[2 * i] + s * normal();
                    jit[2 * i + 1] = base[2 * i + 1] + s * normal();
                }
                let H2;
                if (model === "irls") {
                    const fit = robustHomography(src, jit, r.H, sw.SHIPPED_OPTIONS.fit);
                    if (!fit.ok) continue;
                    H2 = fit.H;
                } else H2 = refitHomography(r.H, src, jit, w);
                if (!H2) continue;
                const d2 = rmsBetween(grid, H2, r.H);
                if (!Number.isFinite(d2)) continue;
                sum += d2 * d2;
                done++;
            }
            return { rms: Math.sqrt(sum / done), done };
        };
        const b002 = run(0.02, "formula", 1);
        const b02 = run(0.2, "formula", 2);
        const a = run(0.02, "equal", 3);
        const c = run(0.2, "irls", 4);
        const R = {
            b002: b002.rms / (0.02 * ug),
            b02: b02.rms / (0.2 * ug),
            a: a.rms / (0.02 * ug),
            aSandwich: a.rms / (0.02 * ugSandwich),
            c: c.rms / (0.2 * ug),
        };
        for (const k of Object.keys(R)) ratios[k].push(R[k]);
        const cls =
            rec.cls === "right" ? "right" : `large ${rec.within1 / rec.inliers >= 0.8 ? "E" : "W"}`;
        lines.push(
            `${image} ${rec.kind} ${rec.scale} ${rec.view} ${rec.fraction ?? "-"} ${rec.direction ?? "-"} ${rec.prediction} | ${cls} ${rec.inliers} ${ug.toFixed(3)} | ${R.b002.toFixed(3)}, ${R.b02.toFixed(3)} | ${R.a.toFixed(3)}, ${R.aSandwich.toFixed(3)} | ${R.c.toFixed(3)} (${c.done} of ${TRIALS} refits)`,
        );
    }
}
const stat = (v) => {
    const s = sortNum(v);
    return `median ${pct(s, 0.5).toFixed(3)}, min ${s[0].toFixed(3)}, max ${s[s.length - 1].toFixed(3)}`;
};
lines.push(
    "",
    `Monte Carlo RMS over the grid / (sigma x u_geom), ${chosen.length} fits, ${TRIALS} trials each:`,
);
lines.push(`(b) the formula's own noise model, sigma 0.02 px: ${stat(ratios.b002)}`);
lines.push(`(b) the formula's own noise model, sigma 0.2 px:  ${stat(ratios.b02)}`);
lines.push(
    `(a) equal noise on every inlier, sigma 0.02 px, against the registered form: ${stat(ratios.a)}`,
);
lines.push(`(a) the same against the sandwich form: ${stat(ratios.aSandwich)}`);
lines.push(
    `(c) the tracker's robustHomography from the fit, equal noise 0.2 px on the observed places, against the registered form: ${stat(ratios.c)}`,
);
lines.push(
    `script SHA-256 ${createHash("sha256")
        .update(readFileSync(fileURLToPath(import.meta.url)))
        .digest("hex")}; node ${process.version}; fits.jsonl as read by a2-analyse.mjs.`,
);
writeFileSync(join(OUT, "a3-montecarlo.txt"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
