// Every wrong DETECT pose of the counted loops: clip, frame, run, arm, loop, px, inliers; and whether the next frame is TRACK.
import { readFileSync } from "node:fs";
const B = "D:/kalwalt-github/webarkit-wt/m18-serve/docs/benchmarks/", S = "D:/kalwalt-github/m18-sessione/counted/";
const { loops, judgeOf, readJudge } = await import(`file:///${B}2026-12-27-321-readings.mjs`);
const T = JSON.parse(readFileSync(`${B}2026-12-27-321-session-table.json`, "utf8")), says = judgeOf(readJudge());
console.log("clip | frame | media s | run | arm | loop | px | inliers | next frame"); let n = 0;
for (const r of T.counted) for (const l of loops(JSON.parse(readFileSync(`${S}${r.exportName}.json`, "utf8")))) l.forEach((f, j) => { if (f.state === "TRACK" || !f.ok || !f.H) return; const w = says(r.clip, f.mediaTimeSeconds, f.H); if (!w.wrong) return; n++; const g = l[j + 1]; console.log([r.clip, w.frame, f.mediaTimeSeconds.toFixed(3), r.run, r.arm, f.loop, w.px.toFixed(1), f.numInliers, g?.state === "TRACK" ? `TRACK, ${says(r.clip, g.mediaTimeSeconds, g.H).px.toFixed(1)} px` : (g?.state ?? "end")].join(" | ")); });
console.log(`\n${n} wrong detections`);
