// #316's second reading: the rule and what stands beside it, from out/runs/*.jsonl and the first reading's outputs. Definitions: 00-fissato.md.
import { readFileSync, writeFileSync } from "node:fs";
import { project } from "./lib.mjs";
const OLD = "../2026-12-24-316-exit-reading/out/", U = (p) => new URL(p, import.meta.url), J = (p) => JSON.parse(readFileSync(U(OLD + p), "utf8"));
const JL = (p) => readFileSync(U(p), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const EX = J("s2-exits-fixed.json"), REF = J("s3-reference.json").frames, share = { exit: J("s2-exit.json").share, "exit-board": J("s2-exit-board.json").share };
const exits = EX.exit, glareExit = "sinistra", SCHED = ["every", "D15", "D25", "D25x2"], SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const L = []; const say = (x = "") => L.push(x);
const med = (v) => { const a = [...v].sort((x, y) => x - y), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : NaN; };
const uOf = (s) => (s.u === null ? Infinity : s.u), inCase = (s) => s.inliers <= 13 && uOf(s) > 2.246, counted = (s) => s.loop >= 1 && s.loop <= 4;
const uniq = (S) => new Set(S.map((s) => s.frame)).size, inE = (e) => (s) => s.frame >= e.first && s.frame <= e.last;
const grid = Array.from({ length: 64 }, (_, k) => [((k % 8 + .5) / 8) * 512 - .5, ((Math.floor(k / 8) + .5) / 8) * 640 - .5]), LT = 5 / .45;
function scaleOf(H) { const x = 255.5, y = 319.5, w = H[6] * x + H[7] * y + H[8], u = (H[0] * x + H[1] * y + H[2]) / w, v = (H[3] * x + H[4] * y + H[5]) / w; return Math.sqrt(Math.abs(((H[0] - H[6] * u) * (H[4] - H[7] * v) - (H[1] - H[7] * u) * (H[3] - H[6] * v)) / w / w)); }
function judge(s) { const r = REF[s.frame], sc = scaleOf(r.R1); let a = 0; for (const [x, y] of grid) { const p = project(s.H, x, y), q = project(r.R1, x, y); a += (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; } const e = Math.sqrt(a / 64);
    const c = (lim) => (Math.abs(e - lim) < r.refErr ? "undecided" : e >= lim ? "large" : "not large"); return { e, sc, eT: e / sc, r: r.refErr, prim: c(LT * sc), sens: c(5) }; }
const D = {}; for (const p of SCHED) for (const c of ["exit", "exit-board"]) for (const k of SEEDS) { const S = JL(`out/runs/${c}.${p}.s${k}.steps.jsonl`), F = JL(`out/runs/${c}.${p}.s${k}.frames.jsonl`);
    D[`${p}|${c}|${k}`] = { S: S.filter(counted).filter((s) => !s.cross).map((s) => (c === "exit-board" ? { ...s, ...judge(s) } : s)), X: S.filter(counted).filter((s) => s.cross).map((s) => (c === "exit-board" ? { ...s, ...judge(s) } : s)), F: F.filter(counted), allF: F }; }
const pc = (x) => (100 * x).toFixed(3) + "%", res = {};
say("##### THE RULE");
for (const p of SCHED) {
    const large = SEEDS.map((k) => D[`${p}|exit-board|${k}`].S.filter((s) => s.prim === "large")), seedsLarge = large.filter((x) => x.length).length;
    say(`\n== ${p}${p === "every" ? " (not one of the rule's schedules)" : ""} ==`);
    say(`part 1, exit-board: seeds with a large accepted step ${seedsLarge} of 8 (limit 2) -> ${seedsLarge >= 2 ? "HOLDS" : "does not hold"}`);
    for (const k of SEEDS) { const S = D[`${p}|exit-board|${k}`].S, n = (z) => { const q = S.filter((s) => s.prim === z); return `${z} ${q.length} (${uniq(q)} frames)`; }, m = S.reduce((a, b) => (b.eT > a.eT ? b : a)); say(`  seed ${k}: accepted ${S.length}; ${["large", "undecided", "not large"].map(n).join(", ")}; largest e ${m.eT.toFixed(2)} target px, ${m.e.toFixed(2)} px (frame ${m.frame}, loop ${m.loop}, inliers ${m.inliers}, r ${m.r.toFixed(2)} px, limit ${(LT * m.sc).toFixed(2)} px)`); }
    const Q = SEEDS.map((k) => { const o = D[`${p}|exit|${k}`], E = exits.filter((e) => e.name !== glareExit), f = (A) => A.filter((s) => E.some((e) => inE(e)(s))), c = f(o.S).filter(inCase), n = f(o.F); return { k, c: c.length, cf: uniq(c), n: n.length, nf: uniq(n), q: c.length / n.length, qf: uniq(c) / uniq(n) }; });
    const M = med(Q.map((x) => x.q)); res[p] = { seedsLarge, median: M };
    say(`part 2, exit without the glare's exit: median of the 8 seeds ${pc(M)} (limit 1%) -> ${M > .01 ? "HOLDS" : "does not hold"}; on distinct frames ${pc(med(Q.map((x) => x.qf)))}`);
    for (const x of Q) say(`  seed ${x.k}: case ${x.c} steps, ${x.cf} distinct frames; processed ${x.n}, ${x.nf} distinct; ${pc(x.q)}; distinct ${pc(x.qf)}`);
}
const opens = ["D15", "D25", "D25x2"].filter((p) => res[p].seedsLarge >= 2 || res[p].median > .01);
say(`\nOUTCOME: ${opens.length ? "opens on " + opens.join(", ") : "neither part holds on any of the three schedules"}`);
say("\n##### THE SCHEDULES");
for (const c of ["exit", "exit-board"]) for (const p of SCHED) { const n = share[c].length; const O = SEEDS.map((k) => D[`${p}|${c}|${k}`]);
    const gaps = {}, cov = []; for (const o of O) { for (const x of o.F) if (x.state === "TRACK" && !x.cross && x.cur !== null) { const g = x.loop * n + x.frame - x.cur; gaps[g] = (gaps[g] ?? 0) + 1; } }
    const tot = Object.values(gaps).reduce((a, b) => a + b, 0); for (const o of O) cov.push(o.F.length / (4 * n));
    say(`${c} ${p}: processed / clip frames, loops 1-4, median of seeds ${(100 * med(cov)).toFixed(1)}%; accepted steps' distance from the previous processed frame: ${Object.entries(gaps).map(([g, m]) => `${g} frame(s) ${(100 * m / tot).toFixed(2)}%`).join(", ")}; distinct frames over the 4 loops, median ${med(O.map((o) => uniq(o.F)))} of ${n}`); }
const corners = [[-.5, -.5], [511.5, -.5], [511.5, 639.5], [-.5, 639.5]];
for (const p of SCHED) { const d = [], dx = []; for (const k of SEEDS) for (const x of D[`${p}|exit-board|${k}`].F) if (x.step && !x.cross) { const a = REF[x.cur % 490].R1, b = REF[x.frame].R1; for (const [i, j] of corners) { const s = project(a, i, j), t = project(b, i, j), v = Math.hypot(s[0] - t[0], s[1] - t[1]); d.push(v); if (inE(EX["exit-board"][0])(x)) dx.push(v); } }
    say(`exit-board ${p}: target's corners between two processed frames, px at 480x270: median ${med(d).toFixed(2)}, max ${d.reduce((a, b) => Math.max(a, b)).toFixed(2)}; during the exit: median ${med(dx).toFixed(2)}, max ${dx.reduce((a, b) => Math.max(a, b)).toFixed(2)}`); }
let same = true; for (const c of ["exit", "exit-board", "pinball-bench"]) for (const k of SEEDS) for (const w of ["steps", "frames"]) if (readFileSync(U(`out/runs/${c}.D15.s${k}.${w}.jsonl`), "utf8") !== readFileSync(U(`out/runs/${c}.D25.s${k}.${w}.jsonl`), "utf8")) { same = false; say(`D15 and D25 differ: ${c} seed ${k} ${w}`); }
say(`D15 and D25, every row of every clip and seed: ${same ? "EQUAL" : "DIFFERENT"}`);
say("\n##### ACROSS THE LOOP (counted apart, loops 1-4)");
for (const p of SCHED) say(`${p}: exit ${SEEDS.map((k) => { const X = D[`${p}|exit|${k}`].X; return `${X.length}/${X.filter(inCase).length}`; }).join(" ")} (accepted/in the case, seeds 1-8); exit-board ${SEEDS.map((k) => { const X = D[`${p}|exit-board|${k}`].X; return `${X.length}/${X.filter((s) => s.prim === "large").length}/${X.filter((s) => s.prim === "undecided").length}`; }).join(" ")} (accepted/large/undecided)`);
say("\n##### BESIDE: the case per exit, steps/distinct frames/processed, seeds 1-8");
for (const p of SCHED) { say(`-- ${p}`); for (const e of [...exits, { name: "fuori dalle uscite", out: true }]) { const f = e.out ? (s) => !exits.some((x) => inE(x)(s)) : inE(e); say(`   ${e.name}${e.name === glareExit ? " (RIFLESSO)" : ""}: ${SEEDS.map((k) => { const o = D[`${p}|exit|${k}`], c = o.S.filter(f).filter(inCase); return `${c.length}/${uniq(c)}/${o.F.filter(f).length}`; }).join("  ")}`); }
    say(`   exit-board, the case: ${SEEDS.map((k) => { const c = D[`${p}|exit-board|${k}`].S.filter(inCase); return `${c.length}/${uniq(c)}`; }).join(" ")}`); say(`   exit-board, sensitivity (5 px) large / undecided: ${SEEDS.map((k) => { const S = D[`${p}|exit-board|${k}`].S; return `${S.filter((s) => s.sens === "large").length}/${S.filter((s) => s.sens === "undecided").length}`; }).join(" ")}`);
    say(`   first step after a detection, share of the case on exit: ${SEEDS.map((k) => { const c = D[`${p}|exit|${k}`].S.filter(inCase); return `${c.filter((s) => s.first).length}/${c.length}`; }).join(" ")}`);
    const all = SEEDS.flatMap((k) => D[`${p}|exit-board|${k}`].S), m = all.reduce((a, b) => (b.eT > a.eT ? b : a)); say(`   exit-board, largest e over the seeds ${m.eT.toFixed(2)} target px, ${m.e.toFixed(2)} px, frame ${m.frame}, share ${share["exit-board"][m.frame].toFixed(3)}; undecided over the seeds ${all.filter((s) => s.prim === "undecided").length} steps`); }
say("\n##### BESIDE: the tracker at each exit (over 8 seeds x 4 loops)");
for (const p of SCHED) for (const [c, E] of [["exit", exits], ["exit-board", EX["exit-board"]]]) for (const e of E) { const sh = [], lost = [], ref = [], win = []; let none = 0;
    for (const k of SEEDS) { const A = D[`${p}|${c}|${k}`].allF; for (let l = 1; l <= 4; l++) { const I = A.map((x, i) => i).filter((i) => A[i].loop === l && inE(e)(A[i])); const r = I.filter((i) => A[i].step && A[i].loss); ref.push(r.length); if (r.length) sh.push(share[c][A[r[0]].frame]); else none++;
        const no = I.filter((i) => A[i].state !== "TRACK"); lost.push(no.reduce((a, i) => a + A[i + 1].media - A[i].media, 0)); if (r.length) win.push(A[no.at(-1) + 1].media - A[r[0]].media); } }
    say(`${p} ${c} ${e.name}: passages with no refused step ${none} of 32; refused steps per passage median ${med(ref)}, max ${Math.max(...ref)}; share in view at the first refusal ${sh.length ? `median ${med(sh).toFixed(3)}, ${Math.min(...sh).toFixed(3)}-${Math.max(...sh).toFixed(3)}` : "-"}; time without a TRACK frame, s of the schedule's clip: median ${med(lost).toFixed(2)}, max ${Math.max(...lost).toFixed(2)}; from the first refusal to the last re-detection: ${win.length ? `median ${med(win).toFixed(2)}, max ${Math.max(...win).toFixed(2)}` : "-"}`); }
// Large (or undecided) steps, listed, for the pictures.
const big = []; for (const p of SCHED) for (const k of SEEDS) for (const s of D[`${p}|exit-board|${k}`].S) if (s.prim === "large") big.push({ p, k, loop: s.loop, frame: s.frame, e: s.e, eT: s.eT, r: s.r, inliers: s.inliers });
writeFileSync(U("out/large.json"), JSON.stringify(big)); say(`\nlarge steps listed: ${big.length}`);
writeFileSync(U("out/reading.txt"), L.join("\n") + "\n"); console.log(L.join("\n"));
