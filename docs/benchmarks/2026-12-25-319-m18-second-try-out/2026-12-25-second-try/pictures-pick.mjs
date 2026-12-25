/**
 * The pictures to judge blind (00-fissato.md, section 3; note 2, point 3): every distinct wrong pose (clip, frame, homography, both
 * arms, both schedules) and 20 distinct frames with an accepted second try that are not among them, in one shuffled set.
 * It prints how many pictures there are and nothing else: the key is out/<name>-pictures/key.json, opened after the judgement.
 * usage: node pictures-pick.mjs <name> <tag,tag,...>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { STARTS, WRONG_PX, inView } from "./rule.mjs";
const U = (p) => new URL(p, import.meta.url);
const J = (p) => JSON.parse(readFileSync(U(p), "utf8"));
const [name, list] = process.argv.slice(2);
const tags = list.split(",").sort();
const mulberry32 = (a) => () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const random = mulberry32(20261225);
const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
};
const wrong = new Map();
const tries = new Map();
for (const tag of tags) {
    const est = J(existsSync(U(`out/sift/${tag}.json`)) ? `out/sift/${tag}.json` : `../2026-12-25-two-starts/out/sift/${tag}.json`);
    const view = existsSync(U(`out/view/${tag}.json`)) ? J(`out/view/${tag}.json`) : {};
    for (const p of ["T", "F"]) {
        const clip = J(`out/runs/${tag}.${p}.S+Z.summary.json`).clip;
        for (const k of STARTS) for (const a of ["S", "Z"])
            for (const line of readFileSync(U(`out/runs/${tag}.${p}.${a}.k${k}.frames.jsonl`), "utf8").split("\n")) {
                if (!line) continue;
                const r = JSON.parse(line);
                if (r.state !== "TRACK") continue;
                const M = est.frames[r.frame].H;
                const e = M === null ? null : inView(r.Ht, M, ...est.processing);
                const bad = e !== null ? e >= WRONG_PX : view[r.frame] === "not in view";
                const one = { tag, clip: clip.path, source: clip.source, processing: clip.processing, frame: r.frame, H: r.Ht, error: e, inliers: r.inliers, runs: [] };
                const run = `${p} ${a} k${k}${r.kept ? " second try" : ""}`;
                if (bad) {
                    const key = `${tag} ${r.frame} ${JSON.stringify(r.Ht)}`;
                    if (!wrong.has(key)) wrong.set(key, { ...one, kind: "wrong" });
                    wrong.get(key).runs.push(run);
                }
                if (r.kept) {
                    const key = `${tag} ${r.frame}`;
                    if (!tries.has(key)) tries.set(key, { ...one, kind: "second try" });
                    tries.get(key).runs.push(run);
                }
            }
    }
}
const order = (a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : a.frame - b.frame);
const W = [...wrong.values()].sort(order);
const taken = new Set(W.map((x) => `${x.tag} ${x.frame}`));
const drawn = shuffle([...tries.values()].filter((x) => !taken.has(`${x.tag} ${x.frame}`)).sort(order)).slice(0, 20);
const set = shuffle([...W, ...drawn]);
mkdirSync(U(`out/${name}-pictures/`), { recursive: true });
writeFileSync(U(`out/${name}-pictures/key.json`), JSON.stringify(set.map((x, i) => ({ n: i + 1, ...x }))) + "\n");
console.log(`${set.length} pictures`);
