/** The figures the independent reading asked for, from the rows. usage: node beside2.mjs  (writes out/hand-beside-2.txt) */
import { readFileSync, writeFileSync } from "node:fs";
import { waits } from "./rule.mjs";
const L = []; const say = (s) => (L.push(s), console.log(s));
const clips = ["hand-near", "hand-far", "hand-dim"], K = [0, 1, 2, 3, 4, 5, 6, 7];
const times = Object.fromEntries(clips.map((c) => [c, JSON.parse(readFileSync(`out/times/${c}.json`, "utf8"))]));
const cache = {}; const rows = (c, p, a, k) => (cache[c + p + a + k] ??= readFileSync(`out/runs/${c}.${p}.${a}.k${k}.frames.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l)));
const med = (x) => { const y = [...x].sort((a, b) => a - b); return (y[(y.length - 1) >> 1] + y[y.length >> 1]) / 2; };
for (const p of ["T", "F"]) for (const a of ["S", "Z"]) {
    let int = 0, pose = 0, long = 0, first = 0, firstTried = 0, ref = 0, proc = 0, tot = 0;
    for (const c of clips) for (const k of K) {
        const R = rows(c, p, a, k); proc += R.length; tot += times[c].length - k;
        R.forEach((r, i) => { if (i && r.state !== "TRACK" && R[i - 1].state === "TRACK") { int++; if (r.state === "DETECT") pose++; } if (r.step && r.held === false && !r.sh?.ok) { first++; if (r.ss) firstTried++; } if (r.step && r.held && !r.sh?.ok) ref++; });
        long += waits(R, p, times[c].at(-1)).filter((w) => w.s >= 0.5).reduce((q, w) => q + w.s, 0);
    }
    say(`${p} ${a}: ${int} interruptions, ${pose} of them on a frame that has a detection's pose; waits of 0.5 s or more ${long.toFixed(2)} s over the eight starts; first steps after a detection refused ${first}, retried ${firstTried}; held steps refused ${ref}; processed ${proc} of ${tot} clip frames (${((100 * proc) / tot).toFixed(1)}%)`);
}
// F without the stretch at 61.2 s of hand-dim: the frames 1836 to 1938 left out of both arms
const out = (c, f) => c === "hand-dim" && f >= 1836 && f <= 1938;
const sh = (a, k) => { const R = clips.flatMap((c) => rows(c, "F", a, k).filter((r) => !out(c, r.frame))); return (100 * R.filter((r) => r.state === "TRACK").length) / R.length; };
say(`F without the frames 1836 to 1938 of hand-dim: TRACK share, medians ${med(K.map((k) => sh("S", k))).toFixed(2)} > ${med(K.map((k) => sh("Z", k))).toFixed(2)}`);
const z = K.map((k) => rows("hand-dim", "F", "Z", k).filter((r) => r.frame >= 1836 && r.frame <= 1938));
say(`   frames 1840, 1844 and 1848 processed by Z on F between its loss at 1838 and its return: ${z.map((R) => R.filter((r) => [1840, 1844, 1848].includes(r.frame)).length).join(" ")} by start`);
say(`   TRACK rows of Z in that stretch before it holds again: ${z.map((R) => { const i = R.findIndex((r) => r.state !== "TRACK"); let e = i; while (!(R[e]?.state === "TRACK" && R[e + 1]?.state === "TRACK" && R[e + 2]?.state === "TRACK") && e < R.length) e++; return R.slice(i, e).filter((r) => r.state === "TRACK").length + "/" + (e - i); }).join(" ")} by start`);
writeFileSync("out/hand-beside-2.txt", L.join("\n") + "\n");
