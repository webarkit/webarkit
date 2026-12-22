/**
 * Part A, the look-alikes seen from the tables: for every patch of every development table, its
 * pyramid level, its structure tensor's eigenvalue ratio, and how well it correlates with the
 * target's own level image AWAY from itself: the highest ZNCC over integer displacements in two
 * rings of the patch's own level px, (2, 8] and (8, 32]. Then the misplaced inliers that Part A
 * calls look-alikes are joined to their patches: do they come from a few patches that a
 * compile-time test of this kind would have flagged?
 *
 * The rings are this study's, fixed before the run: AR2's `featureMap.c` scores a feature by its
 * highest correlation over displacements from just over 2 px to 10 px along an axis, in pixels of
 * the image-set image the feature is used at (about one frame px there); in target level-0 px that
 * is 4.4 to 22 px at 0.45 and 2.5 to 12.5 px at 0.8.
 *
 *     cd D:/kalwalt-github/webarkit-wt/ar2-study
 *     node --experimental-transform-types --max-old-space-size=8192 D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/a5-tables.mjs
 *
 * Numbers only; nothing made from an image's pixels is written. Writes `out/a5-tables.txt` and
 * `out/a5-patches.jsonl`.
 */

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pct, sortNum, structureTensor, zncc } from "./lib.mjs";
import { IMAGES, classEW, isLarge, loadFits, tableShas } from "./a2-analyse.mjs";

const WT = process.env.AR2_WT ?? "D:/kalwalt-github/webarkit-wt/ar2-study";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "out");
const at = (rel) => pathToFileURL(join(WT, rel)).href;
const tool = await import(at("docs/benchmarks/ar2-study-coverage-copy.mjs"));
const P = 16;
const RINGS = [
    ["near", 2, 8],
    ["far", 8, 32],
];
const mods = await tool.loadModules();
const { idx } = mods;
const ARMS = tool.PLANS.dev.arms;
const shas = tableShas();
const patches = new Map();
const lines = [];
const records = [];
lines.push(
    "Every patch of every development table: its level, its tensor's smaller / larger eigenvalue, and the highest ZNCC with the target's own level image over integer displacements d with 2 < |d| <= 8 (near) and 8 < |d| <= 32 (far), in the patch's own level px; a window that leaves the level image is not tried.",
);
lines.push(
    "",
    "image arm | patches | level 0 / 1 / 2 | tensor ratio min, p10, p50 | near: p50, p90, patches >= 0.6, >= 0.8 | far: p50, p90, patches >= 0.6, >= 0.8",
);
for (const name of IMAGES) {
    const d = tool.describe(mods, name, ARMS);
    const built = idx.buildFramePyramid(d.image, { levels: 3, scaleStep: idx.DEFAULT_SCALE_STEP });
    if (!built.ok) throw new Error(built.reason);
    const levels = built.pyramid.levels;
    const done = new Map();
    for (const arm of ARMS) {
        const t = d.tables[arm];
        const sha = shas[`${name}|${arm}`];
        if (!t || d.facts[arm].sha !== sha) throw new Error(`${name} ${arm}: not dev.txt's table`);
        if (!done.has(sha)) {
            const rows = [];
            for (let q = 0; q < t.count; q++) {
                const pix = t.pixels.subarray(q * P * P, (q + 1) * P * P);
                const L = levels[t.level[q]];
                const ten = structureTensor(pix, P);
                const best = { near: -1, far: -1 };
                const win = new Float64Array(P * P);
                for (let jj = -32; jj <= 32; jj++)
                    for (let ii = -32; ii <= 32; ii++) {
                        const r = Math.hypot(ii, jj);
                        const ring = RINGS.find(([, lo, hi]) => r > lo && r <= hi);
                        if (!ring) continue;
                        const left = t.left[q] + ii;
                        const top = t.top[q] + jj;
                        if (left < 0 || top < 0 || left + P > L.width || top + P > L.height)
                            continue;
                        for (let j = 0; j < P; j++)
                            for (let i = 0; i < P; i++)
                                win[j * P + i] = L.data[(top + j) * L.width + left + i];
                        const z = zncc(win, pix);
                        if (z > best[ring[0]]) best[ring[0]] = z;
                    }
                rows.push({
                    q,
                    level: t.level[q],
                    ratio: ten.l1 > 0 ? ten.l2 / ten.l1 : 1,
                    near: best.near,
                    far: best.far,
                    score: t.score[q],
                });
            }
            done.set(sha, rows);
        }
        const rows = done.get(sha);
        patches.set(`${name}|${arm}`, rows);
        for (const r of rows) records.push({ image: name, arm, ...r });
        const lv = [0, 1, 2].map((l) => rows.filter((r) => r.level === l).length);
        const ratio = sortNum(rows.map((r) => r.ratio));
        const s = (k) => sortNum(rows.map((r) => r[k]));
        const part = (k) =>
            `${pct(s(k), 0.5).toFixed(2)}, ${pct(s(k), 0.9).toFixed(2)}, ${rows.filter((r) => r[k] >= 0.6).length}, ${rows.filter((r) => r[k] >= 0.8).length}`;
        lines.push(
            `${name} ${arm} | ${rows.length} | ${lv.join(" / ")} | ${ratio[0].toFixed(3)}, ${pct(ratio, 0.1).toFixed(3)}, ${pct(ratio, 0.5).toFixed(3)} | ${part("near")} | ${part("far")}`,
        );
    }
}
writeFileSync(join(OUT, "a5-patches.jsonl"), records.map((r) => JSON.stringify(r) + "\n").join(""));

// The look-alike inliers of the large fits, joined to their patches.
const large = (await loadFits()).filter(isLarge);
lines.push(
    "",
    "The misplaced inliers of the large fits whose first cause is 'look-alike' (Part A), joined to their patch: how many, on how many distinct patches of the table, and their patch's ring values.",
    "set | class | look-alike inliers | their offset within (2, 8] / (8, 32] / other level px | distinct (image, table, patch) | on a patch with near >= 0.6 | with far >= 0.6 | the patches of those tables in all | of them with near >= 0.6 | with far >= 0.6",
);
for (const [setName, pick] of [
    ["D alone", (r) => r.arm === "D"],
    ["all 20 arms", () => true],
])
    for (const cls of ["W", "E"]) {
        const sel = large.filter((r) => pick(r) && classEW(r) === cls);
        let n = 0;
        let nearRing = 0;
        let farRing = 0;
        let other = 0;
        let onNear = 0;
        let onFar = 0;
        const distinct = new Set();
        const tables = new Set();
        for (const r of sel)
            for (const o of r.inl) {
                if (o.cause !== 2) continue;
                n++;
                const p = patches.get(`${r.image}|${r.arm}`)[o.q];
                if (p.q !== o.q) throw new Error("a patch index that is not its row");
                if (o.offLevel > 2 && o.offLevel <= 8) nearRing++;
                else if (o.offLevel > 8 && o.offLevel <= 32) farRing++;
                else other++;
                if (p.near >= 0.6) onNear++;
                if (p.far >= 0.6) onFar++;
                distinct.add(`${r.image}|${shas[`${r.image}|${r.arm}`]}|${o.q}`);
                tables.add(`${r.image}|${r.arm}`);
            }
        const all = [...tables].flatMap((k) => patches.get(k));
        lines.push(
            `${setName} | ${cls} | ${n} | ${nearRing} / ${farRing} / ${other} | ${distinct.size} | ${onNear} | ${onFar} | ${all.length} | ${all.filter((p) => p.near >= 0.6).length} | ${all.filter((p) => p.far >= 0.6).length}`,
        );
    }
// Which patches carry the look-alikes on arm D, per image.
lines.push(
    "",
    "Arm D, per image: the patches whose inliers were look-alikes in a large fit (patch index: times, its level, near, far), and the table's patches with far >= 0.6.",
);
for (const name of IMAGES) {
    const count = new Map();
    for (const r of large) {
        if (r.arm !== "D" || r.image !== name) continue;
        for (const o of r.inl) if (o.cause === 2) count.set(o.q, (count.get(o.q) ?? 0) + 1);
    }
    const rows = patches.get(`${name}|D`);
    const text = [...count]
        .sort((a, b) => b[1] - a[1])
        .map(
            ([q, k]) =>
                `${q}: ${k}x, level ${rows[q].level}, near ${rows[q].near.toFixed(2)}, far ${rows[q].far.toFixed(2)}`,
        );
    lines.push(
        `${name}: ${text.length ? text.join("; ") : "none"} | patches with far >= 0.6: ${rows.filter((p) => p.far >= 0.6).length} of ${rows.length}, with near >= 0.6: ${rows.filter((p) => p.near >= 0.6).length}`,
    );
}
writeFileSync(join(OUT, "a5-tables.txt"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
