import fs from "node:fs";
const O = "D:/kalwalt-github/webarkit/_reports/2026-12-24-316-exit-reading/out/ext/";
for (const [f, c] of [["comm-a", "pinball-static.mp4"], ["comm-b", "pinball-tilt-mid.mp4"]]) {
  const R = fs.readFileSync(O + f + ".s1.steps.jsonl", "utf8").trim().split("\n").map(JSON.parse).filter((r) => r.clip === c);
  const L = [1, 2, 3, 4].map((l) => new Map(R.filter((r) => r.loop === l).map((r) => [r.frame, r])));
  for (const l of [1, 2, 3]) { let di = 0, du = 0, dt = 0, miss = 0; for (const [k, a] of L[0]) { const b = L[l].get(k); if (!b) { miss++; continue; } di += a.inliers !== b.inliers; du = Math.max(du, Math.abs(a.u - b.u)); dt = Math.max(dt, Math.hypot(a.H[2] - b.H[2], a.H[5] - b.H[5])); }
    console.log(`${c} loop ${l + 1} vs 1: frames missing ${miss}, inlier count differs on ${di}, max |du| ${du.toExponential(2)}, max shift of the target origin ${dt.toExponential(2)} px`); }
}
