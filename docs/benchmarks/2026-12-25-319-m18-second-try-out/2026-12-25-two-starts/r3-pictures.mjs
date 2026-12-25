/**
 * The poses to draw: every distinct accepted pose that is far from SIFT's estimate, unjudged, or large on
 * exit-board. usage: node --max-old-space-size=8192 r3-pictures.mjs  ->  out/read/pictures.json, out/pictures-list.txt
 * Distinct: by clip, frame and where the pose puts the target's four corners, to the pixel. One picture each
 * (p-pictures.py); the list says which schedules, arms and seeds accept it, and what arm S has on that frame in
 * the first of those runs.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const U = (p) => new URL(p, import.meta.url);
const J = (p) => JSON.parse(readFileSync(U(p), "utf8"));
const JL = (p) =>
    readFileSync(U(p), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l));
const V = (process.env.TS_WT ?? "D:/kalwalt-github/webarkit-wt/two-starts") + "/examples/videos/";
const M = "D:/kalwalt-github/media-originals/tab9-2026-12-24/";
const pathOf = (c) => (c.startsWith("exit") ? M : V) + c + ".mp4";
const Q = [
    [-0.5, -0.5],
    [511.5, -0.5],
    [511.5, 639.5],
    [-0.5, 639.5],
];
const project = (H, x, y) => {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
};
const far = J("out/read/far.json").filter((x) => !x.tag.includes("@"));
const sift = {};
const G = new Map();
for (const x of far) {
    const key = `${x.tag}|${x.frame}|${Q.map(([u, v]) => project(x.H, u, v).map((t) => Math.round(t)).join(",")).join(";")}`;
    const g = G.get(key) ?? { tag: x.tag, frame: x.frame, H: x.H, first: x, runs: {}, eT: [], inliers: [], cats: new Set(), kinds: new Set() };
    ((g.runs[x.sched] ??= {})[x.arm] ??= new Set()).add(x.seed);
    if (typeof x.eT === "number") g.eT.push(x.eT);
    g.inliers.push(x.inliers);
    g.cats.add(x.cat);
    g.kinds.add(x.large ? "large" : x.unjudged ? "unjudged" : "far");
    G.set(key, g);
}
const sRows = new Map();
const out = [];
const lines = [];
let id = 0;
for (const g of [...G.values()].sort((a, b) => a.tag.localeCompare(b.tag) || a.frame - b.frame)) {
    const x = g.first;
    sift[g.tag] ??= J(`out/sift/${g.tag}.json`);
    const n = sift[g.tag].frames.length;
    const sk = `${g.tag}.${x.sched}.S.s${x.seed}`;
    if (!sRows.has(sk)) {
        if (sRows.size > 6) sRows.clear();
        const f = `out/runs/${sk}.frames.jsonl`;
        sRows.set(sk, existsSync(U(f)) ? new Map(JL(f).map((r) => [r.k, r])) : null);
    }
    const s = sRows.get(sk)?.get(x.loop * n + x.frame) ?? null;
    id++;
    const name = `${String(id).padStart(3, "0")}-${g.tag}-${g.frame}`;
    const runs = Object.entries(g.runs)
        .map(([p, a]) => `${p} ${Object.entries(a).map(([arm, seeds]) => `${arm}:${[...seeds].sort((u, v) => u - v).join(",")}`).join(" ")}`)
        .join("; ");
    out.push({
        name,
        tag: g.tag,
        clip: pathOf(g.tag),
        frame: g.frame,
        processing: sift[g.tag].processing,
        H: g.H,
        sift: sift[g.tag].frames[g.frame].H,
        S: s ? (s.state === "TRACK" ? s.Ht : s.state === "DETECT" ? s.H : null) : null,
        sState: s ? s.state : "not processed",
        label: `${g.tag} f${g.frame}  ${x.sched} ${x.arm} s${x.seed}  ${[...g.kinds].join("/")} ${g.eT.length ? Math.max(...g.eT).toFixed(1) + " t.px" : ""}  ${Math.min(...g.inliers)} inl  ${[...g.cats].join("/")}`,
    });
    lines.push(`${name}: ${[...g.kinds].join("/")}; ${g.eT.length ? `${Math.min(...g.eT).toFixed(1)}-${Math.max(...g.eT).toFixed(1)} target px; ` : ""}inliers ${Math.min(...g.inliers)}-${Math.max(...g.inliers)}; ${[...g.cats].join(", ")}; arm S on that frame (${x.sched}, seed ${x.seed}, loop ${x.loop}): ${s ? s.state : "not processed"}; accepted by: ${runs}`);
}
writeFileSync(U("out/read/pictures.json"), JSON.stringify(out));
writeFileSync(U("out/pictures-list.txt"), lines.join("\n") + `\n${out.length} distinct poses\n`);
console.log(`${out.length} distinct poses to draw, from ${far.length} rows`);
