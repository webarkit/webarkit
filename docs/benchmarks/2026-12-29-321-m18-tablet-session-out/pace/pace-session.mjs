// The tablet's pace over the session, by clip and arm, beside M9's runs of the same clips. Medians over the counted loops; frames a second as in pace.mjs.
import { readFileSync } from "node:fs";
const B = "file:///D:/kalwalt-github/webarkit-wt/m18-serve/", D = "D:/kalwalt-github/webarkit-wt/m18-serve/docs/benchmarks/", S = "D:/kalwalt-github/m18-sessione/counted/";
const { loops, stepTimes } = await import(B + "docs/benchmarks/2026-12-27-321-readings.mjs");
const { stats } = await import(B + "examples/js/bench-stats.mjs");
const T = JSON.parse(readFileSync(`${D}2026-12-27-321-session-table.json`, "utf8"));
const one = (p) => { const e = JSON.parse(readFileSync(p, "utf8")), L = loops(e), f = L.flat(), m = (x) => stats(x).p50;
    return { acquire: m(f.map((x) => x.timings.acquire)), step: m(stepTimes(e).without), rest: m(f.map((x) => x.timings.total - x.trackerTimings.trackMs)), restTrack: m(f.filter((x) => x.state === "TRACK").map((x) => x.timings.total - x.trackerTimings.trackMs)), detect: m(f.filter((x) => x.state !== "TRACK").map((x) => x.timings.total)), fps: f.length / L.length / e.clipDurationS }; };
const row = (label, ps) => { const r = ps.map(one); console.log([label, ps.length, ...["acquire", "step", "rest", "restTrack", "detect", "fps"].map((k) => { const v = r.map((x) => x[k]); return `${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)} (${Math.min(...v).toFixed(1)} to ${Math.max(...v).toFixed(1)})`; })].join(" | ")); };
console.log("runs | n | acquire p50 | step p50 | rest p50, all | rest p50, TRACK | whole time p50, not TRACK | frames a second        (mean of the runs' figures, least to most)");
for (const [c, a] of [["table", 17], ["wall", 25]]) { row(`M9 ${c}`, [0, 1, 2, 3, 4, 5, 6, 7].map((k) => `${D}2026-11-12-tab9-m9-${c}-${a + k}.json`)); for (const arm of ["off", "on"]) row(`M18 ${c} ${arm}`, T.counted.filter((r) => r.clip === c && r.arm === arm).map((r) => `${S}${r.exportName}.json`)); }
for (const arm of ["off", "on"]) row(`M18 handfar ${arm}`, T.counted.filter((r) => r.clip === "handfar" && r.arm === arm).map((r) => `${S}${r.exportName}.json`));
