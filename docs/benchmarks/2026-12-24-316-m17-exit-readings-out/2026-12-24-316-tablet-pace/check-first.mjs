// `every` against the first reading's rows, the appended fields removed, byte for byte. usage: check-first.mjs <seeds>
import { readFileSync } from "node:fs"; import { createHash } from "node:crypto";
const sha = (x) => createHash("sha256").update(x).digest("hex"); let bad = 0;
for (const k of process.argv[2].split(",")) for (const c of ["exit", "exit-board"]) for (const w of ["steps", "frames"]) {
    const a = readFileSync(new URL(`../2026-12-24-316-exit-reading/out/ext/${c}.s${k}.${w}.jsonl`, import.meta.url), "utf8");
    const b = readFileSync(new URL(`out/runs/${c}.every.s${k}.${w}.jsonl`, import.meta.url), "utf8").split("\n").filter(Boolean)
        .map((l) => { const o = JSON.parse(l); for (const q of ["proc", "prev", "cur", "cross"]) delete o[q]; return JSON.stringify(o) + "\n"; }).join("");
    if (a !== b) bad++; console.log(c, `seed ${k}`, w, b.split("\n").length - 1, "rows", sha(b).slice(0, 16), a === b ? "EQUAL" : "DIFFERENT"); }
process.exit(bad ? 1 : 0);
