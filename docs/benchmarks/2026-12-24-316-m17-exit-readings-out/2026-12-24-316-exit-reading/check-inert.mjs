// The extended replay on the study's three clips, with the appended fields removed, against the study's hash.
import { readFileSync } from "node:fs"; import { createHash } from "node:crypto";
const h = createHash("sha256"); let n = 0;
for (const c of ["edge", "distance", "fast"]) for (const l of readFileSync(new URL(`out/ext/study-${c}.s1.steps.jsonl`, import.meta.url), "utf8").split("\n").filter(Boolean)) {
    const o = JSON.parse(l); for (const k of ["media", "state", "H", "src", "dst", "weights"]) delete o[k]; h.update(JSON.stringify(o) + "\n"); n++; }
const d = h.digest("hex"); console.log(n, d, d === "cb61e5d531f3274dcd7ee098a1446b9e522af2be1bf3eb28d87c76a362d7c765" ? "EQUAL to the study's" : "DIFFERENT");
