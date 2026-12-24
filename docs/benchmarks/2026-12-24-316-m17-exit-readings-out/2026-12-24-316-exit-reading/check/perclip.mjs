import fs from "node:fs";
const O = "D:/kalwalt-github/webarkit/_reports/2026-12-24-316-exit-reading/out/ext/";
const uu = (r) => (r.u === null ? Infinity : r.u);
const key = (r) => JSON.stringify([r.frame, r.inliers, r.u, r.H]);
for (const f of fs.readdirSync(O).filter((x) => x.endsWith(".s1.steps.jsonl"))) {
  const raw = fs.readFileSync(O + f, "utf8").trim().split("\n").map(JSON.parse);
  for (const c of new Set(raw.map((r) => r.clip))) {
    const R = raw.filter((r) => r.clip === c), L = [0, 1, 2, 3, 4, 5].map((l) => R.filter((r) => r.loop === l));
    const n = (p) => { const a = R.filter((r) => r.loop >= 1 && r.loop <= 4 && p(r)); return `${a.length}/${new Set(a.map((r) => r.frame)).size}`; };
    const diff = [2, 3, 4].map((l) => { const s = new Set(L[1].map(key)); const t = new Set(L[l].map(key)); return [L[l].filter((r) => !s.has(key(r))).length, L[1].filter((r) => !t.has(key(r))).length]; });
    const same = [2, 3, 4].map((l) => L[l].length === L[1].length && L[l].every((r, i) => key(r) === key(L[1][i])));
    console.log(`${f} ${c}: per loop ${L.map((x) => x.length)}; steps/frames ${n(() => true)}; CASE ${n((r) => r.inliers <= 13 && uu(r) > 2.246)}; >2.786 ${n((r) => r.inliers <= 13 && uu(r) > 2.786)}; >1.388 ${n((r) => r.inliers <= 13 && uu(r) > 1.388)}; n<=13 ${n((r) => r.inliers <= 13)}; u>2.246 ${n((r) => uu(r) > 2.246)}; loops 2-4 = loop 1: ${same}; dup frames L1 ${L[1].length - new Set(L[1].map((r) => r.frame)).size}` + (same.includes(false) ? ` rows not shared ${JSON.stringify(diff)}` : ""));
    for (const r of R.filter((r) => r.loop > 0 && r.loop < 5 && r.inliers <= 13 && uu(r) > 2.246)) console.log(`   loop ${r.loop} frame ${r.frame} media ${r.media} n ${r.inliers} u ${r.u}`);
  }
}
