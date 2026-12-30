// The analysis (lettura/session.txt) against the independent recount (riconteggio/risultato.json), place by place, at the precision the analysis prints.
import { readFileSync } from "node:fs";
const S = readFileSync("lettura/session.txt", "utf8"), J = JSON.parse(readFileSync("riconteggio/risultato.json", "utf8"));
let ok = 0; const bad = [];
const eq = (where, t, v) => { const d = (t.split(".")[1] ?? "").length; Math.abs(Number(t) - v) <= 0.5000001 * 10 ** -d ? ok++ : bad.push(`${where}: ${t} against ${v}`); };
const N = (s) => s.match(/[+-]?\d+(\.\d+)?/g), F = [["interruptions a minute", "interruptionsPerMin"], ["wait, s a minute", "waitSPerMin"], ["`TRACK` share, %", "trackPct"]];
const lines = S.slice(0, S.indexOf("# Read beside")).split("\n");
for (const [label, k] of F) {
    const c = lines.find((l) => l.startsWith(`| ${label} |`)).split("|").slice(2, 8).map(N);
    ["table", "wall", "handfar"].forEach((clip, i) => ["m", "lo", "hi"].forEach((x, j) => eq(`${k} ${clip} ${x}`, c[i][j], J.clips[k][clip][x])));
    ["D", "lo", "hi"].forEach((x, j) => eq(`${k} ${x}`, c[3][j], J.all[k][x])); eq(`${k} off`, c[4][0], J.all[k].off); eq(`${k} nu`, c[5][0], J.all[k].nu);
}
const cond = (r) => N(lines.find((l) => l.startsWith(`| ${r},`)).split("|")[3]);
const I = J.all.interruptionsPerMin, W = J.all.waitSPerMin;
[I.pctOfOff, I.D, I.lo, I.hi].forEach((v, i) => eq(`R1 ${i}`, cond("R1")[i], v)); [W.D, W.lo, W.hi].forEach((v, i) => eq(`R2 ${i}`, cond("R2")[i], v)); eq("R3", cond("R3")[0], J.all.trackPct.D);
["table", "wall", "handfar"].forEach((c, i) => eq(`R4 ${c}`, cond("R4")[i], J.clips.waitSPerMin[c].lo));
let pairs = 0;
for (const l of S.split("\n")) { const m = /^\| (\d) \| (\d+) off, (\d+) on \|/.exec(l); if (!m) continue; pairs++; const c = l.split("|").slice(3, 6).map(N), run = (n) => J.perRun.find((r) => r.run === +n), a = run(m[2]), b = run(m[3]);
    F.forEach(([, k], i) => { eq(`${k} run ${m[2]}`, c[i][0], a[k]); eq(`${k} run ${m[3]}`, c[i][1], b[k]); eq(`${k} pair ${m[2]}-${m[3]}`, c[i][2], b[k] - a[k]); }); }
console.log(`pairs ${pairs}; figures compared ${ok + bad.length}, equal ${ok}, different ${bad.length}`); bad.forEach((b) => console.log(b));
console.log("outcome:", /outcome: \*\*(.+?)\*\*/.exec(S)[1], "|", JSON.stringify(J.outcome), "| R5:", JSON.stringify(cond("R5")), JSON.stringify(J.r5).slice(0, 200));
