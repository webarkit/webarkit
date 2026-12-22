/**
 * How much of the target a "full" view shows: the tool's views C and E at the development run's
 * six full-view scales and at 0.8, beside this study's P1 and P2 (their figures are in
 * `out/b2-rigid.txt`). A full view is the target centred in the frame with no extra offset; at the
 * small frame sizes a rolled target's corners can leave the frame.
 *
 *     cd D:/kalwalt-github/webarkit-wt/ar2-study
 *     node --experimental-transform-types D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/b2b-visible.mjs
 *
 * The views' homographies come from the tool copy's own `framesOf`, so nothing is retyped; its
 * `render` runs with them, on views C and E and seed 11 only.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const WT = process.env.AR2_WT ?? "D:/kalwalt-github/webarkit-wt/ar2-study";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "out");
const at = (rel) => pathToFileURL(join(WT, rel)).href;
const tool = await import(at("docs/benchmarks/ar2-study-coverage-copy.mjs"));
const { frameOf } = await import(at("docs/benchmarks/2026-12-20-306-stage1-levels.mjs"));
const mods = await tool.loadModules();
const PLAN = tool.PLANS.dev;
const lines = ["image | scale | frame | visible fraction of the target, view C | view E"];
for (const name of PLAN.images) {
    const d = tool.describe(mods, name, ["D"]);
    for (const scale of [...PLAN.full.scales, 0.8].sort((a, b) => a - b)) {
        const frame = frameOf(d.image, scale);
        const shots = tool.framesOf(mods, d, scale, "full", PLAN.full);
        const v = (view) => tool.visibleFraction(mods.wf, shots.find((s) => s.view === view).H, d.image, frame).toFixed(4);
        lines.push(`${name} | ${scale} | ${frame.width}x${frame.height} | ${v("C")} | ${v("E")}`);
    }
}
writeFileSync(join(OUT, "b2b-visible.txt"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
