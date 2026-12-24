// #316's reading: parts A to D, from out/ext/*.jsonl, out/s2-*.json and out/s3-reference.json. Definitions: 00-fissato.md.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { pct, sortNum, project } from "./lib.mjs";
const at = (p) => new URL(`out/${p}`, import.meta.url), J = (p) => JSON.parse(readFileSync(at(p), "utf8"));
const JL = (p) => readFileSync(at(p), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const EX = J("s2-exits-fixed.json"), REF = J("s3-reference.json");
const share = { "exit.mp4": J("s2-exit.json").share, "exit-board.mp4": J("s2-exit-board.json").share };
const exits = { "exit.mp4": EX.exit, "exit-board.mp4": EX["exit-board"] };
const U0 = 2.246, uOf = (s) => (s.u === null ? Infinity : s.u), counted = (s) => s.loop >= 1 && s.loop <= 4;
const inCase = (s, t = U0) => s.inliers <= 13 && uOf(s) > t;
const exitOf = (s) => (exits[s.clip] ?? []).find((e) => s.frame >= e.first && s.frame <= e.last)?.name ?? "fuori dalle uscite";
const L = []; const say = (x = "") => L.push(x);
const f = (x, d) => (x === Infinity ? "inf" : Number(x).toFixed(d));
const row = (n, v, d) => { v = sortNum(v); return `${n}: min ${f(v[0], d)}, p01 ${f(pct(v, .01), d)}, p05 ${f(pct(v, .05), d)}, p25 ${f(pct(v, .25), d)}, p50 ${f(pct(v, .5), d)}, p75 ${f(pct(v, .75), d)}, p95 ${f(pct(v, .95), d)}, p99 ${f(pct(v, .99), d)}, max ${f(v.at(-1), d)}`; };
const uniq = (S) => [...new Set(S.map((s) => s.frame))].sort((a, b) => a - b);
const where = (S) => { const m = {}; for (const s of S) (m[exitOf(s)] ??= []).push(s); return Object.entries(m).map(([k, v]) => `${k}: ${v.length} passi, ${uniq(v).length} fotogrammi`).join("; ") || "-"; };
function partA(S, clip) {
    say(`\n== ${clip}: ${S.length} accepted TRACK steps, loops 1-4 ==`);
    say(row("inliers", S.map((s) => s.inliers), 0)); say(row("hull / area", S.map((s) => s.hull), 3)); say(row("u px", S.map(uOf), 3)); say(row("attempted", S.map((s) => s.attempted), 0));
    const sets = [["CASE inl<=13 & u>2.246", (s) => inCase(s)], ["inl<=13 & u>2.786", (s) => inCase(s, 2.786)], ["inl<=13 & u>1.388", (s) => inCase(s, 1.388)], ["inl<=13, any u", (s) => s.inliers <= 13], ["u>2.246, any inl", (s) => uOf(s) > U0]];
    for (const [n, p] of sets) { const X = S.filter(p); say(`${n}: ${X.length} steps, ${uniq(X).length} distinct frames | ${where(X)}`); }
}
const load = (tag, seed) => JL(`ext/${tag}.s${seed}.steps.jsonl`);
const exit1 = load("exit", 1), board1 = load("exit-board", 1);
say("##### A");
partA(exit1.filter(counted), "exit.mp4");
const loopsSame = (all) => [0, 1, 2, 3, 4, 5].map((l) => `${all.filter((s) => s.loop === l).length}/${all.filter((s) => s.loop === l && inCase(s)).length}`).join(" ");
say(`accepted / in the case, per loop 0-5: ${loopsSame(exit1)}`);
for (const s of exit1.filter((s) => counted(s) && inCase(s))) say(`  case: loop ${s.loop} frame ${s.frame} t ${s.media.toFixed(3)} ${exitOf(s)}${s.frame >= EX.glare.first && s.frame <= EX.glare.last ? " RIFLESSO" : ""} share ${share["exit.mp4"][s.frame].toFixed(3)} inl ${s.inliers} att ${s.attempted} hull ${s.hull.toFixed(3)} u ${f(uOf(s), 3)} rms ${s.rms.toFixed(3)} first ${s.first}`);
for (const e of EX.exit) { const S = exit1.filter((s) => counted(s) && s.frame >= e.first && s.frame <= e.last); say(`-- exit ${e.name}: ${S.length} accepted`); if (S.length) { say("   " + row("inliers", S.map((s) => s.inliers), 0)); say("   " + row("hull", S.map((s) => s.hull), 3)); say("   " + row("u", S.map(uOf), 3)); say("   " + row("attempted", S.map((s) => s.attempted), 0)); } }
const comm = ["a", "b", "c", "d"].flatMap((x) => load(`comm-${x}`, 1));
for (const c of [...new Set(comm.map((s) => s.clip))]) { partA(comm.filter((s) => counted(s) && s.clip === c), c); for (const s of comm.filter((s) => counted(s) && s.clip === c && inCase(s))) say(`  case: loop ${s.loop} frame ${s.frame} t ${s.media.toFixed(3)} inl ${s.inliers} att ${s.attempted} hull ${s.hull.toFixed(3)} u ${f(uOf(s), 3)}`); }
say("\n##### B  (seed 1; states by loop 1; loops 1-4 differ in the frames listed)");
for (const [clip, tag, steps] of [["exit.mp4", "exit", exit1], ["exit-board.mp4", "exit-board", board1]]) {
    const F = JL(`ext/${tag}.s1.frames.jsonl`).filter(counted), n = share[clip].length, by = (l) => F.filter((x) => x.loop === l);
    const A = by(1), diff = A.filter((x, i) => [2, 3, 4].some((l) => by(l)[i].state !== x.state || by(l)[i].loss !== x.loss)); say(`${clip}: ${n} frames; loops 2-4 differ from loop 1 in state or loss on ${diff.length} frames`);
    for (const e of [...exits[clip], { name: "fuori dalle uscite", first: -1, last: -1 }]) {
        const X = e.first < 0 ? A.filter((x) => exitOf({ clip, frame: x.frame }) === e.name) : A.slice(e.first, e.last + 1), c = {}; for (const x of X) c[x.state] = (c[x.state] ?? 0) + 1;
        say(`-- ${clip} ${e.name} ${e.first}-${e.last}: loop 1 states ${JSON.stringify(c)}`);
        const refused = X.filter((x) => x.step && x.loss); const r = {}; for (const x of refused) r[x.loss] = (r[x.loss] ?? 0) + 1;
        say(`   refused steps ${refused.length} ${JSON.stringify(r)}`); if (refused.length) { const x = refused[0]; say(`   first refused: frame ${x.frame} t ${x.media.toFixed(3)} share ${share[clip][x.frame].toFixed(3)} loss ${x.loss} attempted ${x.attempted} observed ${x.observed} unconverged ${x.unconverged} rejected ${x.rejected} lost ${x.lost} inliers ${x.stepInliers} rms ${x.rms}`); }
        if (e.first >= 0) { // runs of one state
            const runs = []; for (const x of X) { const k = runs.at(-1); if (k && k.s === x.state) k.b = x.frame; else runs.push({ s: x.state, a: x.frame, b: x.frame }); }
            say(`   runs: ${runs.map((k) => `${k.s} ${k.a}${k.b > k.a ? "-" + k.b : ""}`).join(", ")}`);
            const Q = steps.filter((s) => counted(s) && s.frame >= e.deepFirst && s.frame <= e.deepLast), sh = share[clip].slice(e.deepFirst, e.deepLast + 1);
            say(`   deepest second ${e.deepFirst}-${e.deepLast} (share ${Math.min(...sh).toFixed(3)}-${Math.max(...sh).toFixed(3)}): ${Q.length} accepted of ${4 * 30} frames`); if (Q.length) { say("     " + row("inliers", Q.map((s) => s.inliers), 0)); say("     " + row("hull", Q.map((s) => s.hull), 3)); say("     " + row("u", Q.map(uOf), 3)); say("     " + row("attempted", Q.map((s) => s.attempted), 0)); }
        }
    }
}
// C
const grid = Array.from({ length: 64 }, (_, k) => [((k % 8 + .5) / 8) * 512 - .5, ((Math.floor(k / 8) + .5) / 8) * 640 - .5]);
const LT = 5 / .45;
function scaleOf(H) { const x = 255.5, y = 319.5, w = H[6] * x + H[7] * y + H[8], u = (H[0] * x + H[1] * y + H[2]) / w, v = (H[3] * x + H[4] * y + H[5]) / w; return Math.sqrt(Math.abs(((H[0] - H[6] * u) * (H[4] - H[7] * v) - (H[1] - H[7] * u) * (H[3] - H[6] * v)) / w / w)); }
export function judge(s) {
    const r = REF.frames[s.frame]; let a = 0, b = 0, n = 0, bad = false;
    for (const [x, y] of grid) { const p = project(s.H, x, y), q = project(r.R1, x, y), d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; a += d; if (s.H[6] * x + s.H[7] * y + s.H[8] <= 0) bad = true; if (q[0] > -.5 && q[0] < 479.5 && q[1] > -.5 && q[1] < 269.5) { b += d; n++; } }
    const e = Math.sqrt(a / 64), sc = scaleOf(r.R1), eView = n ? Math.sqrt(b / n) : null;
    const cls = (lim) => (Math.abs(e - lim) < r.refErr ? "undecided" : e >= lim ? "large" : "not large");
    return { e, sc, eT: e / sc, eView, eViewT: eView === null ? null : eView / sc, n, refErr: r.refErr, prim: cls(LT * sc), sens: cls(5), rawPrim: e / sc >= LT, rawSens: e >= 5, group: r.group, bad };
}
say("\n##### C"); say(`the reference holds: ${REF.holds}`);
const B = board1.filter(counted).map((s) => ({ ...s, ...judge(s) }));
partA(B, "exit-board.mp4"); say(`accepted / in the case, per loop 0-5: ${loopsSame(board1)}`); say(`points behind the camera: ${B.filter((s) => s.bad).length}`);
for (const g of ["tutti", "partial", "whole"]) {
    const X = B.filter((s) => g === "tutti" || (g === "partial") === (s.group === "partial")); say(`-- ${g}: ${X.length} steps, ${uniq(X).length} frames`);
    say("   " + row("e frame px", X.map((s) => s.e), 2)); say("   " + row("e target px", X.map((s) => s.eT), 2)); say("   " + row("e in view frame px", X.map((s) => s.eView), 2)); say("   " + row("e in view target px", X.map((s) => s.eViewT), 2)); say("   " + row("reference's own error", X.map((s) => s.refErr), 2)); say("   " + row("scale", X.map((s) => s.sc), 3));
    for (const k of ["prim", "sens"]) { const c = (Y) => ["large", "undecided", "not large"].map((z) => { const Q = Y.filter((s) => s[k] === z); return `${z} ${Q.length} (${uniq(Q).length} fot.)`; }).join(", "); const raw = X.filter((s) => s[k === "prim" ? "rawPrim" : "rawSens"]);
        say(`   ${k}: in the case: ${c(X.filter((s) => inCase(s)))} | outside: ${c(X.filter((s) => !inCase(s)))} | at or above the limit before the reference's error: ${raw.length} steps, ${uniq(raw).length} frames`); }
}
writeFileSync(at("c-steps.csv"), "loop,frame,media,share,group,inliers,attempted,hull,u,rms,e_frame,e_target,eview_frame,eview_target,ref_error,scale,primary,sensitivity,in_case\n" + B.map((s) => [s.loop, s.frame, s.media, share["exit-board.mp4"][s.frame].toFixed(4), s.group, s.inliers, s.attempted, s.hull.toFixed(4), f(uOf(s), 4), s.rms.toFixed(4), s.e.toFixed(4), s.eT.toFixed(4), s.eView?.toFixed(4), s.eViewT?.toFixed(4), s.refErr.toFixed(4), s.sc.toFixed(4), s.prim, s.sens, inCase(s)].join(",")).join("\n") + "\n");
say("highest e, one line per frame (loop 1): frame, share, inliers, attempted, hull, u, e frame px, e target px, e in view, ref err, primary, sensitivity");
for (const s of B.filter((s) => s.loop === 1).sort((a, b) => b.eT - a.eT).slice(0, 25)) say(`  ${s.frame} ${share["exit-board.mp4"][s.frame].toFixed(3)} ${s.inliers} ${s.attempted} ${s.hull.toFixed(3)} ${f(uOf(s), 3)} ${s.e.toFixed(2)} ${s.eT.toFixed(2)} ${s.eView.toFixed(2)} ${s.refErr.toFixed(2)} ${s.prim} ${s.sens}${inCase(s) ? " CASE" : ""}`);
say("\n##### D");
for (let k = 1; k <= 8; k++) for (const tag of ["exit", "exit-board"]) {
    if (!existsSync(at(`ext/${tag}.s${k}.summary.json`))) { say(`seed ${k} ${tag}: missing`); continue; }
    const S = load(tag, k).filter(counted), X = S.filter((s) => inCase(s)); let t = `seed ${k} ${tag}: ${S.length} accepted; case ${X.length} steps, ${uniq(X).length} frames [${uniq(X).join(" ")}] | ${where(X)}`;
    if (tag === "exit-board") { const Y = S.map((s) => ({ ...s, ...judge(s) })); for (const q of ["prim", "sens"]) t += ` | ${q} large ${Y.filter((s) => s[q] === "large").length}, undecided ${Y.filter((s) => s[q] === "undecided").length}, not large ${Y.filter((s) => s[q] === "not large").length}`; }
    say(t);
}
say("the committed clips, per seed: case steps / distinct frames [frames]");
for (let k = 1; k <= 8; k++) { const S = ["a", "b", "c", "d"].flatMap((x) => load(`comm-${x}`, k)).filter(counted); say(`seed ${k}: ${[...new Set(S.map((s) => s.clip))].map((c) => { const X = S.filter((s) => s.clip === c && inCase(s)); return `${c.slice(0, -4)} ${X.length} / ${uniq(X).length} [${uniq(X).join(" ")}]`; }).join("; ")}`); }
writeFileSync(at("reading.txt"), L.join("\n") + "\n"); console.log(L.join("\n"));
