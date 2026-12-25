/** rule.mjs on constructed rows, before the rule file was fixed and before any arm ran. usage: node selftest.mjs -> out/selftest.txt */
import { writeFileSync } from "node:fs";
import { STARTS, advance, conditions, gate, inView, interruptions, moments, waits } from "./rule.mjs";
const L = [];
let bad = 0;
const is = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) bad++;
    L.push(`${ok ? "ok" : "WRONG"}: ${name}${ok ? "" : ` -> ${JSON.stringify(got)}, not ${JSON.stringify(want)}`}`);
};
/** Rows from a string: T track, D detect, L lost, Z a kept second try, X a refused second try then a detection. One frame every 1/30 s. */
const rows = (s, gap = 1) => [...s].map((c, i) => ({
    frame: i * gap, media: (i * gap) / 30, state: { T: "TRACK", Z: "TRACK", D: "DETECT", X: "DETECT", L: "LOST" }[c],
    step: c === "T" || c === "Z" || c === "X", kept: c === "Z", ss: c === "Z" || c === "X" ? { ok: c === "Z" } : null, charged: c === "Z" || c === "X" ? 1 : 0,
    Ht: c === "T" || c === "Z" ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : null,
}));
is("interruptions: only the first frame after a TRACK one", interruptions(rows("LDTTDTTLLDTZT")).map((r) => r.frame), [4, 7]);
is("no interruption on the first frame, nor D after L", interruptions(rows("DLLDTT")).length, 0);
is("moments: under 0.5 s chain, 0.5 s exactly opens a new one", moments([1, 1.4, 1.8, 2.3, 9]).map((m) => m.interruptions), [3, 1, 1]);
is("moments: 0.499999 s is one, unsorted input", moments([2.499999, 2]).length, 1);
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
is("in view: a 3-4 shift is 5 px", inView([1, 0, 3, 0, 1, 4, 0, 0, 1], I, 512, 640), 5);
is("in view: no centre in the frame is null", inView(I, [1, 0, 5000, 0, 1, 0, 0, 0, 1], 480, 270), null);
{
    // Only the centres the estimate puts in view count: a pose wrong only outside is not wrong.
    const H = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    is("in view: the same pose is 0 with part of the target out", inView(H, I, 100, 100), 0);
}
{
    // On T a DETECT frame with a refused step is delivered 82.95 ms after a TRACK frame would be.
    const w = waits(rows("TTDTT", 2).map((r) => ({ ...r, step: true })), "T", 8 / 30);
    is("waits: one, 66.67 + 82.95 ms", w.map((x) => [x.frame, Math.round(x.s * 1e5)]), [[4, 14962]]);
    is("waits: open at the end goes to the last frame", waits(rows("TTLL", 2), "T", 0.2).map((x) => x.frame), [4]);
    is("waits: none while tracking", waits(rows("DTTTZT", 2), "T", 1), []);
}
/** Three clips, the same rows on every start unless a function is given. */
const make = (f) => Object.fromEntries(["a", "b", "c"].map((c) => [c, Object.fromEntries(["T", "F"].map((p) => [p, Object.fromEntries(["S", "Z"].map((a) => [a, Object.fromEntries(STARTS.map((k) => [k, { rows: rows(f(c, p, a, k)), seconds: 20 }]))]))]))]));
const right = () => "right";
const tail = "T".repeat(60);
const base = (c, p, a) => (a === "S" ? `TTDTTDTTDTT${tail}` : `TTZTTDTTZTT${tail}`);
{
    const r = conditions(make(base), right);
    is("a run that passes everything", [r.c1.ok, r.c2.ok, r.c3.ok, r.c4.ok, r.c5.ok, r.c6.ok, r.all], [true, true, true, true, true, true, true]);
    is("per minute: 9 interruptions in 60 s for S, 3 for Z", [r.c1.perStart[0].S, r.c1.perStart[0].Z], [9, 3]);
}
is("1: 20% fewer is not enough", conditions(make((c, p, a) => (a === "S" ? "TTD".repeat(5) + tail : "TTD".repeat(4) + "TTZ" + tail)), right).c1.ok, false);
is("1: 30% exactly is enough", conditions(make((c, p, a) => (a === "S" ? "TTD".repeat(10) + tail : "TTD".repeat(7) + "TTZ".repeat(3) + tail)), right).c1.ok, true);
is("1: one clip rising fails it", conditions(make((c, p, a) => (c === "c" ? (a === "S" ? tail + "TTT" : tail + "TDT") : base(c, p, a))), right).c1.ok, false);
is("1: one clip still, two falling, passes", conditions(make((c, p, a) => (c === "c" ? tail : base(c, p, a))), right).c1.ok, true);
is("1: no interruption in S, one in Z", conditions(make((c, p, a) => (a === "S" ? tail : "TTD" + tail)), right).c1.less, -Infinity);
is("2: higher on 6 starts of 8 fails", conditions(make((c, p, a, k) => (k < 6 ? base(c, p, a) : base(c, p, "S"))), right).c2.ok, false);
is("2: higher on 7 starts of 8 passes", conditions(make((c, p, a, k) => (k < 7 ? base(c, p, a) : base(c, p, "S"))), right).c2.ok, true);
{
    const wrongAt = (c, f) => (c === "a" && f === 2 ? "wrong" : "right");
    const r = conditions(make(base), wrongAt);
    is("3: 6 distinct frames, one wrong: fails", [r.c3.T.judged, r.c3.T.wrong, r.c3.ok], [6, 1, false]);
    const many = (n) => make((c, p, a) => "TTT" + (a === "S" ? "TD" : "TZ").repeat(n) + "T" + tail);
    const one = (c, f) => (c === "a" && f === 4 ? "wrong" : "right");
    is("3: one in 51 passes", [conditions(many(17), one).c3.T.judged, conditions(many(17), one).c3.ok], [51, true]);
    is("3: one in 48 fails", [conditions(many(16), one).c3.T.judged, conditions(many(16), one).c3.ok], [48, false]);
    const u = conditions(make(base), (c, f) => (c === "a" && f === 2 ? "unjudged" : "right"));
    is("3: an unjudged frame leaves both counts", [u.c3.T.distinct, u.c3.T.judged, u.c3.T.wrong, u.c3.ok], [6, 5, 0, true]);
    is("3: wrong on F alone fails it", conditions(make((c, p, a) => (p === "F" && a === "Z" ? "TTTTTTTZ" + tail : base(c, p, a))), (c, f) => (f === 7 ? "wrong" : "right")).c3.ok, false);
    is("4: Z's extra wrong steps over 1 in 1000 fail", r.c4.T.ok, false);
    is("4: the same wrong steps in both pass", conditions(make(base), (c, f) => (c === "a" && f === 0 ? "wrong" : "right")).c4.ok, true);
}
is("5: 11 tries in 100 on one start fails", conditions(make((c, p, a, k) => (a === "Z" && k === 3 ? "T".repeat(89) + "Z".repeat(11) : "T".repeat(100))), right).c5.ok, false);
is("5: 10 in 100 passes", conditions(make((c, p, a) => (a === "Z" ? "T".repeat(90) + "Z".repeat(10) : "T".repeat(100))), right).c5.ok, true);
is("6: the same on F passes, one more fails", [conditions(make((c, p, a) => (p === "F" ? "TTD" + tail : base(c, p, a))), right).c6.ok, conditions(make((c, p, a) => (p === "F" ? (a === "S" ? "TTT" : "TTD") + tail : base(c, p, a))), right).c6.ok], [true, false]);
is("the gate: 9 moments are not 15", [gate(make((c, p, a) => ("TTD" + "T".repeat(20)).repeat(3))).total, gate(make(() => ("TTD" + "T".repeat(20)).repeat(3))).ok], [9, false]);
is("the gate: 15 are", gate(make(() => ("TTD" + "T".repeat(20)).repeat(5))).ok, true);
is("advance", advance([rows("TTDTT", 2)], (r) => r.state === "TRACK"), { mode: 2, histogram: { 2: 3 } });
L.push(bad ? `${bad} WRONG` : `ALL ${L.length} AS EXPECTED`);
writeFileSync(new URL("out/selftest.txt", import.meta.url), L.join("\n") + "\n");
console.log(L.join("\n"));
process.exit(bad ? 1 : 0);
