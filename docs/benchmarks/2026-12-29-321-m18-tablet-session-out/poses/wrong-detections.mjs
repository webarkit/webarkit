// The wrong poses of the DETECT frames, by clip and arm, and where they fall in a loop: before the run's own first TRACK of the loop, between it and the pair's common start, or after. Then the long waits, run by run.
import { readFileSync } from "node:fs";
const B = "D:/kalwalt-github/webarkit-wt/m18-serve/docs/benchmarks/", S = "D:/kalwalt-github/m18-sessione/counted/";
const { loops, judgeOf, readJudge, commonStart, figures } = await import(`file:///${B}2026-12-27-321-readings.mjs`);
const T = JSON.parse(readFileSync(`${B}2026-12-27-321-session-table.json`, "utf8")), says = judgeOf(readJudge());
const E = new Map(T.counted.map((r) => [r.run, JSON.parse(readFileSync(`${S}${r.exportName}.json`, "utf8"))]));
const out = {}, frames = {}, tries = {};
for (const r of T.counted) {
    const mate = T.counted.find((q) => q.clip === r.clip && q.pair === r.pair && q.arm !== r.arm), L = loops(E.get(r.run)), M = loops(E.get(mate.run));
    const k = `${r.clip} ${r.arm}`, o = (out[k] ??= { detections: 0, wrong: 0, beforeFirstTrack: 0, untilCommonStart: 0, after: 0, firstTrackAfterWrong: 0 });
    L.forEach((l, i) => {
        const first = l.findIndex((f) => f.state === "TRACK");
        // the common start, by the words: the first clip time at which both runs' last shown frame is TRACK
        let start = Infinity; const at = (x, t) => { let g = null; for (const f of x) if (f.mediaTimeSeconds <= t) g = f; else break; return g; };
        for (const t of [...l, ...M[i]].map((f) => f.mediaTimeSeconds).sort((a, b) => a - b)) if (at(l, t)?.state === "TRACK" && at(M[i], t)?.state === "TRACK") { start = l.indexOf(at(l, t)); break; }
        l.forEach((f, j) => { if (f.state === "TRACK" || !f.ok || !f.H) return; o.detections++; const w = says(r.clip, f.mediaTimeSeconds, f.H); if (!w.wrong) return; o.wrong++; o[j < first ? "beforeFirstTrack" : j < start ? "untilCommonStart" : "after"]++; (frames[k] ??= {})[w.frame] = Math.max(frames[k][w.frame] ?? 0, +w.px.toFixed(1)); if (l[j + 1]?.state === "TRACK") o.firstTrackAfterWrong++; });
    });
}
console.table(out);
for (const [k, v] of Object.entries(frames)) console.log(k, "clip frame: px", JSON.stringify(v));
console.log("\nlong waits a minute (and their seconds), wall, by pair: off -> on");
for (const c of ["table", "wall", "handfar"]) for (const p of [1, 2, 3, 4, 5, 6, 7, 8]) { const g = (a) => { const b = figures(E.get(T.counted.find((r) => r.clip === c && r.pair === p && r.arm === a).run)).beside; return `${b.longWaits.toFixed(2)} (${b.longWait.toFixed(2)})`; }; console.log(c, p, g("off"), "->", g("on")); }
