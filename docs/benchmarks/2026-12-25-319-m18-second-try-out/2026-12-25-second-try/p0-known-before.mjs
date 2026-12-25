/**
 * Two facts 00-fissato.md states, from the first check's saved rows. No tracker runs.
 * usage: node p0-known-before.mjs -> out/known-before.txt
 * 1. Every frame, seed 1, no charge: S and Z, TRACK share and interruptions. Loops 1 to 4 of six; an interruption
 *    whose TRACK frame is in the loop before (across the wrap) is not counted.
 * 2. The gaps between frames of the tablet's own clips exit and exit-board, and of the old 30 fps clips.
 */
import { readFileSync, writeFileSync } from "node:fs";
const L = ["1. every frame, seed 1, no charge, loops 1 to 4 (the first check's rows)"];
const rd = (c, a) => readFileSync(new URL(`../2026-12-25-two-starts/out/runs/${c}.every.${a}.s1.frames.jsonl`, import.meta.url), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const eight = ["pinball-bench", "pinball-bench-table", "pinball-fast", "pinball-fast-locked", "pinball-distance", "pinball-edge", "exit", "exit-board"];
for (const c of eight) {
    const o = ["S", "Z"].map((a) => {
        const R = rd(c, a).filter((r) => r.loop >= 1 && r.loop <= 4);
        const n = R.filter((r, i) => i > 0 && r.state !== "TRACK" && R[i - 1].state === "TRACK" && R[i - 1].loop === r.loop).length;
        return { share: (100 * R.filter((r) => r.state === "TRACK").length) / R.length, n };
    });
    L.push(`   ${c}: TRACK ${o[0].share.toFixed(2)}% -> ${o[1].share.toFixed(2)}%, interruptions ${o[0].n} -> ${o[1].n}${o[1].share < o[0].share || o[1].n > o[0].n ? "  Z WORSE" : ""}`);
}
L.push("", "2. the gaps between frames, ms: least, most, and how many are 0.9 ms or more from 33.33");
for (const c of eight.slice(1)) {
    const t = rd(c, "S").filter((r) => r.loop === 0).map((r) => r.media);
    const g = t.slice(1).map((x, i) => (x - t[i]) * 1000);
    L.push(`   ${c}: ${Math.min(...g).toFixed(3)}, ${Math.max(...g).toFixed(3)}, ${g.filter((x) => Math.abs(x - 100 / 3) >= 0.9).length} of ${g.length}`);
}
writeFileSync(new URL("out/known-before.txt", import.meta.url), L.join("\n") + "\n");
console.log(L.join("\n"));
