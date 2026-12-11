// #290's Stage 1: one refutation per deciding figure. For each passing value, on each deciding
// clip and cell, the deciding wins the record names: discordant events kept by the form, not
// spanning a wrap, classed "win" by the analysis's own classify, in the cells as registered (one
// `device` cell, device-15's runs, for the clips identity found identical; both cells otherwise).
// Prints the largest distance and the largest single corner over the paired step and every kept
// carried step, and the count above 5 px, in the reading given.
//
// Run from the run directory:
//     node <repo>/docs/benchmarks/2026-12-10-290-stage1-refute.cjs [--reading four|three] [--merge fast,table,distance,edge,fast-locked]
//
// Corrected after the results (Qodo on b1efcc7, finding 3): the first version pooled every
// form-kept event of every schedule, wins or not.
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const arg = (name, fallback) => {
    const i = process.argv.indexOf(name);
    return i < 0 ? fallback : process.argv[i + 1];
};
const reading = arg("--reading", "four");
const merged = arg("--merge", "fast,table,distance,edge,fast-locked").split(",").filter(Boolean);
const VALUES = ["C1b:m11:lo0:hiinf", "S:0.42:g1.5", "S:0.42:g2"];
const DECIDING = ["fast", "fast-locked", "distance", "edge"];

(async () => {
    const A = await import(pathToFileURL(path.join(__dirname, "2026-12-10-290-stage1-analysis.mjs")).href);
    const cellOf = (r) =>
        r.schedule === "every" ? "every" : !merged.includes(r.clip) ? `${r.schedule} (modelled)` : r.schedule === "device-15" ? "device (modelled)" : null;
    const corners = (x) => (reading === "three" ? (x.cornerDistances || []).slice(0, 3) : x.cornerDistances || []);
    console.log(`reading ${reading}, margin ${A.GROSS_MARGIN} px, one device cell for ${merged.join(", ")}; form-kept wins only`);
    for (const p of ["forms-bench", "forms-source"]) {
        const L = fs.readFileSync(path.join(p, "events.jsonl"), "utf8").split("\n").slice(1).filter(Boolean).map(JSON.parse);
        for (const f of VALUES) {
            for (const clip of DECIDING) {
                const byCell = new Map();
                for (const e of L) {
                    if (e.form !== f || e.clip !== clip || e.spanWrap || e.direction !== "form-kept") continue;
                    const cell = cellOf(e);
                    if (cell === null) continue;
                    if (A.classify(e, A.GROSS_MARGIN, reading) !== "win") continue;
                    if (!byCell.has(cell)) byCell.set(cell, []);
                    byCell.get(cell).push(e);
                }
                for (const [cell, ev] of byCell) {
                    let mx = 0;
                    let mxc = 0;
                    let n5 = 0;
                    let unjudged = 0;
                    const frames = new Set();
                    for (const e of ev) {
                        frames.add(e.clipFrame);
                        const outs = [e.paired, ...e.steps.filter((s) => s.kept)].filter((s) => s && s.distance != null);
                        // A win whose kept outputs all fall on frames the reference does not accept carries no distance.
                        if (!outs.length) {
                            unjudged++;
                            continue;
                        }
                        const m = Math.max(...outs.map((s) => A.readingDistance(s, reading)));
                        mx = Math.max(mx, m);
                        mxc = Math.max(mxc, ...outs.flatMap(corners));
                        if (m > 5) n5++;
                    }
                    console.log(`${p} ${f} ${clip} ${cell}: wins ${ev.length} on ${frames.size} moments; largest distance ${mx.toFixed(2)}, largest corner ${mxc.toFixed(2)}, wins above 5 px ${n5}; wins with no judged output ${unjudged}`);
                }
            }
        }
    }
})();
