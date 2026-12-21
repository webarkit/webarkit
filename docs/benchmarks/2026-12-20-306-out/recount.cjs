// An independent recount of #306's four conditions and verdict, from the rows and the timing file: no
// function of the tool, and the classes recomputed from the error.
//     node recount.cjs <folder with rows.jsonl and timing.jsonl>
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const dir = process.argv[2];
const load = (file) => {
    const lines = fs.readFileSync(path.join(dir, file), "utf8").split("\n");
    const rows = lines.slice(1).filter((l) => l !== "");
    const hash = crypto.createHash("sha256");
    for (const l of rows) hash.update(l + "\n");
    console.log(`${file}: ${rows.length} rows, without their header line SHA-256 ${hash.digest("hex")}`);
    return rows.map((l) => JSON.parse(l));
};
const tally = {};
for (const r of load("rows.jsonl")) {
    const t = (((tally[r.image] ??= {})[r.arm] ??= {})[r.scale] ??= { steps: 0, accepted: 0, right: 0, primary: 0, sensitivity: 0, start: 0, startRight: 0, none: 0 });
    t.steps += 1;
    if (r.loss === "no-table") t.none += 1;
    const right = r.ok && r.e < 0.5;
    if (r.ok) t.accepted += 1;
    if (right) t.right += 1;
    if (r.ok && !right && r.e / r.scale >= 5 / 0.45) t.primary += 1;
    if (r.ok && !right && r.e >= 5) t.sensitivity += 1;
    if (r.label === "identity") {
        t.start += 1;
        if (right) t.startRight += 1;
    }
}
const ms = {};
for (const r of load("timing.jsonl")) (((ms[r.image] ??= {})[r.arm] ??= {})[r.scale] ??= []).push(r.ms);
const median = (v) => Float64Array.from(v).sort()[Math.floor(v.length / 2)];
const images = Object.keys(tally);
const failures = { C3: [], C5: [], B: [], S: [] };
console.log("\nEach line: 1, the scales where the right fits are too few; 2, large fits against those allowed, primary and sensitivity; 3, the scales where a step from the true pose is not right; 4, the scales where the p50 is above 1.10 times D's, and the largest ratio.");
for (const arm of Object.keys(failures)) for (const image of images) {
    const mine = tally[image][arm];
    const control = tally[image].D;
    const scales = Object.keys(mine).map(Number).sort((a, b) => a - b);
    if (scales.some((s) => mine[s].none)) {
        failures[arm].push(`table ${image}`);
        console.log(`${arm} ${image}: no table`);
        continue;
    }
    const one = scales.filter((s) => (s < 0.5 ? mine[s].right < control[s].right : mine[s].right < control[s].right - 0.02 * mine[s].steps));
    const add = (t, k) => scales.reduce((n, s) => n + t[s][k], 0);
    const tenth = Math.floor(add(mine, "accepted") * 0.001 + 1e-9);
    const large = ["primary", "sensitivity"].map((k) => [k, add(mine, k), Math.max(add(control, k), tenth)]);
    const two = large.filter(([, n, most]) => n > most).map(([k]) => k);
    const three = scales.filter((s) => s > 0.12 && mine[s].startRight < mine[s].start);
    const ratio = scales.map((s) => median(ms[image][arm][s]) / median(ms[image].D[s]));
    const four = scales.filter((_, i) => ratio[i] > 1.1);
    for (const [n, bad] of [[1, one], [2, two], [3, three], [4, four]]) if (bad.length) failures[arm].push(`${n} ${image} (${bad.join(", ")})`);
    console.log(`${arm} ${image}: 1 ${one.join(", ") || "holds"}; 2 ${large.map(([k, n, most]) => `${k} ${n} of ${most}`).join(", ")}, ${two.length ? "FAILS" : "holds"}; 3 ${three.join(", ") || "holds"}; 4 ${four.join(", ") || "holds"}, ${Math.max(...ratio).toFixed(3)}`);
}
console.log("");
for (const [arm, f] of Object.entries(failures)) console.log(`${arm}: ${f.length ? `FAIL: ${f.join("; ")}` : "PASS"}`);
console.log(`first to pass, in the order C3, C5, B, S: ${Object.keys(failures).find((a) => !failures[a].length) ?? "none"}`);
for (const [arm, f] of Object.entries(failures)) if (images.includes("flowers")) {
    const [held, others] = [f.some((x) => x.includes("flowers")), f.some((x) => !x.includes("flowers"))];
    console.log(`${arm} on flowers: ${held ? "FAIL" : "PASS"}, on the others: ${others ? "FAIL" : "PASS"}`);
}
