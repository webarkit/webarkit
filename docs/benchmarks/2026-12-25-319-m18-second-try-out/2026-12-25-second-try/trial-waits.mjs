/** The trial's longest waits without a fresh pose, with the rows inside them; and the F runs where Z is S. usage: node trial-waits.mjs -> out/trial-waits.txt */
import { readFileSync, writeFileSync } from "node:fs";
import { STARTS, waits } from "./rule.mjs";
const U = (p) => new URL(p, import.meta.url);
const rows = (c, p, a, k) => readFileSync(U(`out/runs/${c}.${p}.${a}.k${k}.frames.jsonl`), "utf8").trim().split("\n").map(JSON.parse);
const L = [];
for (const c of ["pinball-bench", "pinball-bench-table", "pinball-fast"]) for (const p of ["T", "F"]) for (const a of ["S", "Z"]) {
    const last = JSON.parse(readFileSync(U(`out/times/${c}.json`), "utf8")).at(-1);
    let w = null;
    for (const k of STARTS) { const R = rows(c, p, a, k); for (const x of waits(R, p, last)) if (w === null || x.s > w.s) w = { ...x, k, R }; }
    const i = w.R.findIndex((r) => r.frame === w.frame);
    let j = i; while (j < w.R.length && w.R[j].state === "LOST") j++;
    L.push(`${c} ${p} ${a}: ${w.s.toFixed(2)} s, start ${w.k}: ${w.R.slice(Math.max(0, i - 1), j + 1).map((r) => `${r.frame} ${r.state}${r.kept ? "(second)" : r.ss ? "(second refused)" : ""}${r.sh && !r.sh.ok ? `[${r.sh.loss}]` : ""}`).join(" | ")}`);
}
L.push("", "F, runs where Z's rows are S's: second tries run / kept");
for (const c of ["pinball-bench", "pinball-bench-table", "pinball-fast", "pinball-fast-locked", "pinball-distance", "pinball-edge"]) {
    let same = 0, n = 0, m = 0;
    for (const k of STARTS) {
        const Z = rows(c, "F", "Z", k), S = rows(c, "F", "S", k);
        const f = (R) => JSON.stringify(R.map((r) => [r.frame, r.state, r.Ht]));
        if (f(Z) === f(S)) same++;
        n += Z.filter((r) => r.ss).length; m += Z.filter((r) => r.kept).length;
    }
    L.push(`   ${c}: ${same} of 8 runs the same; ${n} / ${m}`);
}
writeFileSync(U("out/trial-waits.txt"), L.join("\n") + "\n"); console.log(L.join("\n"));
