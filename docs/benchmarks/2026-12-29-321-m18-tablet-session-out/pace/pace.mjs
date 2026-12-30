// The tablet's pace on the static clip, off arm: medians over the counted loops, as in the registration's "The trial".
//     node pace.mjs <folder of the two new runs' exports, or nothing>
// Imports the serving checkout's own readings; reads, writes nothing. The static clip is not in the session.
import { readFileSync, existsSync } from "node:fs";
const B = "file:///D:/kalwalt-github/webarkit-wt/m18-serve/";
const { loops, stepTimes } = await import(B + "docs/benchmarks/2026-12-27-321-readings.mjs");
const { stats } = await import(B + "examples/js/bench-stats.mjs");
const D = "D:/kalwalt-github/webarkit-wt/m18-serve/docs/benchmarks/";
const T = "D:/kalwalt-github/webarkit/_reports/2026-12-27-321-plan/trial-b/trial/";
const name = (k) => `2026-12-27-321-trial-static-${k}.json`;
const rows = [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => [`M9 static ${k}`, `${D}2026-11-12-tab9-m9-static-${k}.json`]),
    ...[1, 2].map((k) => [`first trial ${k}`, T + name(k)]),
    ...(process.argv[2] ? [1, 2].map((k) => [`after restart ${k}`, `${process.argv[2]}/${name(k)}`]) : []),
];
console.log("run | acquire p50 ms | step p50 ms | rest p50 ms | frames a second | Chrome");
for (const [label, path] of rows) {
    if (!existsSync(path)) { console.log(`${label} | absent: ${path}`); continue; }
    const e = JSON.parse(readFileSync(path, "utf8"));
    const L = loops(e), f = L.flat();
    const p50 = (xs) => stats(xs).p50.toFixed(1);
    const fps = f.length / L.length / e.clipDurationS; // the first trial's definition
    console.log([label, p50(f.map((x) => x.timings.acquire)), p50(stepTimes(e).without), p50(f.map((x) => x.timings.total - x.trackerTimings.trackMs)), fps.toFixed(1), /Chrome\/([\d.]+)/.exec(e.userAgent ?? "")?.[1]].join(" | "));
}
