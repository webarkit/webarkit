import fs from "node:fs";
import * as R from "./regola.mjs";
export const HERE = "D:/kalwalt-github/webarkit/_reports/2026-12-28-321-session/riconteggio/";
const E = "D:/kalwalt-github/m18-sessione-copia/handfar/counted/";
const T = JSON.parse(fs.readFileSync(HERE + "dati/2026-12-27-321-session-table.json", "utf8"));
const J = JSON.parse(fs.readFileSync(HERE + "dati/2026-12-27-321-judge.json", "utf8"));
export const CLIPS = ["table", "wall", "handfar"], FIG = ["interruptionsPerMin", "waitSPerMin", "trackPct"];
export const table = T, judge = J;
export const load = () => T.counted.map((r) => ({ ...r, e: JSON.parse(fs.readFileSync(E + r.exportName + ".json", "utf8")) }));

export const compute = (runs, opts = {}) => {
    const find = (c, p, a) => { const m = runs.filter((r) => r.clip === c && r.pair === p && r.arm === a); if (m.length !== 1) throw new Error(`pair ${c} ${p} ${a}: ${m.length}`); return m[0]; };
    const perRun = [], noStart = [], starts = new Map(), far = [];
    for (const c of CLIPS) for (let p = 1; p <= 8; p++) {
        const off = find(c, p, "off"), on = find(c, p, "on");
        const r = R.readPair(off.e.frames, on.e.frames, T.clips[c].durationS);
        for (const l of r.loops) if (!l.start) noStart.push({ clip: c, pair: p, loop: l.k });
        for (const [run, side, key] of [[off, r.a, "a"], [on, r.b, "b"]]) {
            starts.set(run.run, Object.fromEntries(r.loops.map((l) => [l.k, l.start ? l.start[key] : null])));
            perRun.push({ run: run.run, clip: c, pair: p, arm: run.arm, ...side });
        }
        const [first, second] = off.run < on.run ? [off, on] : [on, off];
        const gapMin = (Date.parse(second.e.run.startedAtIso) - Date.parse(first.e.run.endedAtIso)) / 60000;
        const startToStart = (Date.parse(second.e.run.startedAtIso) - Date.parse(first.e.run.startedAtIso)) / 60000;
        far.push({ clip: c, pair: p, gapMin, startToStart });
    }
    perRun.sort((a, b) => a.run - b.run);
    const get = (c, a, f) => perRun.filter((r) => r.clip === c && r.arm === a).sort((x, y) => x.pair - y.pair).map((r) => r[f]);
    const clips = {}, all = {};
    for (const f of FIG) { clips[f] = {}; for (const c of CLIPS) clips[f][c] = R.clipStat(get(c, "off", f), get(c, "on", f)); all[f] = R.pooled(CLIPS.map((c) => clips[f][c])); }

    // the judge
    const poses = {}, tries = {}, keptList = [];
    for (const c of CLIPS) { poses[c] = {}; for (const a of ["off", "on"]) poses[c][a] = { all: 0, allWrong: 0, fromStart: 0, fromStartWrong: 0, detect: 0, detectWrong: 0, track: 0, trackWrong: 0, dists: [] }; tries[c] = { run: 0, kept: 0, runAllLoops: 0, keptAllLoops: 0, runFromStart: 0, keptFromStart: 0 }; }
    let noCentre = 0;
    for (const r of runs) {
        const c = r.clip, jm = new Map(J.clips[c].frames.map((f) => [f.t, f])), loops = R.cutLoops(r.e.frames), { width: w, height: h } = r.e.processingResolution;
        const { widthPx: W, heightPx: Ht } = r.e.target, st = starts.get(r.run);
        loops.forEach((L, k) => L.forEach((f, i) => {
            const counted = k >= 1 && k <= 4;
            if (f.secondTry) { tries[c].runAllLoops++; if (f.secondTry.kept) tries[c].keptAllLoops++; }
            if (!counted) return;
            const after = st[k] !== null && i >= st[k];
            if (f.secondTry) { tries[c].run++; if (f.secondTry.kept) tries[c].kept++; if (after) { tries[c].runFromStart++; if (f.secondTry.kept) tries[c].keptFromStart++; } }
            if (!R.hasPose(f)) return;
            const j = jm.get(f.mediaTimeSeconds); if (!j) throw new Error("no judge");
            const inside = opts.inside ? opts.inside(w, h) : undefined;
            const { d, n } = R.poseDistance(f.H, j.H, W, Ht, w, h, inside, opts.off ?? 0); if (!n) noCentre++;
            const wrong = d >= 5, P = poses[c][r.arm];
            P.all++; if (wrong) P.allWrong++; P.dists.push(d);
            const s = R.isTrack(f) ? "track" : "detect"; P[s]++; if (wrong) P[s + "Wrong"]++;
            if (after) { P.fromStart++; if (wrong) P.fromStartWrong++; }
            if (f.secondTry?.kept) keptList.push({ clip: c, run: r.run, loop: k, index: i, t: f.mediaTimeSeconds, d, n, judgeInliers: j.inliers, wrong, after, trackedPatches: f.tracking.inliers });
        }));
    }
    const r5 = {}; const distinct = new Map();
    for (const k of keptList) { const key = k.clip + "@" + k.t; const o = distinct.get(key) ?? { clip: k.clip, t: k.t, kept: 0, wrong: false, maxD: 0 }; o.kept++; o.wrong ||= k.wrong; o.maxD = Math.max(o.maxD, k.d); distinct.set(key, o); }
    for (const c of [...CLIPS, "all"]) { const v = [...distinct.values()].filter((o) => c === "all" || o.clip === c); const wr = v.filter((o) => o.wrong).length; r5[c] = { distinct: v.length, wrong: wr, sharePct: v.length ? (100 * wr) / v.length : 0 }; }

    const I = all.interruptionsPerMin, Wt = all.waitSPerMin, Tk = all.trackPct;
    const rule = {
        R1: I.off > 0 && I.D <= -0.15 * I.off && I.hi < 0,
        R2: Wt.hi < 0,
        R3: Tk.D >= 0,
        R4: CLIPS.every((c) => !(clips.waitSPerMin[c].lo > 0)),
        R5: r5.all.distinct === 0 || (r5.all.distinct < 20 ? r5.all.wrong === 0 : r5.all.wrong / r5.all.distinct <= 0.05),
    };
    const without = Object.values(rule).every(Boolean) ? "on by default" : !rule.R5 || Wt.lo > 0 ? "removed" : "kept, off";
    const outcome = noStart.length ? "none" : without;
    return { perRun, clips, all, poses, tries, r5, keptList, distinct: [...distinct.values()], rule, outcome, outcomeWithoutNoStart: without, noStart, noCentre, pairsMoreThanTenMinutes: far.filter((x) => x.startToStart > 10), maxPairStartToStart: Math.max(...far.map((x) => x.startToStart)), maxPairGap: Math.max(...far.map((x) => x.gapMin)) };
};
