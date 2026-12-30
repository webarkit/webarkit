// One picture for each distinct clip frame with a wrong pose, the farthest pose on it. node wrong-frames.mjs <counted> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { read } from "./wrong-poses.mjs";
const ROOT = "D:/kalwalt-github/webarkit-wt/m18-serve/", B = `${ROOT}docs/benchmarks/`, [dir, out] = process.argv.slice(2);
const T = JSON.parse(readFileSync(`${B}2026-12-27-321-session-table.json`, "utf8")), J = JSON.parse(readFileSync(`${B}2026-12-27-321-judge.json`, "utf8"));
const all = T.counted.flatMap((r) => read(JSON.parse(readFileSync(`${dir}/${r.exportName}.json`, "utf8")), r.clip, r.run, r.arm));
const best = new Map();
for (const p of all.filter((p) => p.wrong)) { const k = `${p.clip}-${p.frame}-${p.arm}`; if (!(best.get(k)?.px >= p.px)) best.set(k, p); }
writeFileSync(out, JSON.stringify([...best.values()].map((p) => ({ clip: p.clip, file: ROOT + J.clips[p.clip].file, frame: p.frame, H: p.H, M: J.clips[p.clip].frames[p.frame].H, processing: J.clips[p.clip].processing, title: `${p.clip} f${p.frame} ${p.arm} run ${p.run} loop ${p.loop}: ${p.px.toFixed(1)} px, ${p.inliers} inliers, ${p.origin}`, name: `wrong-${p.clip}-${p.frame}-${p.arm}` }))));
const q = (a, x) => a[Math.min(a.length - 1, Math.floor(x * a.length))];
for (const c of ["table", "wall", "handfar"]) { const a = all.filter((p) => p.clip === c && p.origin === "second try").map((p) => p.px).sort((x, y) => x - y), n = all.filter((p) => p.clip === c && p.origin === "second try").map((p) => p.inliers).sort((x, y) => x - y); console.log(c, "kept", a.length, "distinct frames", new Set(all.filter((p) => p.clip === c && p.origin === "second try").map((p) => p.frame)).size, "px p50", q(a, .5).toFixed(2), "max", a.at(-1).toFixed(2), "| inliers min", n[0], "p50", q(n, .5)); }
