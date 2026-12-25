/**
 * The reading: the saved rows to the rule of 00-fissato.md (rule.mjs), with what stands beside.
 * usage: node r1-read.mjs <name> <tag,tag,...>          ->  out/<name>.txt, out/<name>.json
 *        node r1-read.mjs <name> <tag,tag,...> --gate   ->  the moments of S alone on T; Z is not read
 * It reads the rows only if the audit passed on them (out/<name>-audit.txt), and if the rule file and its notes are the recorded ones.
 * Beside the rule, conditions 3 and 4 at 3.75 px (note 2).
 * SIFT's estimates: out/sift/<tag>.json, or the first check's for the old clips, whose hash must be the same clip's.
 * An accepted pose on a frame without a usable estimate needs a judgement by eye in out/view/<tag>.json,
 * { "<frame>": "in view" | "not in view" }; the frames without one are listed, and nothing is read.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { SCHEDULES, median, sha } from "./common.mjs";
import { STARTS, WRONG_PX, advance, conditions, gate, inView, interruptions, moments, waits } from "./rule.mjs";
const U = (p) => new URL(p, import.meta.url);
const J = (p) => JSON.parse(readFileSync(U(p), "utf8"));
const [name, list, flag] = process.argv.slice(2);
const tags = list.split(",");
const GATE = flag === "--gate";
const audit = GATE ? `out/${name}-gate-audit.txt` : `out/${name}-audit.txt`;
if (!readFileSync(U(audit), "utf8").includes("ALL ROWS AS THE RULES SAY")) throw new Error(`${audit} does not pass`);
const fixed = readFileSync(U("out/00-fissato.sha256"), "utf8").trim().split(/\s+/)[0];
if (sha(readFileSync(U("00-fissato.md"))) !== fixed) throw new Error("00-fissato.md is not the one recorded");

const note = readFileSync(U("out/00-fissato-nota-1.sha256"), "utf8").trim().split(/\s+/)[0];
if (sha(readFileSync(U("00-fissato-nota-1.md"))) !== note) throw new Error("00-fissato-nota-1.md is not the one recorded");
const note2 = readFileSync(U("out/00-fissato-nota-2.sha256"), "utf8").trim().split(/\s+/)[0];
if (sha(readFileSync(U("00-fissato-nota-2.md"))) !== note2) throw new Error("00-fissato-nota-2.md is not the one recorded");

const L = [`00-fissato.md ${fixed}`, `00-fissato-nota-1.md ${note}`, `00-fissato-nota-2.md ${note2}`];
const f = (x, d = 2) => (x === null ? "-" : Number.isFinite(x) ? x.toFixed(d) : String(x));
const load = (tag, p, a, k, s) => {
    const text = readFileSync(U(`out/runs/${tag}.${p}.${a}.k${k}.frames.jsonl`), "utf8");
    if (sha(text) !== s.runs.find((r) => r.arm === a && r.start === k).framesSha256) throw new Error(`${tag} ${p} ${a} k${k}: not the rows of the summary`);
    return text.split("\n").filter(Boolean).map((l) => JSON.parse(l));
};
const runs = {};
const info = {};
for (const tag of tags) {
    runs[tag] = {};
    for (const p of GATE ? ["T"] : ["T", "F"]) {
        const s = J(`out/runs/${tag}.${p}.${GATE ? "S" : "S+Z"}.summary.json`);
        if (s.fixedSha256 !== fixed) throw new Error(`${tag} ${p}: run under another 00-fissato.md`);
        info[tag] = s.clip;
        const pts = J(`out/times/${tag}.json`);
        if (pts.length !== s.clip.frames) throw new Error(`${tag}: ${pts.length} times`);
        const last = pts[pts.length - 1];
        runs[tag][p] = {};
        for (const a of GATE ? ["S"] : ["S", "Z"]) {
            runs[tag][p][a] = {};
            for (const k of STARTS) runs[tag][p][a][k] = { rows: load(tag, p, a, k, s), seconds: last - pts[k], last };
        }
    }
}
const g = gate(runs);
L.push("", `S alone on T, distinct moments (interruptions of any start less than 0.5 s apart): ${g.total}; the gate asks for 15: ${g.ok ? "enough" : "NOT ENOUGH"}`);
for (const [c, m] of Object.entries(g.per)) L.push(`   ${c}: ${m.length} moments, ${m.reduce((t, x) => t + x.interruptions, 0)} interruptions over the eight starts; at ${m.map((x) => `${f(x.from)} s`).join(", ") || "-"}`);
if (GATE) {
    writeFileSync(U(`out/${name}-gate.txt`), L.join("\n") + "\n");
    console.log(L.join("\n"));
    process.exit(0);
}

// The schedules, as they came out: F's check comes before the conditions.
const all = (tag, p, a) => STARTS.map((k) => runs[tag][p][a][k].rows);
const h = (x) => Object.entries(x.histogram).map(([k, n]) => `${k}: ${n}`).join(", ") || "none";
const at30 = tags.filter((t) => { const p = J(`out/times/${t}.json`); return Math.abs(median(p.slice(1).map((x, i) => x - p[i])) - 1 / 30) < 0.0009; });
const track = (r) => r.state === "TRACK";
const kept = (r) => r.kept;
const fs = at30.map((t) => [t, advance(all(t, "F", "S"), track), advance(all(t, "F", "Z"), kept)]);
const keptAll = advance(at30.flatMap((t) => all(t, "F", "Z")), kept);
// Note 1, point 1: with no second try kept on F, S's half alone decides.
const keptF = at30.reduce((n, t) => n + all(t, "F", "Z").flat().filter(kept).length, 0);
const okF = at30.length > 0 && fs.every(([, s, z]) => s.mode === 1 && (z.mode === null || z.mode === 2)) && (keptF === 0 || keptAll.mode === 2);
L.push("", `F's check, the clips at 30 fps: ${okF ? "PASSED" : "FAILED"}. Clip frames advanced after a TRACK frame of S, and after a second try Z kept (all: ${h(keptAll)})${keptF === 0 ? ". No second try was kept on F: only S's half is read (note 1, point 1)" : ""}`);
for (const [t, s, z] of fs) L.push(`   ${t}: S ${h(s)}; Z, kept ${h(z)}`);
// Note 1, point 2: a gap shorter than a TRACK frame's time on F makes F skip one clip frame.
for (const t of at30) {
    const p = J(`out/times/${t}.json`);
    const busy = SCHEDULES.F.stepMs + SCHEDULES.F.acquireMs;
    const short = p.slice(1).map((x, i) => (x - p[i]) * 1000).filter((g) => g < busy - 1e-6).length;
    const skips = all(t, "F", "S").flatMap((R) => R.filter((r, i) => i + 1 < R.length && r.state === "TRACK" && R[i + 1].frame - r.frame > 1).map((r) => r.frame + 1));
    L.push(`   ${t}: gaps shorter than ${busy.toFixed(1)} ms ${short}; clip frames S skipped after a TRACK frame on F, over the eight starts ${skips.length}${skips.length ? `, distinct ${[...new Set(skips)].sort((a, b) => a - b).join(" ")}` : ""}`);
}
L.push(`   beside, T: S after TRACK ${h(advance(at30.flatMap((t) => all(t, "T", "S")), track))}; Z after a kept second try ${h(advance(at30.flatMap((t) => all(t, "T", "Z")), kept))}`);
if (!okF) {
    // 00-fissato.md, section 2: the conditions are not read.
    writeFileSync(U(`out/${name}.txt`), L.join("\n") + "\n");
    console.log(L.join("\n"));
    process.exit(3);
}

// The judgement of a pose.
const est = {};
const view = {};
for (const tag of tags) {
    const own = existsSync(U(`out/sift/${tag}.json`));
    est[tag] = J(own ? `out/sift/${tag}.json` : `../2026-12-25-two-starts/out/sift/${tag}.json`);
    const theirs = own ? J(`out/sift/${tag}.sha256.json`) : J(`../2026-12-25-two-starts/out/runs/${tag}.D15.S+Z+W+Zx+Wx+Sp.s8.summary.json`).clip.sha256;
    if (theirs !== info[tag].sha256) throw new Error(`${tag}: the estimates are of another file`);
    if (est[tag].frames.length !== info[tag].frames || JSON.stringify(est[tag].processing) !== JSON.stringify(info[tag].processing)) throw new Error(`${tag}: the estimates do not fit the clip`);
    view[tag] = existsSync(U(`out/view/${tag}.json`)) ? J(`out/view/${tag}.json`) : {};
}
const need = {};
const errorOf = (tag, frame, H) => {
    const M = est[tag].frames[frame].H;
    return M === null ? null : inView(H, M, ...est[tag].processing);
};
const judgeAt = (limit) => (tag, frame, H) => {
    const e = errorOf(tag, frame, H);
    if (e !== null) return e >= limit ? "wrong" : "right";
    const v = view[tag][frame];
    if (v === "not in view") return "wrong";
    if (v === "in view") return "unjudged";
    (need[tag] ??= new Set()).add(frame);
    return "unjudged";
};
const judge = judgeAt(WRONG_PX);
const C = conditions(runs, judge);
if (Object.keys(need).length) {
    const todo = Object.fromEntries(Object.entries(need).map(([t, s]) => [t, [...s].sort((a, b) => a - b)]));
    writeFileSync(U(`out/${name}-to-view.json`), JSON.stringify(todo) + "\n");
    console.log(`accepted poses on frames without a usable estimate, to look at before the reading: ${JSON.stringify(todo)}`);
    process.exit(2);
}
const yes = (b) => (b ? "HOLDS" : "FAILS");
const { c1, c2, c3, c4, c5, c6 } = C;
L.push(
    "",
    `1. fewer interruptions, T: ${yes(c1.ok)}. Medians of the eight starts: ${f(100 * c1.less, 1)}% fewer, ${f(c1.fewer)} fewer per minute; the clips' medians fall on ${c1.falls} of ${tags.length}, rise on ${c1.rises}`,
    `   per minute, S > Z by start: ${c1.perStart.map((x) => `${f(x.S)} > ${f(x.Z)}`).join("; ")}`,
    ...tags.map((c) => `   ${c}: median change ${f(c1.perClip[c].change)} per minute (beside, the medians ${f(c1.perClip[c].S)} > ${f(c1.perClip[c].Z)})`),
    `2. no less tracking, T: ${yes(c2.ok)}. Z higher on ${c2.higher} starts of 8: ${c2.shares.map((x) => `${f(100 * x.S)} > ${f(100 * x.Z)}`).join("; ")}`,
    `3. no wrong poses from the second try, T and F: ${yes(c3.ok)}`,
    ...["T", "F"].map((p) => `   ${p}: ${yes(c3[p].ok)}${c3[p].distinct === 0 ? " with nothing to judge" : ""}, distinct frames with an accepted second try ${c3[p].distinct}, judged ${c3[p].judged}, wrong ${c3[p].wrong}${c3[p].wrong ? `: ${c3[p].wrongFrames.join(", ")}` : ""}`),
    `4. no more wrong poses overall, T and F: ${yes(c4.ok)}`,
    ...["T", "F"].map((p) => `   ${p}: ${yes(c4[p].ok)}, per 1,000 accepted steps S ${f(c4[p].S.per1000)} (${c4[p].S.wrong} of ${c4[p].S.accepted}), Z ${f(c4[p].Z.per1000)} (${c4[p].Z.wrong} of ${c4[p].Z.accepted}); not judged S ${c4[p].S.unjudged}, Z ${c4[p].Z.unjudged}; wrong frames S [${c4[p].S.frames.join(", ")}], Z [${c4[p].Z.frames.join(", ")}]`),
    `5. the cost, T: ${yes(c5.ok)}. Second tries per 100 processed frames, the worst start (beside, all pooled): ${tags.map((c) => `${c} ${f(c5.perClip[c].worst)} (${f(c5.perClip[c].pooled)})`).join("; ")}`,
    `6. F does not contradict it: ${yes(c6.ok)}. Median change ${f(c6.change)} per minute (beside, the medians ${f(c6.S)} > ${f(c6.Z)})`,
    `   per minute, S > Z by start: ${c6.perStart.map((x) => `${f(x.S)} > ${f(x.Z)}`).join("; ")}`,
    "",
    C.all ? "ALL SIX HOLD" : `NOT ALL: ${Object.entries({ 1: c1, 2: c2, 3: c3, 4: c4, 5: c5, 6: c6 }).filter(([, c]) => !c.ok).map(([k]) => k).join(", ")} fail`,
);

// Beside, note 2: the same distance in the original picture as 5 px at 480x270. It does not decide.
const BESIDE_PX = 3.75;
const B = conditions(runs, judgeAt(BESIDE_PX));
L.push("", `beside, conditions 3 and 4 at ${BESIDE_PX} px (note 2; it does not decide): ${["T", "F"].every((p) => B.c3[p].ok === c3[p].ok && B.c4[p].ok === c4[p].ok) ? "no verdict changes" : "A VERDICT CHANGES"}`);
for (const p of ["T", "F"]) {
    L.push(`   3 ${p}: ${yes(B.c3[p].ok)}, wrong ${B.c3[p].wrong} of ${B.c3[p].judged} judged${B.c3[p].wrong ? `: ${B.c3[p].wrongFrames.join(", ")}` : ""}`);
    L.push(`   4 ${p}: ${yes(B.c4[p].ok)}, per 1,000 accepted steps S ${f(B.c4[p].S.per1000)} (${B.c4[p].S.wrong}), Z ${f(B.c4[p].Z.per1000)} (${B.c4[p].Z.wrong}); wrong frames S [${B.c4[p].S.frames.join(", ")}], Z [${B.c4[p].Z.frames.join(", ")}]`);
}

// Beside: what a user would see, and the second tries.
L.push("", "beside, clip by clip: interruptions over the eight starts [distinct moments]; seconds without a fresh pose per minute, median of the starts (the longest wait); second tries run / kept [distinct frames kept]");
for (const p of ["T", "F"])
    for (const t of [...tags, "all"]) {
        const cs = t === "all" ? tags : [t];
        const cell = (a) => {
            const n = cs.reduce((s, c) => s + all(c, p, a).reduce((q, R) => q + interruptions(R).length, 0), 0);
            const m = cs.reduce((s, c) => s + moments(all(c, p, a).flatMap((R) => interruptions(R).map((r) => r.media))).length, 0);
            const w = STARTS.map((k) => { const x = cs.map((c) => runs[c][p][a][k]); return { s: x.flatMap((r) => waits(r.rows, p, r.last)).map((q) => q.s), t: x.reduce((q, r) => q + r.seconds, 0) }; });
            return `${n} [${m}], ${f(median(w.map((x) => (60 * x.s.reduce((q, v) => q + v, 0)) / x.t)))} s (${f(Math.max(0, ...w.flatMap((x) => x.s)))} s)`;
        };
        const zz = cs.flatMap((c) => all(c, p, "Z").flat());
        L.push(`   ${p} ${t}: S ${cell("S")}; Z ${cell("Z")}; ${zz.filter((r) => r.ss !== null).length} / ${zz.filter(kept).length} [${new Set(zz.filter(kept).map((r) => `${r.clip} ${r.frame}`)).size}]`);
    }
// Every wrong pose: where, how far, how it came.
const W = new Map();
let worstKept = null;
for (const t of tags) for (const p of ["T", "F"]) for (const a of ["S", "Z"]) for (const k of STARTS) for (const r of runs[t][p][a][k].rows) {
    if (!track(r)) continue;
    const e = errorOf(t, r.frame, r.Ht);
    if (r.kept && e !== null && (worstKept === null || e > worstKept.e)) worstKept = { e, t, frame: r.frame };
    if (judge(t, r.frame, r.Ht) !== "wrong") continue;
    const key = `${t} ${r.frame} ${p} ${a}${r.kept ? " by the second try" : ""}`;
    const w = W.get(key) ?? { starts: [], e: [], inliers: [] };
    w.starts.push(k); w.e.push(e); w.inliers.push(r.inliers);
    W.set(key, w);
}
L.push("", `wrong poses, frame by frame${W.size ? "" : ": none"}`);
for (const [k, w] of W) L.push(`   ${k}: starts ${w.starts.join(" ")}, ${w.e.map((x) => f(x, 1)).filter((x, i, l) => l.indexOf(x) === i).join(" ")} px in view, inliers ${[...new Set(w.inliers)].join(" ")}`);
if (worstKept) L.push(`   the worst accepted second try: ${f(worstKept.e)} px in view, ${worstKept.t} ${worstKept.frame}`);
writeFileSync(U(`out/${name}.txt`), L.join("\n") + "\n");
writeFileSync(U(`out/${name}.json`), JSON.stringify({ gate: g, conditions: C, beside375: { c3: B.c3, c4: B.c4 }, fCheck: okF }, null, 1) + "\n");
console.log(L.join("\n"));
