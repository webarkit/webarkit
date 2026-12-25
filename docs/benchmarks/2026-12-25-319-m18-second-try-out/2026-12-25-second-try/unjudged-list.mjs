/** The accepted poses the rule leaves out (poster in view, no usable estimate), distinct. usage: node unjudged-list.mjs  (writes out/view/unjudged.json and .txt) */
import { readFileSync, writeFileSync } from "node:fs";
const m = {};
for (const [c, fs] of [["hand-far", Object.keys(JSON.parse(readFileSync("out/view/hand-far.json", "utf8"))).map(Number)]])
    for (const p of ["T", "F"]) for (const a of ["S", "Z"]) for (let k = 0; k < 8; k++)
        for (const l of readFileSync(`out/runs/${c}.${p}.${a}.k${k}.frames.jsonl`, "utf8").trim().split("\n")) {
            const r = JSON.parse(l);
            if (r.Ht && fs.includes(r.frame)) (m[`${c} ${r.frame} ${r.Ht.join()}`] ??= { tag: c, frame: r.frame, H: r.Ht, inliers: r.inliers, kept: r.kept, runs: [] }).runs.push(`${p} ${a} k${k}`);
        }
const v = Object.values(m);
writeFileSync("out/view/unjudged.json", JSON.stringify(v));
const t = v.map((x) => `${x.tag} ${x.frame}, inliers ${x.inliers}, ${x.kept ? "a second try" : "the shipped step"}: ${x.runs.join(", ")}`).join("\n");
writeFileSync("out/view/unjudged.txt", t + "\n"); console.log(t);
