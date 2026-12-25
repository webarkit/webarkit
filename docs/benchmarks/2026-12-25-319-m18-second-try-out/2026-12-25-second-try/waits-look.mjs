/** Beside: the time without a fresh pose, start by start, S and Z paired, and where on F the two arms differ. usage: node waits-look.mjs  (writes out/hand-waits.txt) */
import { readFileSync, writeFileSync } from "node:fs";
import { waits } from "./rule.mjs";
const L = [];
const say = (s) => (L.push(s), console.log(s));
const med = (x) => { const y = [...x].sort((a, b) => a - b); return (y[(y.length - 1) >> 1] + y[y.length >> 1]) / 2; };
const clips = ["hand-near", "hand-far", "hand-dim"];
const rows = (c, p, a, k) => readFileSync(`out/runs/${c}.${p}.${a}.k${k}.frames.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l));
for (const p of ["T", "F"]) {
    const sum = { S: Array(8).fill(0), Z: Array(8).fill(0) };
    const time = Array(8).fill(0);
    for (const c of clips) {
        const t = JSON.parse(readFileSync(`out/times/${c}.json`, "utf8"));
        const times = Array.isArray(t) ? t : t.times ?? t.pts;
        const last = times.at(-1);
        const per = { S: [], Z: [] };
        const cnt = { S: { D: 0, L: 0, long: 0 }, Z: { D: 0, L: 0, long: 0 } };
        for (let k = 0; k < 8; k++) {
            const s = last - times[k];
            time[k] += s;
            for (const a of ["S", "Z"]) {
                const R = rows(c, p, a, k);
                const w = waits(R, p, last);
                const tot = w.reduce((q, x) => q + x.s, 0);
                per[a].push((tot / s) * 60);
                sum[a][k] += tot;
                for (const r of R) { if (r.state === "DETECT") cnt[a].D++; if (r.state === "LOST") cnt[a].L++; }
                cnt[a].long += w.filter((x) => x.s >= 0.5).reduce((q, x) => q + x.s, 0);
            }
        }
        say(`${p} ${c}: s per minute, S > Z by start: ${per.S.map((x, i) => x.toFixed(2) + " > " + per.Z[i].toFixed(2)).join("; ")}`);
        say(`   medians ${med(per.S).toFixed(2)} > ${med(per.Z).toFixed(2)}; median of the paired differences ${med(per.Z.map((z, i) => z - per.S[i])).toFixed(2)}; means ${(per.S.reduce((a, b) => a + b) / 8).toFixed(2)} > ${(per.Z.reduce((a, b) => a + b) / 8).toFixed(2)}; over the eight starts: detections that gave a pose ${cnt.S.D} > ${cnt.Z.D}, frames LOST ${cnt.S.L} > ${cnt.Z.L}, seconds in waits of 0.5 s or more ${cnt.S.long.toFixed(2)} > ${cnt.Z.long.toFixed(2)}`);
    }
    const m = (a) => sum[a].map((x, i) => (x / time[i]) * 60);
    const s = m("S"), z = m("Z");
    say(`${p} all: S > Z by start: ${s.map((x, i) => x.toFixed(2) + " > " + z[i].toFixed(2)).join("; ")}`);
    say(`   medians ${med(s).toFixed(2)} > ${med(z).toFixed(2)}; median of the paired differences ${med(z.map((x, i) => x - s[i])).toFixed(2)}; lower with Z on ${z.filter((x, i) => x < s[i]).length} starts of 8`);
}
writeFileSync("out/hand-waits.txt", L.join("\n") + "\n");
