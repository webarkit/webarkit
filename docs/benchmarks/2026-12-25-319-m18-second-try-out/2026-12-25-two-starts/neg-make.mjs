/**
 * A copy of a5-starts.mjs with one rule broken on purpose, for run-negatives.sh. The original is never written:
 * each copy is neg-a5-<name>.mjs beside it, made by one exact substitution that must match once, and removed by
 * run-negatives.sh when it ends. usage: node neg-make.mjs <name>
 */
import { readFileSync, writeFileSync } from "node:fs";
const U = (p) => new URL(p, import.meta.url);
const FAULTS = {
    // W runs its second start at 20 inliers or fewer instead of 13.
    w20: ["const W_INLIERS = 13;", "const W_INLIERS = 20;"],
    // Only a kept second start is charged.
    "charge-kept": ["(charge && second ? 1 : 0)", "(charge && second && e.kept ? 1 : 0)"],
    // The rows say a second start was charged; the schedule does not move.
    "charge-unapplied": ["            extra * STEP_MS +\n", "            0 * extra * STEP_MS +\n"],
    // A kept second start leaves the lock's previous pose where it was.
    "lock-prev": ["                this.lock = { previous: lock.current, current: r2.H };\n            }\n        } else if", "                this.lock = { previous: lock.previous, current: r2.H };\n            }\n        } else if"],
    // Zx and Wx run the second start across the loop too.
    "zx-cross": ["        if (skipCross && crossNow) wants = false;\n", ""],
    // Sp runs Z's second start.
    "sp-second": ['Sp: "S", Z: "Z"', 'Sp: "Z", Z: "Z"'],
};
const name = process.argv[2];
if (!FAULTS[name]) throw new Error(`unknown fault ${name}: ${Object.keys(FAULTS).join(", ")}`);
const s = readFileSync(U("a5-starts.mjs"), "utf8");
const [a, b] = FAULTS[name];
const n = s.split(a).length - 1;
if (n !== 1) throw new Error(`${name}: the text to break is found ${n} times, not once`);
writeFileSync(U(`neg-a5-${name}.mjs`), s.replace(a, () => b));
