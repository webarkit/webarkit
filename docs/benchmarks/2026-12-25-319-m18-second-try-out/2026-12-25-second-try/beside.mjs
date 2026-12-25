/** Beside the rule, for the report. usage: node beside.mjs  (writes out/hand-beside.txt) */
import { readFileSync, writeFileSync } from "node:fs";
const L = []; const say = (s) => (L.push(s), console.log(s));
const clips = ["hand-near", "hand-far", "hand-dim"];
const cache = {};
const rows = (c, p, a, k) => (cache[c + p + a + k] ??= readFileSync(`out/runs/${c}.${p}.${a}.k${k}.frames.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l)));
const med = (x) => { const y = [...x].sort((a, b) => a - b); return (y[(y.length - 1) >> 1] + y[y.length >> 1]) / 2; };
const K = [0, 1, 2, 3, 4, 5, 6, 7];
const share = (p, a, k, cs = clips) => { const R = cs.flatMap((c) => rows(c, p, a, k)); return (100 * R.filter((r) => r.state === "TRACK").length) / R.length; };
for (const p of ["T", "F"]) {
    const s = K.map((k) => share(p, "S", k)), z = K.map((k) => share(p, "Z", k));
    say(`TRACK share on ${p}, the three clips, %, S > Z by start: ${s.map((x, i) => x.toFixed(2) + " > " + z[i].toFixed(2)).join("; ")}; medians ${med(s).toFixed(2)} > ${med(z).toFixed(2)}; median of the paired differences ${med(z.map((x, i) => x - s[i])).toFixed(2)} points; higher with Z on ${z.filter((x, i) => x > s[i]).length} starts of 8`);
    for (const c of clips) say(`   ${c}: medians ${med(K.map((k) => share(p, "S", k, [c]))).toFixed(2)} > ${med(K.map((k) => share(p, "Z", k, [c]))).toFixed(2)}`);
}
const j = JSON.parse(readFileSync("out/hand.json", "utf8")).conditions;
const rel = j.c1.perStart.map((x) => (100 * (x.S - x.Z)) / x.S);
say(`condition 1, how many % fewer, by start: ${rel.map((x) => x.toFixed(1)).join("; ")}; 30% or more on ${rel.filter((x) => x >= 30).length} starts of 8; the least ${Math.min(...rel).toFixed(1)}`);
const d6 = j.c6.perStart.map((x) => x.Z - x.S);
say(`condition 6, Z - S per minute by start: ${d6.map((x) => x.toFixed(2)).join("; ")}; lower on ${d6.filter((x) => x < 0).length}, equal on ${d6.filter((x) => x === 0).length}, higher on ${d6.filter((x) => x > 0).length}`);
// the stretch of hand-dim on F: from the refused step after the kept second try on 1836 to the next TRACK that lasts 3 processed frames
for (const a of ["S", "Z"]) {
    const out = [];
    for (const k of K) {
        const R = rows("hand-dim", "F", a, k).filter((r) => r.frame >= 1836);
        const i = R.findIndex((r) => r.state !== "TRACK");
        let e = i; while (e < R.length && !(R[e].state === "TRACK" && R[e + 1]?.state === "TRACK" && R[e + 2]?.state === "TRACK")) e++;
        out.push([R[i].frame, R[e]?.frame ?? null, e < R.length ? R[e].media - R[i].media : null, R.slice(i, e).filter((r) => r.state === "DETECT").length, R.slice(i, e).filter((r) => r.state === "LOST").length]);
    }
    say(`hand-dim on F, after frame 1836 (${rows("hand-dim", "F", a, 0).find((r) => r.frame >= 1836).media.toFixed(1)} s), arm ${a}, by start: the lock is lost at frame > holds again (three TRACK in a row) at frame: ${out.map((o) => `${o[0]} > ${o[1]} (${o[2]?.toFixed(2)} s, ${o[3]} detections, ${o[4]} lost)`).join("; ")}; seconds, median ${med(out.map((o) => o[2])).toFixed(2)}`);
}
// the same clip without its last stretch, so that the sentence "one moment" is a figure and not an opinion
for (const p of ["F"]) for (const a of ["S", "Z"]) {
    const n = K.map((k) => rows("hand-dim", p, a, k).filter((r) => r.state !== "TRACK"));
    say(`hand-dim on ${p}, arm ${a}: frames not TRACK over the eight starts ${n.reduce((q, x) => q + x.length, 0)}, of which after frame 1836 ${n.reduce((q, x) => q + x.filter((r) => r.frame > 1836 && r.frame < 1912).length, 0)} (to frame 1911)`);
}
writeFileSync("out/hand-beside.txt", L.join("\n") + "\n");
