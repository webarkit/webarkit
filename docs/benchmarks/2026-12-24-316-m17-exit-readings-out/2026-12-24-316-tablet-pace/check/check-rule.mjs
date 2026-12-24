// Independent application of #316's second-reading rule to the saved rows.
import { readFileSync } from "node:fs";
const R = "../out/runs/", X = "../../2026-12-24-316-exit-reading/out/";
const rows = (f) => readFileSync(R + f, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const ex = JSON.parse(readFileSync(X + "s2-exits-fixed.json", "utf8"));
const ref = JSON.parse(readFileSync(X + "s3-reference.json", "utf8")).frames;
const FPL = { exit: 2118, "exit-board": 490 };
const LIM = 5 / 0.45;
const pts = [];
for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) pts.push([(i + 0.5) * 64 - 0.5, (j + 0.5) * 80 - 0.5]);
const map = (H, [x, y]) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; };
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
const dist = (A, B) => pts.map((p) => { const a = map(A, p), b = map(B, p); return Math.hypot(a[0] - b[0], a[1] - b[1]); });
const scaleAt = (H) => { // sqrt|det J| at the target's centre
    const x = 255.5, y = 319.5, w = H[6] * x + H[7] * y + H[8], [u, v] = map(H, [x, y]);
    return Math.sqrt(Math.abs(((H[0] - u * H[6]) * (H[4] - v * H[7]) - (H[1] - u * H[7]) * (H[3] - v * H[6])) / (w * w)));
};
const med = (a) => { const s = [...a].sort((p, q) => p - q), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const uniq = (a) => new Set(a.map((r) => r.frame)).size;
// reference sanity
let dg = 0, dr = 0, idx = 0;
ref.forEach((f, i) => { if (f.frame !== i || !f.R1) idx++; const d = dist(f.R1, f.R2).map((v) => v + f.errInView);
    d.forEach((v, k) => (dg = Math.max(dg, Math.abs(v - f.pointErr[k])))); dr = Math.max(dr, Math.abs(rms(d) - f.refErr)); });
console.log(`reference: ${ref.length} frames, bad index/no R1 ${idx}, max |pointErr diff| ${dg}, max |r diff| ${dr}; r range ${Math.min(...ref.map(f=>f.refErr)).toFixed(3)}-${Math.max(...ref.map(f=>f.refErr)).toFixed(3)} frame px`);
let badCross = 0, crossN = 0, badPair = 0;
const load = (clip, sch, s) => {
    const S = rows(`${clip}.${sch}.s${s}.steps.jsonl`), F = rows(`${clip}.${sch}.s${s}.frames.jsonl`);
    for (const r of [...S, ...F]) {
        const st = r.loop * FPL[clip], c = (r.prev !== null && r.prev < st) || (r.cur !== null && r.cur < st);
        crossN++; if (c !== r.cross) badCross++;
        r.x = c;
    }
    const k = (r) => r.loop + ":" + r.frame, A = new Set(S.map(k)), B = new Set(F.filter((r) => r.state === "TRACK" && r.step).map(k));
    if (A.size !== S.length || A.size !== B.size || [...A].some((v) => !B.has(v)) || new Set(F.map(k)).size !== F.length) badPair++;
    return { S: S.filter((r) => r.loop >= 1 && r.loop <= 4), F: F.filter((r) => r.loop >= 1 && r.loop <= 4) };
};
const out = {};
for (const sch of ["every", "D15", "D25", "D25x2"]) {
    console.log(`\n===== ${sch} =====\nPART 1 exit-board: steps/distinct frames; not crossing`);
    const L = [], Lraw = [], L5 = [], p = [], pd = [], pe = [], pc = [], pg = [], detail = [];
    for (let s = 1; s <= 8; s++) {
        const { S, F } = load("exit-board", sch, s);
        for (const r of S) { const f = ref[r.frame], k = scaleAt(f.R1); r.e = rms(dist(r.H, f.R1)); r.et = r.e / k; r.r = f.refErr; r.lim = LIM * k; r.k = k; }
        const cls = (r) => (Math.abs(r.e - r.lim) < r.r ? "und" : r.e >= r.lim ? "large" : "not");
        const N = S.filter((r) => !r.x), C = S.filter((r) => r.x);
        const g = (A, c) => A.filter((r) => cls(r) === c), sh = (A) => `${A.length}/${uniq(A)}`;
        const raw = N.filter((r) => r.et >= LIM), l = g(N, "large"), five = N.filter((r) => r.e >= 5 && r.e - 5 >= r.r);
        const m = N.reduce((a, r) => (r.et > a.et ? r : a), { et: -1 });
        L.push(l.length); Lraw.push(raw.length); L5.push(five.length);
        console.log(`s${s} processed ${sh(F)} accepted ${sh(N)} | large ${sh(l)} undecided ${sh(g(N, "und"))} (of them e>=lim ${g(N, "und").filter((r) => r.e >= r.lim).length}) not ${sh(g(N, "not"))} | max e ${m.et.toFixed(3)} target px (loop ${m.loop} frame ${m.frame}, inl ${m.inliers}, u ${m.u?.toFixed(3)}, r ${(m.r / m.k).toFixed(2)} t.px) | 5px-sens large ${five.length} | crossing ${C.length}: large ${g(C, "large").length} und ${g(C, "und").length} not ${g(C, "not").length} max ${C.length ? Math.max(...C.map((r) => r.et)).toFixed(3) : "-"}`);
        for (const r of [...l, ...g(N, "und"), ...g(C, "large"), ...g(C, "und")]) detail.push(`   s${s} loop ${r.loop} frame ${r.frame} ${cls(r)}${r.x ? " CROSS" : ""} e ${r.e.toFixed(3)} px = ${r.et.toFixed(3)} t.px, r ${r.r.toFixed(3)} px, inl ${r.inliers}, u ${r.u?.toFixed(3) ?? "inf"}`);
    }
    const seeds = L.filter(Boolean).length;
    console.log(`seeds with a large step: ${seeds}/8 (e>=limit whatever r: ${Lraw.filter(Boolean).length}/8; 5 px sensitivity: ${L5.filter(Boolean).length}/8)`);
    console.log(`large/undecided steps: ${detail.length}`); detail.slice(0, 80).forEach((d) => console.log(d));
    console.log("PART 2 exit: the case, steps/distinct frames; exits without sinistra");
    for (let s = 1; s <= 8; s++) {
        const { S, F } = load("exit", sch, s);
        const inE = (r, E) => r.frame >= E.first && r.frame <= E.last, G = ex.exit.filter((e) => e.name !== "sinistra");
        const K = S.filter((r) => r.inliers <= 13 && (r.u === null || r.u > 2.246)), N = K.filter((r) => !r.x), C = K.filter((r) => r.x);
        const cov = (r) => G.some((E) => inE(r, E)), kc = N.filter(cov), fc = F.filter(cov), ac = S.filter((r) => cov(r));
        const all = (r) => ex.exit.some((E) => inE(r, E));
        const P = (a, b) => (100 * a) / b;
        p.push(P(kc.length, fc.length)); pd.push(P(uniq(kc), uniq(fc))); pe.push(P(kc.length, ac.length)); pc.push(P(K.filter(cov).length, fc.length)); pg.push(P(N.filter(all).length, F.filter(all).length));
        console.log(`s${s} case ${kc.length}/${uniq(kc)} (u inf ${kc.filter((r) => r.u === null).length}) of processed ${fc.length}/${uniq(fc)} = ${p.at(-1).toFixed(4)}% (distinct ${pd.at(-1).toFixed(4)}%, of accepted ${ac.length}: ${pe.at(-1).toFixed(4)}%) | per exit ${ex.exit.map((E) => `${E.name}${E.name === "sinistra" ? "[glare]" : ""} ${N.filter((r) => inE(r, E)).length}/${uniq(N.filter((r) => inE(r, E)))} of ${F.filter((r) => inE(r, E)).length}`).join("; ")} | outside exits ${N.filter((r) => !all(r)).length} | crossing steps ${S.filter((r) => r.x).length}, in exits ${S.filter((r) => r.x && all(r)).length}, in case ${C.length}`);
    }
    console.log(`median ${med(p).toFixed(4)}% range ${Math.min(...p).toFixed(4)}-${Math.max(...p).toFixed(4)} | alt: distinct ${med(pd).toFixed(4)}%, over accepted ${med(pe).toFixed(4)}%, with crossing ${med(pc).toFixed(4)}%, glare exit included ${med(pg).toFixed(4)}%`);
    out[sch] = [seeds >= 2, med(p) > 1];
}
console.log(`\ncross recomputed on ${crossN} rows, mismatches ${badCross}; files whose steps and accepted TRACK frames disagree or repeat: ${badPair}`);
for (const [k, [a, b]] of Object.entries(out)) console.log(`${k}: part 1 ${a ? "HOLDS" : "does not hold"}, part 2 ${b ? "HOLDS" : "does not hold"}${k === "every" ? " (not in the rule)" : ""}`);
