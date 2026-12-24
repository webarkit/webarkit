// Every decimal figure of the report must be a rounding of a number in the saved outputs. usage: check-figures.mjs [report]
import { readFileSync, readdirSync } from "node:fs"; const U = (p) => new URL(p, import.meta.url);
const files = [...readdirSync(U("out/")).filter((f) => /^(reading.*|bench.*)\.txt$/.test(f)).map((f) => "out/" + f), "../2026-12-24-316-exit-reading/out/p1-pictures.txt"];
const nums = files.flatMap((f) => (readFileSync(U(f), "utf8").match(/\d+\.\d+/g) ?? []).map(Number));
const t = readFileSync(process.argv[2] ?? U("ritmo-tablet-316.md"), "utf8"); let n = 0, bad = 0;
for (const m of t.matchAll(/\d+,\d+(?![\d,])/g)) { if (/^\d+, /.test(m[0])) continue; n++; const [, d] = m[0].split(","), v = Number(m[0].replace(",", ".")), h = .5000001 * 10 ** -d.length; if (!nums.some((x) => Math.abs(x - v) <= h)) { bad++; console.log("NOT FOUND", m[0], "|", t.slice(Math.max(0, m.index - 40), m.index + 25).replace(/\n/g, " ")); } }
console.log(`${n} decimal figures, ${bad} not found`);
