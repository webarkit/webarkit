// Part C: u beside the measured error on exit-board, partial frames, loop 1, by band of the share in view. From out/c-steps.csv.
import { readFileSync, writeFileSync } from "node:fs"; import { pct, sortNum } from "./lib.mjs";
const [h, ...r] = readFileSync(new URL("out/c-steps.csv", import.meta.url), "utf8").trim().split("\n").map((l) => l.split(","));
const R = r.map((x) => Object.fromEntries(h.map((k, i) => [k, isNaN(x[i]) ? x[i] : Number(x[i])]))).filter((x) => x.loop === 1);
const q = (v, d = 2) => { v = sortNum(v); return `${v[0].toFixed(d)} / ${pct(v, .5).toFixed(d)} / ${v.at(-1).toFixed(d)}`; }; const L = ["share | frames | inliers | hull | u px | e px | e target px | e in view px | e/u   (min / p50 / max)"];
for (const [a, b] of [[1, 1.01], [.8, 1], [.6, .8], [.45, .6], [.35, .45], [0, .35]]) { const X = R.filter((x) => x.share >= a && x.share < b); if (X.length) L.push(`${a}-${Math.min(b, 1)} | ${X.length} | ${q(X.map((x) => x.inliers), 0)} | ${q(X.map((x) => x.hull), 3)} | ${q(X.map((x) => x.u))} | ${q(X.map((x) => x.e_frame))} | ${q(X.map((x) => x.e_target))} | ${q(X.map((x) => x.eview_frame))} | ${q(X.map((x) => x.e_frame / x.u))}`); }
const low = R.filter((x) => x.inliers <= 13); L.push(`steps with at most 13 inliers: ${low.length} frames, u ${q(low.map((x) => x.u))}, e ${q(low.map((x) => x.e_frame))}, e target ${q(low.map((x) => x.e_target))}`);
const und = R.filter((x) => x.primary === "undecided"); L.push(`undecided on the primary: frames ${und.map((x) => x.frame).join(" ")}; e target ${q(und.map((x) => x.e_target))}; inliers ${q(und.map((x) => x.inliers), 0)}`);
writeFileSync(new URL("out/c2-u-vs-e.txt", import.meta.url), L.join("\n") + "\n"); console.log(L.join("\n"));
