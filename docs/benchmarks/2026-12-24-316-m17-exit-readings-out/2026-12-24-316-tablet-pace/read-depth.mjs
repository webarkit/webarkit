// How deep into the exits the accepted steps reach: distinct accepted frames (loops 1-4) with under 50% / 36% of the poster in view, seeds 1-8.
import { readFileSync, writeFileSync } from "node:fs"; const U = (p) => new URL(p, import.meta.url), O = "../2026-12-24-316-exit-reading/out/", L = [], J = (p) => JSON.parse(readFileSync(U(O + p), "utf8"));
const EX = J("s2-exits-fixed.json");
for (const c of ["exit-board", "exit"]) { const sh = J(`s2-${c}.json`).share; for (const p of ["every", "D15", "D25x2"]) { const r = [], n = [], m = [], d = [];
    for (let k = 1; k <= 8; k++) { const rd = (w) => readFileSync(U(`out/runs/${c}.${p}.s${k}.${w}.jsonl`), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((s) => s.loop >= 1 && s.loop <= 4 && !s.cross && (c === "exit-board" || EX.exit.some((e) => e.name !== "sinistra" && s.frame >= e.first && s.frame <= e.last))); const S = rd("steps"), F = rd("frames"), u = (A, t) => new Set(A.filter((s) => sh[s.frame] < t).map((s) => s.frame)).size;
        r.push(`${u(S, .5)}/${u(F, .5)}`); n.push(`${u(S, .36)}/${u(F, .36)}`); m.push(Math.min(...S.map((s) => sh[s.frame])).toFixed(3)); }
    L.push(`${c}${c === "exit" ? " (without the glare's exit)" : ""} ${p}: accepted/processed distinct frames under 50% in view: ${r.join(" ")}; under 36%: ${n.join(" ")}; least share on an accepted step: ${m.join(" ")}`); } }
writeFileSync(U("out/reading-depth.txt"), L.join("\n") + "\n"); console.log(L.join("\n"));
