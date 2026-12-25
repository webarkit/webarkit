/** The trial's six conditions again, from the rows, with none of rule.mjs or r1-read.mjs. usage: node trial-recount.mjs -> out/trial-recount.txt */
import { readFileSync, writeFileSync } from "node:fs";
const here = (p) => new URL(p, import.meta.url);
const clips = ["pinball-bench", "pinball-bench-table", "pinball-fast", "pinball-fast-locked", "pinball-distance", "pinball-edge"];
const sift = {}, end = {}, D = {};
for (const c of clips) {
    sift[c] = JSON.parse(readFileSync(here(`../2026-12-25-two-starts/out/sift/${c}.json`)));
    for (const p of "TF") for (const a of "SZ") for (let k = 0; k < 8; k++) D[c + p + a + k] = readFileSync(here(`out/runs/${c}.${p}.${a}.k${k}.frames.jsonl`), "utf8").trim().split("\n").map(JSON.parse);
    const t = JSON.parse(readFileSync(here(`out/times/${c}.json`)));
    end[c] = t.at(-1);
}
const mid = (v) => { v = v.slice().sort((x, y) => x - y); return (v[3] + v[4]) / 2; };
const breaks = (R) => { let n = 0, on = false; for (const r of R) { if (on && r.state !== "TRACK") n++; on = r.state === "TRACK"; } return n; };
const rate = (p, a, k, C = clips) => { let n = 0, t = 0; for (const c of C) { const R = D[c + p + a + k]; n += breaks(R); t += end[c] - R[0].media; } return (n * 60) / t; };
const ks = [0, 1, 2, 3, 4, 5, 6, 7];
const px = (c, r) => {
    const E = sift[c].frames[r.frame].H, [P, Q] = sift[c].processing;
    if (!E) return NaN;
    const to = (h, x, y) => { const w = h[6] * x + h[7] * y + h[8]; return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w, w }; };
    let q = 0, n = 0;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
        const x = (i + 0.5) * 64 - 0.5, y = (j + 0.5) * 80 - 0.5, e = to(E, x, y);
        if (e.w > 0 && e.x > -0.5 && e.x < P - 0.5 && e.y > -0.5 && e.y < Q - 0.5) { const h = to(r.Ht, x, y); q += Math.hypot(h.x - e.x, h.y - e.y) ** 2; n++; }
    }
    return Math.sqrt(q / n);
};
const L = [];
L.push(`1: ${(100 * mid(ks.map((k) => 1 - rate("T", "Z", k) / rate("T", "S", k)))).toFixed(1)}% fewer, ${mid(ks.map((k) => rate("T", "S", k) - rate("T", "Z", k))).toFixed(2)} fewer per minute; clips ${clips.map((c) => mid(ks.map((k) => rate("T", "Z", k, [c]) - rate("T", "S", k, [c]))).toFixed(2)).join(" ")}`);
const share = (a, k) => { let n = 0, d = 0; for (const c of clips) for (const r of D[c + "T" + a + k]) { d++; if (r.state === "TRACK") n++; } return (100 * n) / d; };
L.push(`2: ${ks.filter((k) => share("Z", k) > share("S", k)).length} of 8; ${ks.map((k) => `${share("S", k).toFixed(2)} > ${share("Z", k).toFixed(2)}`).join("; ")}`);
for (const p of "TF") {
    const tried = new Set(), wrongTried = new Set(), W = { S: [0, 0], Z: [0, 0] };
    let none = 0;
    for (const c of clips) for (const a of "SZ") for (const k of ks) for (const r of D[c + p + a + k]) {
        if (!r.Ht) continue;
        const e = px(c, r);
        if (Number.isNaN(e)) none++;
        W[a][1]++;
        if (e >= 5) W[a][0]++;
        if (r.ss && r.ss.ok) { tried.add(c + r.frame); if (e >= 5) wrongTried.add(c + r.frame); }
    }
    L.push(`3 ${p}: ${tried.size} distinct, ${wrongTried.size} wrong; 4 ${p}: S ${W.S.join(" of ")}, Z ${W.Z.join(" of ")}; without an error ${none}`);
}
L.push(`5: worst start ${clips.map((c) => Math.max(...ks.map((k) => { const R = D[c + "TZ" + k]; return (100 * R.reduce((n, r) => n + (r.ss ? 1 : 0), 0)) / R.length; })).toFixed(2)).join(" ")}`);
L.push(`6: ${mid(ks.map((k) => rate("F", "Z", k) - rate("F", "S", k))).toFixed(2)} per minute`);
writeFileSync(here("out/trial-recount.txt"), L.join("\n") + "\n");
console.log(L.join("\n"));
