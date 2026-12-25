/** M9's exports behind T, one clip at a time: a fact beside T, which does not change. usage: node pace-by-clip.mjs -> out/pace-by-clip.txt */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { WT, median } from "./common.mjs";
const dir = `${WT}/docs/benchmarks/`;
const L = [];
for (const c of ["table", "wall"]) {
    const S = [], R = [], D = [];
    let size = "", n = 0;
    for (const f of readdirSync(dir).filter((f) => f.startsWith(`2026-11-12-tab9-m9-${c}-`) && f.endsWith(".json"))) {
        const j = JSON.parse(readFileSync(dir + f, "utf8"));
        size = `${j.processingResolution.width}x${j.processingResolution.height}`; n++;
        for (const x of j.frames) {
            const s = x.trackerState ?? x.state;
            if (s === "TRACK") { S.push(x.trackerTimings.trackMs); R.push(x.timings.total - x.trackerTimings.trackMs); }
            if (s === "DETECT") D.push(x.trackerTimings.detectMs);
        }
    }
    if (!S.length) throw new Error(`${c}: no TRACK frame read`);
    const m = [S, R, D].map(median);
    L.push(`${c}, ${size}, ${n} exports: ${S.length} TRACK frames, step ${m[0].toFixed(2)}, rest ${m[1].toFixed(2)}, together ${(m[0] + m[1]).toFixed(2)} ms; ${D.length} DETECT frames, detection ${m[2].toFixed(2)} ms`);
}
writeFileSync(new URL("out/pace-by-clip.txt", import.meta.url), L.join("\n") + "\n"); console.log(L.join("\n"));
