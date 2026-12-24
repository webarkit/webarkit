// Part D: the steps in the case on exit, per seed, loop 1: and whether each follows a detection.
import { readFileSync, writeFileSync } from "node:fs"; const L = [], ALL = new Map();
for (let k = 1; k <= 8; k++) for (const l of readFileSync(new URL(`out/ext/exit.s${k}.steps.jsonl`, import.meta.url), "utf8").split("\n").filter(Boolean)) {
    const s = JSON.parse(l); if (s.loop !== 1 || !(s.inliers <= 13 && (s.u === null || s.u > 2.246))) continue;
    L.push(`seed ${k} frame ${s.frame} t ${s.media.toFixed(3)} inl ${s.inliers} att ${s.attempted} hull ${s.hull.toFixed(3)} u ${s.u?.toFixed(3)} first ${s.first}`); ALL.set(s.frame, (ALL.get(s.frame) ?? 0) + 1); }
L.push("frames over the eight seeds (seeds): " + [...ALL].sort((a, b) => a[0] - b[0]).map(([f, n]) => `${f} (${n})`).join(", "));
writeFileSync(new URL("out/d2-seeds.txt", import.meta.url), L.join("\n") + "\n"); console.log(L.join("\n"));
