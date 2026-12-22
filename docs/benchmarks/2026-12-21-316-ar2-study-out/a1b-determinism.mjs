/**
 * The two extraction runs, line for line: run 2 adds `dT` and `dP` to every fit and the whole
 * geometry to every 50th right fit of a job; every field run 1 wrote must be in run 2 with the
 * same value. Writes `out/a1b-determinism.txt`.
 *
 *     node D:/kalwalt-github/webarkit/_reports/2026-12-21-ar2-study/a1b-determinism.mjs
 */

import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "out");
const lines = (file) =>
    createInterface({ input: createReadStream(join(OUT, file)), crlfDelay: Infinity })[
        Symbol.asyncIterator
    ]();
const a = lines("fits-run1.jsonl");
const b = lines("fits.jsonl");
let n = 0;
let different = 0;
let samples = 0;
let first = null;
for (;;) {
    const [x, y] = [await a.next(), await b.next()];
    if (x.done !== y.done)
        throw new Error(`the two runs have a different number of fits (after ${n})`);
    if (x.done) break;
    n++;
    const r1 = JSON.parse(x.value);
    const r2 = JSON.parse(y.value);
    if (
        !Array.isArray(r2.dT) ||
        !Array.isArray(r2.dP) ||
        r2.dT.length !== r2.inliers ||
        r2.dP.length !== r2.inliers
    )
        throw new Error(`fit ${n}: run 2 has no dT or dP of its inliers' length`);
    if (r2.sample) samples++;
    // Run 1's fields, in run 1's order, read from run 2.
    const same = Object.keys(r1).every((k) => JSON.stringify(r1[k]) === JSON.stringify(r2[k]));
    if (!same) {
        different++;
        first ??= `fit ${n}: ${Object.keys(r1)
            .filter((k) => JSON.stringify(r1[k]) !== JSON.stringify(r2[k]))
            .join(", ")}`;
    }
}
const text = `${n} fits in each run; ${different} with a field of run 1 that run 2 does not repeat${first ? ` (the first: ${first})` : ""}; ${samples} right fits of run 2 carry their whole geometry.\n`;
writeFileSync(join(OUT, "a1b-determinism.txt"), text);
console.log(text);
if (different) process.exit(1);
