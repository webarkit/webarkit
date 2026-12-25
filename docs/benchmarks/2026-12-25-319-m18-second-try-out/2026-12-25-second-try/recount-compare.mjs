/** My reading against the recount, number by number. usage: node recount-compare.mjs  (writes out/recount-compare.txt; exits 1 on a difference) */
import { readFileSync, writeFileSync } from "node:fs";
const J = (p) => JSON.parse(readFileSync(p, "utf8"));
const a = J("out/hand.json"), b = J("recount/recount.json"), text = readFileSync("out/hand.txt", "utf8"), sec = J("out/hand-seconds.json");
let n = 0, bad = 0; const L = [];
const eq = (name, x, y, tol = 1e-9) => { n++; if (x === undefined || y === undefined || Number.isNaN(x) || Number.isNaN(y)) throw new Error("missing: " + name); const ok = typeof x === "number" && typeof y === "number" ? Math.abs(x - y) <= tol : x === y; if (!ok) { bad++; L.push(`DIFFERENT ${name}: ${x} and ${y}`); } };
const C = [["hand-near", "near"], ["hand-far", "far"], ["hand-dim", "dim"]], A = a.conditions;
eq("moments", a.gate.total, b.gate.total);
for (const [x, y] of C) {
    eq("moments " + y, a.gate.per[x].length, b.gate.perClip[y].moments);
    eq("c1 change " + y, A.c1.perClip[x].change, b.c1.clips[y].medianDiff); eq("c1 S " + y, A.c1.perClip[x].S, b.c1.clips[y].medianS); eq("c1 Z " + y, A.c1.perClip[x].Z, b.c1.clips[y].medianZ);
    eq("per minute F S " + y, sec.F[x].S, b.c6.clips[y].medianS); eq("per minute F Z " + y, sec.F[x].Z, b.c6.clips[y].medianZ);
}
eq("c1 less", A.c1.less, b.c1.medianRel); eq("c1 fewer", A.c1.fewer, b.c1.medianAbs); eq("falls", A.c1.falls, b.c1.falls); eq("rises", A.c1.rises, b.c1.rises); eq("c1", A.c1.ok, b.c1.holds);
A.c1.perStart.forEach((s, k) => { eq("c1 S k" + k, s.S, b.c1.S[k]); eq("c1 Z k" + k, s.Z, b.c1.Z[k]); });
A.c2.shares.forEach((s, k) => { eq("c2 S k" + k, s.S, b.c2.pairs[k].S.share); eq("c2 Z k" + k, s.Z, b.c2.pairs[k].Z.share); });
eq("c2 higher", A.c2.higher, b.c2.higher); eq("c2", A.c2.ok, b.c2.holds);
for (const p of ["T", "F"]) { for (const q of ["distinct", "judged", "wrong"]) eq(`c3 ${p} ${q}`, A.c3[p][q], b.c3[p][q]); eq("c3 " + p, A.c3[p].ok, b.c3[p].holds);
    for (const r of ["S", "Z"]) { eq(`c4 ${p} ${r} judged`, A.c4[p][r].accepted, b.c4[p][r].judged); eq(`c4 ${p} ${r} wrong`, A.c4[p][r].wrong, b.c4[p][r].wrong); }
    eq("c4 " + p, A.c4[p].ok, b.c4[p].holds ?? b.c4.holds); }
A.c6.perStart.forEach((s, k) => { eq("c6 S k" + k, s.S, b.c6.S[k]); eq("c6 Z k" + k, s.Z, b.c6.Z[k]); }); eq("c6 change", A.c6.change, b.c6.medianDiff); eq("c6", A.c6.ok, b.c6.holds);
// the figures only the recount's text has: looked for there, as my reading prints them
const rt = readFileSync("recount/recount.txt", "utf8");
const has = (name, re) => { n++; if (!re.test(rt)) { bad++; L.push("NOT IN THE RECOUNT: " + name); } };
for (const [x, y] of C) { const w = A.c5.perClip[x]; has("cost " + y, new RegExp(`${y}: worst start k \\d: ${w.worst.toFixed(3)} .*pooled ${w.pooled.toFixed(3)} `)); }
for (const p of ["T", "F"]) for (const [i, r] of [[0, "S"], [1, "Z"]]) {
    const w = ["all", "hand-near", "hand-far", "hand-dim"].map((c) => text.match(new RegExp(`^   ${p} ${c}: S \\d+ \\[\\d+\\], ([\\d.]+) s \\(([\\d.]+) s\\); Z \\d+ \\[\\d+\\], ([\\d.]+) s \\(([\\d.]+) s\\)`, "m")).slice(1).map(Number));
    const m = rt.match(new RegExp(`${r} on ${p}: together ([\\d.]+); near ([\\d.]+), far ([\\d.]+), dim ([\\d.]+); longest wait ([\\d.]+)`)).slice(1).map(Number);
    w.forEach((q, j) => eq(`without a fresh pose ${p} ${r} ${j}`, q[2 * i], m[j], 0.00501)); eq(`longest ${p} ${r}`, w[0][2 * i + 1], m[4], 0.00501);
}
for (const [p, r] of [["T", "S"], ["T", "Z"], ["F", "S"], ["F", "Z"]]) { const s = rt.split("7. BESIDE")[1].split("Condition 4 on " + p)[1].split("\n").find((l) => l.startsWith("    " + r + ":")); eq(`3.75 px c4 ${p} ${r}`, a.beside375.c4[p][r].wrong, Number(s.match(/wrong (\d+)/)[1])); }
L.push(`${n} figures and verdicts of my reading compared with the recount's, ${bad} different`);
writeFileSync("out/recount-compare.txt", L.join("\n") + "\n"); console.log(L.join("\n")); process.exitCode = bad ? 1 : 0;
