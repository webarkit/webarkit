// Independent recount from 00-fissato.md + notes 1 and 2. Reads only rows, times, sift, view.
import fs from "node:fs";
import path from "node:path";
const R = path.resolve(process.argv[2]);
const CLIPS = ["near", "far", "dim"];
const KS = [0, 1, 2, 3, 4, 5, 6, 7];
const COST = { T: { rest: 31200, step: 13400, det: 82950 }, F: { rest: 19000, step: 13400, det: 82950 } }; // us
const [P, Q] = [203, 360];
const rd = (p) => JSON.parse(fs.readFileSync(path.join(R, p), "utf8"));
const us = (s) => Math.round(s * 1e6);
const med = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const problems = [];
const bad = (m) => problems.push(m);

// inputs
const times = {}, sift = {}, view = {}, runs = {};
for (const c of CLIPS) {
  times[c] = rd(`out/times/hand-${c}.json`).map(us);
  const s = rd(`out/sift/hand-${c}.json`);
  if (s.processing[0] !== P || s.processing[1] !== Q) bad(`sift size ${c}`);
  if (s.frames.length !== times[c].length) bad(`sift frames ${c}`);
  s.frames.forEach((f, i) => { if (f.frame !== i) bad(`sift index ${c} ${i}`); if ((f.H === null) !== (f.nin < 12)) bad(`sift H/nin ${c} ${i}`); });
  sift[c] = s.frames;
  view[c] = {};
}
view.far = rd("out/view/hand-far.json");
for (const c of CLIPS) for (const s of ["T", "F"]) for (const a of ["S", "Z"]) for (const k of KS)
  runs[`${c}.${s}.${a}.${k}`] = fs.readFileSync(path.join(R, `out/runs/hand-${c}.${s}.${a}.k${k}.frames.jsonl`), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const run = (c, s, a, k) => runs[`${c}.${s}.${a}.${k}`];

// frame cost and integrity
const cost = (r, s) => COST[s].rest + (r.step ? COST[s].step : 0) + r.charged * COST[s].step + (r.state !== "TRACK" ? COST[s].det : 0);
for (const c of CLIPS) for (const s of ["T", "F"]) for (const a of ["S", "Z"]) for (const k of KS) {
  const rows = run(c, s, a, k), id = `${c}.${s}.${a}.k${k}`, t = times[c];
  if (rows[0].frame !== k) bad(`${id} first frame`);
  rows.forEach((r, i) => {
    if (us(r.media) !== t[r.frame]) bad(`${id} media ${r.frame}`);
    if (r.clip !== `hand-${c}.mp4` || r.arm !== a || r.start !== k || r.seed !== k + 1 || r.proc !== i) bad(`${id} header ${i}`);
    if (!["TRACK", "DETECT", "LOST"].includes(r.state)) bad(`${id} state ${r.state}`);
    if ((r.state === "TRACK") !== (r.Ht !== null)) bad(`${id} Ht ${r.frame}`);
    if ((r.state === "DETECT") !== (r.Hd !== null)) bad(`${id} Hd ${r.frame}`);
    if ((r.state === "TRACK") !== ((r.sh !== null && r.sh.ok) || r.kept)) bad(`${id} track/ok ${r.frame}`);
    if (r.step !== (r.sh !== null)) bad(`${id} step/sh ${r.frame}`);
    if (r.kept !== (r.ss !== null && r.ss.ok)) bad(`${id} kept/ss ${r.frame}`);
    if (r.kept !== (r.H2 !== null)) bad(`${id} kept/H2 ${r.frame}`);
    if (r.kept && JSON.stringify(r.H2) !== JSON.stringify(r.Ht)) bad(`${id} H2!=Ht ${r.frame}`);
    if (r.charged !== (r.ss !== null ? 1 : 0)) bad(`${id} charged/ss ${r.frame}`);
    if (a === "S" && r.ss !== null) bad(`${id} second try in S ${r.frame}`);
    if (a === "Z" && (r.ss !== null) !== (r.held === true && r.sh !== null && !r.sh.ok)) bad(`${id} second try rule ${r.frame}`);
    const due = t[r.frame] + cost(r, s);
    let n = r.frame + 1; while (n < t.length && t[n] < due) n++;
    if (i + 1 < rows.length) { if (rows[i + 1].frame !== n) bad(`${id} next frame after ${r.frame}: ${rows[i + 1].frame} not ${n}`); }
    else if (n < t.length) bad(`${id} ends early at ${r.frame}`);
  });
}
const gaps = {};
for (const c of CLIPS) {
  const g = times[c].slice(1).map((x, i) => (x - times[c][i]) / 1000);
  gaps[c] = { n: g.length, min: Math.min(...g), max: Math.max(...g), beyond2ms: g.filter((x) => Math.abs(x - 100 / 3) > 2).length, under32_4: g.map((x, i) => [x, i]).filter(([x]) => x < 32.4).map(([x, i]) => ({ from: i, to: i + 1, ms: x })) };
}

// geometry
const CENTRES = []; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) CENTRES.push([(i + 0.5) * 64 - 0.5, (j + 0.5) * 80 - 0.5]);
const proj = (h, [x, y]) => { const w = h[6] * x + h[7] * y + h[8]; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w, w]; };
const inView = {};
for (const c of CLIPS) inView[c] = sift[c].map((f) => f.H === null ? [] : CENTRES.map((p) => [p, proj(f.H, p)]).filter(([, [x, y, w]]) => w > 0 && x > -0.5 && x < P - 0.5 && y > -0.5 && y < Q - 0.5));
let behind = 0;
const judge = (c, frame, H) => { // {err} | {out:true} | {open:true}
  const cs = inView[c][frame];
  if (cs.length === 0) {
    const v = view[c][String(frame)];
    if (v === undefined) { bad(`no by-eye judgement for ${c} ${frame}`); return { open: true, missing: true }; }
    return v === "not in view" ? { out: true } : { open: true };
  }
  let s = 0;
  for (const [p, [ex, ey]] of cs) { const [x, y, w] = proj(H, p); if (w <= 0) behind++; s += (x - ex) ** 2 + (y - ey) ** 2; }
  return { err: Math.sqrt(s / cs.length), n: cs.length };
};
const isWrong = (j, th) => j.out === true || (j.err !== undefined && !(j.err < th));

// basics
const clipTime = (c, k) => (times[c].at(-1) - times[c][k]) / 60e6; // minutes
const ints = (rows) => rows.filter((r, i) => i > 0 && rows[i - 1].state === "TRACK" && r.state !== "TRACK");
const nInt = (c, s, a, k) => ints(run(c, s, a, k)).length;
const perMin = (cs, s, a, k) => cs.reduce((x, c) => x + nInt(c, s, a, k), 0) / cs.reduce((x, c) => x + clipTime(c, k), 0);

const out = {};
// 0
const moments = (s, a) => Object.fromEntries(CLIPS.map((c) => {
  const e = KS.flatMap((k) => ints(run(c, s, a, k)).map((r) => us(r.media))).sort((x, y) => x - y);
  const m = []; for (const t of e) { if (m.length && t - m.at(-1).last < 500000) { m.at(-1).last = t; m.at(-1).n++; } else m.push({ first: t, last: t, n: 1 }); }
  return [c, { interruptions: e.length, moments: m.length, list: m.map((x) => ({ from: x.first / 1e6, to: x.last / 1e6, interruptions: x.n })) }];
}));
const g0 = moments("T", "S");
out.gate = { perClip: g0, total: CLIPS.reduce((x, c) => x + g0[c].moments, 0) };
out.gate.holds = out.gate.total >= 15;

// 1 and 6
const compare = (s) => {
  const S = KS.map((k) => perMin(CLIPS, s, "S", k)), Z = KS.map((k) => perMin(CLIPS, s, "Z", k));
  const counts = KS.map((k) => ({ k, S: CLIPS.map((c) => nInt(c, s, "S", k)), Z: CLIPS.map((c) => nInt(c, s, "Z", k)), minutes: CLIPS.reduce((x, c) => x + clipTime(c, k), 0) }));
  const rel = KS.map((k) => S[k] === 0 ? (Z[k] === 0 ? 0 : -Infinity) : (S[k] - Z[k]) / S[k]);
  const abs = KS.map((k) => S[k] - Z[k]);
  const clips = Object.fromEntries(CLIPS.map((c) => {
    const s1 = KS.map((k) => perMin([c], s, "S", k)), z1 = KS.map((k) => perMin([c], s, "Z", k));
    const d = KS.map((k) => z1[k] - s1[k]);
    return [c, { S: s1, Z: z1, diffs: d, medianS: med(s1), medianZ: med(z1), medianDiff: med(d), falls: med(d) < 0, rises: med(d) > 0 }];
  }));
  return { S, Z, counts, rel, abs, medianS: med(S), medianZ: med(Z), medianRel: med(rel), medianAbs: med(abs), clips };
};
const c1 = compare("T");
c1.falls = CLIPS.filter((c) => c1.clips[c].falls).length; c1.rises = CLIPS.filter((c) => c1.clips[c].rises).length;
c1.parts = { rel30: c1.medianRel >= 0.3, abs1: c1.medianAbs >= 1, twoFall: c1.falls >= 2, noneRises: c1.rises === 0 };
c1.holds = Object.values(c1.parts).every(Boolean);
c1.otherReading = { ratioOfMedians: (c1.medianS - c1.medianZ) / c1.medianS, differenceOfMedians: c1.medianS - c1.medianZ };
out.c1 = c1;
const c6 = compare("F"); c6.diffs = KS.map((k) => c6.Z[k] - c6.S[k]); c6.medianDiff = med(c6.diffs); c6.holds = c6.medianDiff <= 0;
c6.otherReading = { differenceOfMedians: c6.medianZ - c6.medianS };
out.c6 = c6;

// 2
const share = (cs, s, a, k) => { let t = 0, n = 0; for (const c of cs) { const rows = run(c, s, a, k); n += rows.length; t += rows.filter((r) => r.state === "TRACK").length; } return { track: t, processed: n, share: t / n }; };
const c2 = { pairs: KS.map((k) => ({ k, S: share(CLIPS, "T", "S", k), Z: share(CLIPS, "T", "Z", k) })) };
c2.higher = c2.pairs.filter((p) => p.Z.track * p.S.processed > p.S.track * p.Z.processed).length; c2.holds = c2.higher >= 7;
out.c2 = c2;

// 3, 4
const cond3 = (s, th) => {
  const m = new Map();
  for (const c of CLIPS) for (const k of KS) for (const r of run(c, s, "Z", k)) if (r.kept) {
    const id = `${c}:${r.frame}`; if (!m.has(id)) m.set(id, { clip: c, frame: r.frame, js: [] }); m.get(id).js.push({ k, ...judge(c, r.frame, r.H2) });
  }
  const all = [...m.values()].sort((a, b) => CLIPS.indexOf(a.clip) - CLIPS.indexOf(b.clip) || a.frame - b.frame);
  const judged = all.filter((f) => !f.js[0].open), open = all.filter((f) => f.js[0].open);
  const wrong = judged.filter((f) => f.js.some((j) => isWrong(j, th)));
  const errs = judged.flatMap((f) => f.js.filter((j) => j.err !== undefined).map((j) => j.err));
  return { threshold: th, distinct: all.length, perClip: Object.fromEntries(CLIPS.map((c) => [c, all.filter((f) => f.clip === c).length])), acceptedTries: all.reduce((x, f) => x + f.js.length, 0), judged: judged.length, notJudged: open.map((f) => ({ clip: f.clip, frame: f.frame })), wrong: wrong.length, wrongFrames: wrong.map((f) => ({ clip: f.clip, frame: f.frame, time: times[f.clip][f.frame] / 1e6, runs: f.js.filter((j) => isWrong(j, th)).map((j) => ({ k: j.k, err: j.err ?? "not in view" })) })), largestError: errs.length ? Math.max(...errs) : null, holds: judged.length >= 50 ? wrong.length * 50 <= judged.length : wrong.length === 0 };
};
const cond4arm = (s, a, th) => {
  let judged = 0, accepted = 0, wrong = 0; const open = new Map(), w = new Map(), errs = [];
  for (const c of CLIPS) for (const k of KS) for (const r of run(c, s, a, k)) if (r.state === "TRACK") {
    accepted++; const j = judge(c, r.frame, r.Ht);
    if (j.open) { const id = `${c}:${r.frame}`; open.set(id, (open.get(id) ?? 0) + 1); continue; }
    judged++; if (j.err !== undefined) errs.push(j.err);
    if (isWrong(j, th)) { wrong++; const id = `${c}:${r.frame}`; if (!w.has(id)) w.set(id, { clip: c, frame: r.frame, time: times[c][r.frame] / 1e6, runs: [] }); w.get(id).runs.push({ k, err: j.err ?? "not in view", secondTry: r.kept }); }
  }
  return { accepted, judged, notJudged: [...open].map(([id, n]) => ({ at: id, steps: n })), wrong, per1000: 1000 * wrong / judged, distinctWrong: w.size, wrongFrames: [...w.values()].sort((x, y) => CLIPS.indexOf(x.clip) - CLIPS.indexOf(y.clip) || x.frame - y.frame), largestError: errs.reduce((x, y) => Math.max(x, y), 0) };
};
const cond4 = (s, th) => { const S = cond4arm(s, "S", th), Z = cond4arm(s, "Z", th); return { threshold: th, S, Z, change: Z.per1000 - S.per1000, holds: Z.per1000 <= S.per1000 + 1 }; };
const both = (f, th) => { const o = { T: f("T", th), F: f("F", th) }; o.holds = o.T.holds && o.F.holds; return o; };
out.c3 = both(cond3, 5); out.c4 = both(cond4, 5);
out.beside375 = { c3: both(cond3, 3.75), c4: both(cond4, 3.75) };
const vs = (o3, o4) => [o3.T.holds, o3.F.holds, o4.T.holds, o4.F.holds];
out.beside375.verdictChanges = JSON.stringify(vs(out.c3, out.c4)) !== JSON.stringify(vs(out.beside375.c3, out.beside375.c4));
out.poseCentresWithWNotPositive = behind;

// frames with an accepted TRACK pose and no usable estimate, against the by-eye file
const need = new Set(); for (const c of CLIPS) for (const s of ["T", "F"]) for (const a of ["S", "Z"]) for (const k of KS) for (const r of run(c, s, a, k)) if (r.Ht && inView[c][r.frame].length === 0) need.add(`${c}:${r.frame}`);
out.byEye = { needed: [...need].sort(), given: Object.entries(view.far).map(([f, v]) => `far:${f} ${v}`), estimatesMissing: Object.fromEntries(CLIPS.map((c) => [c, { under12: sift[c].filter((f) => f.H === null).length, noCentreInFrame: sift[c].filter((f, i) => f.H !== null && inView[c][i].length === 0).length }])) };

// 5
const tries = (c, s, k) => { const rows = run(c, s, "Z", k); const n = rows.filter((r) => r.ss !== null).length; return { k, tries: n, kept: rows.filter((r) => r.kept).length, processed: rows.length, per100: 100 * n / rows.length }; };
const cond5 = (s) => { const o = { clips: {} }; let T = 0, N = 0; for (const c of CLIPS) { const st = KS.map((k) => tries(c, s, k)); const t = st.reduce((x, y) => x + y.tries, 0), n = st.reduce((x, y) => x + y.processed, 0); T += t; N += n; o.clips[c] = { starts: st, worst: st.reduce((x, y) => y.per100 > x.per100 ? y : x), pooled: { tries: t, kept: st.reduce((x, y) => x + y.kept, 0), processed: n, per100: 100 * t / n } }; } o.pooledAll = { tries: T, processed: N, per100: 100 * T / N }; o.holds = CLIPS.every((c) => o.clips[c].starts.every((x) => x.tries * 100 <= 10 * x.processed)); return o; };
out.c5 = cond5("T"); out.c5OnFBeside = cond5("F");

// 8
const hist = (list) => { const h = {}; for (const x of list) h[x] = (h[x] ?? 0) + 1; const e = Object.entries(h).sort((a, b) => b[1] - a[1] || a[0] - b[0]); return { counts: h, mostFrequent: e.length ? Number(e[0][0]) : null, tie: e.length > 1 && e[0][1] === e[1][1] }; };
const advances = (c, s, a, k, f) => { const rows = run(c, s, a, k), o = []; for (let i = 0; i + 1 < rows.length; i++) if (f(rows[i])) o.push({ k, frame: rows[i].frame, adv: rows[i + 1].frame - rows[i].frame }); return o; };
const f8 = { afterTrackS: {}, afterKeptZ: {}, skipped: {} }; let allK = [], totalSkipped = 0;
for (const c of CLIPS) {
  const a = KS.flatMap((k) => advances(c, "F", "S", k, (r) => r.state === "TRACK")); f8.afterTrackS[c] = hist(a.map((x) => x.adv));
  const b = KS.flatMap((k) => advances(c, "F", "Z", k, (r) => r.kept)); allK = allK.concat(b); f8.afterKeptZ[c] = hist(b.map((x) => x.adv));
  const m = new Map(); let n = 0; for (const x of a) for (let q = 1; q < x.adv; q++) { n++; const f = x.frame + q; if (!m.has(f)) m.set(f, []); m.get(f).push(x.k); }
  totalSkipped += n; f8.skipped[c] = { skips: n, distinct: m.size, frames: [...m].sort((x, y) => x[0] - y[0]).map(([frame, starts]) => ({ frame, gapMs: (times[c][frame] - times[c][frame - 1]) / 1000, starts })) };
}
f8.afterKeptZ.all = hist(allK.map((x) => x.adv)); f8.totalSkipped = totalSkipped; f8.distinctSkipped = CLIPS.reduce((x, c) => x + f8.skipped[c].distinct, 0);
f8.passS = CLIPS.every((c) => f8.afterTrackS[c].mostFrequent === 1 && !f8.afterTrackS[c].tie);
f8.passZ = allK.length === 0 ? "nothing kept" : [f8.afterKeptZ.all, ...CLIPS.map((c) => f8.afterKeptZ[c])].every((h) => h.mostFrequent === null || (h.mostFrequent === 2 && !h.tie));
out.fCheck = f8;

// 9
const waits = (c, s, a, k) => {
  const rows = run(c, s, a, k), w = []; let last = null, prevPose = false;
  for (const r of rows) {
    const pose = r.state !== "LOST"; const end = us(r.media) + cost(r, s);
    if (pose) { if (last !== null && !(r.state === "TRACK" && prevPose)) w.push({ ms: (end - last.end) / 1000, from: last.frame, to: r.frame }); last = { end, frame: r.frame }; }
    prevPose = pose;
  }
  if (!prevPose && last !== null) { const d = (times[c].at(-1) - last.end) / 1000; if (d > 0) w.push({ ms: d, from: last.frame, to: "end" }); }
  return w;
};
const fresh = {};
for (const s of ["T", "F"]) for (const a of ["S", "Z"]) {
  const per = KS.map((k) => CLIPS.map((c) => waits(c, s, a, k)));
  const sum = (w) => w.reduce((x, y) => x + y.ms, 0) / 1000;
  const o = { together: KS.map((k) => per[k].reduce((x, w) => x + sum(w), 0) / CLIPS.reduce((x, c) => x + clipTime(c, k), 0)), clips: {} };
  o.median = med(o.together);
  CLIPS.forEach((c, i) => { const v = KS.map((k) => sum(per[k][i]) / clipTime(c, k)); let L = { ms: -1 }; KS.forEach((k) => per[k][i].forEach((w) => { if (w.ms > L.ms) L = { ...w, k }; })); o.clips[c] = { starts: v, median: med(v), waits: KS.reduce((x, k) => x + per[k][i].length, 0), longest: L }; });
  o.longest = CLIPS.map((c) => ({ clip: c, ...o.clips[c].longest })).reduce((x, y) => y.ms > x.ms ? y : x);
  o.openAtEnd = CLIPS.map((c, i) => ({ clip: c, starts: KS.filter((k) => per[k][i].some((w) => w.to === "end")).length })).filter((x) => x.starts);
  fresh[`${a}.${s}`] = o;
}
out.fresh = fresh;
out.gaps = gaps; out.problems = problems;
const conds = { 1: out.c1.holds, 2: out.c2.holds, 3: out.c3.holds, 4: out.c4.holds, 5: out.c5.holds, 6: out.c6.holds };
out.verdict = { gate: out.gate.holds, fCheck: f8.passS && f8.passZ !== false, conditions: conds, allHold: Object.values(conds).every(Boolean) };
fs.writeFileSync(path.join(R, "recount/recount.json"), JSON.stringify(out, (k, v) => (v === -Infinity ? "-Infinity" : v), 1));
console.log(JSON.stringify({ problems: problems.slice(0, 20), n: problems.length, gate: [out.gate.total, CLIPS.map((c) => g0[c].moments)], verdict: out.verdict, byEye: out.byEye, gaps }, null, 1));
