/** The rule of 00-fissato.md as functions of the saved rows. No file is read here; selftest.mjs tests them on constructed rows. */
import { SCHEDULES, median } from "./common.mjs";
export const STARTS = [0, 1, 2, 3, 4, 5, 6, 7];
export const WRONG_PX = 5;
const us = (t) => Math.round(t * 1e6);

const grid = Array.from({ length: 64 }, (_, k) => [(((k % 8) + 0.5) / 8) * 512 - 0.5, ((Math.floor(k / 8) + 0.5) / 8) * 640 - 0.5]);
const project = (H, x, y) => {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w, w];
};
/** The in-view error of a pose H against an estimate M: RMS over the grid centres M puts inside the frame, px of the processed frame. Null when M puts none there. */
export function inView(H, M, pw, ph) {
    let s = 0;
    let n = 0;
    for (const [x, y] of grid) {
        const q = project(M, x, y);
        if (!(q[2] > 0 && q[0] > -0.5 && q[0] < pw - 0.5 && q[1] > -0.5 && q[1] < ph - 0.5)) continue;
        const p = project(H, x, y);
        s += (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
        n++;
    }
    return n ? Math.sqrt(s / n) : null;
}
/** The interruptions of one run: its processed frames that are not TRACK right after one that is. */
export const interruptions = (R) => R.filter((r, i) => i > 0 && r.state !== "TRACK" && R[i - 1].state === "TRACK");
/** Moments of one clip: the times of every start's interruptions, sorted; a gap of 0.5 s or more opens a new one. */
export function moments(times) {
    const t = times.map(us).sort((a, b) => a - b);
    const out = [];
    for (const x of t) {
        const m = out[out.length - 1];
        if (m && x - m.last < 500000) { m.last = x; m.n++; }
        else out.push({ first: x, last: x, n: 1 });
    }
    return out.map((m) => ({ from: m.first / 1e6, to: m.last / 1e6, interruptions: m.n }));
}
/** The time without a fresh pose of one run, seconds: every wait between the delivery of two poses (TRACK or DETECT) in a row that is not a TRACK frame right after a frame with a pose; a wait still open at the end goes to the clip's last frame. */
export function waits(R, sched, lastTime) {
    const { stepMs, acquireMs, detectMs } = SCHEDULES[sched];
    const done = (r) => r.media + (acquireMs + (r.step ? stepMs : 0) + r.charged * stepMs + (r.state === "TRACK" ? 0 : detectMs)) / 1000;
    const out = [];
    let a = null;
    R.forEach((r, i) => {
        if (r.state === "LOST") return;
        if (a !== null && !(r.state === "TRACK" && a === i - 1)) out.push({ frame: R[a + 1].frame, s: done(r) - done(R[a]) });
        a = i;
    });
    if (a !== null && a < R.length - 1) out.push({ frame: R[a + 1].frame, s: Math.max(0, lastTime - done(R[a])) });
    return out;
}

/**
 * The six conditions. `runs[clip][sched][arm][k]` is `{ rows, seconds }`, `seconds` the clip time of the run;
 * `judge(clip, frame, H)` is "wrong", "right" or "unjudged".
 */
export function conditions(runs, judge) {
    const clips = Object.keys(runs);
    const sum = (f) => clips.reduce((a, c) => a + f(c), 0);
    const cell = (c, p, a, k) => runs[c][p][a][k];
    const perMin = (p, a, k, cs = clips) => (60 * cs.reduce((t, c) => t + interruptions(cell(c, p, a, k).rows).length, 0)) / cs.reduce((t, c) => t + cell(c, p, a, k).seconds, 0);
    const paired = (p, cs) => STARTS.map((k) => ({ S: perMin(p, "S", k, cs), Z: perMin(p, "Z", k, cs) }));
    const drop = (x) => (x.S === 0 ? (x.Z === 0 ? 0 : -Infinity) : (x.S - x.Z) / x.S);
    const med = (P) => ({ change: median(P.map((x) => x.Z - x.S)), S: median(P.map((x) => x.S)), Z: median(P.map((x) => x.Z)) });
    const E = 1e-9;

    const T = paired("T");
    const perClip = Object.fromEntries(clips.map((c) => [c, med(paired("T", [c]))]));
    const falls = clips.filter((c) => perClip[c].change < -E).length;
    const rises = clips.filter((c) => perClip[c].change > E).length;
    const c1 = { less: median(T.map(drop)), fewer: median(T.map((x) => x.S - x.Z)), perStart: T, perClip, falls, rises };
    c1.ok = c1.less >= 0.3 - E && c1.fewer >= 1 - E && falls >= 2 && rises === 0;

    const share = (a, k) => sum((c) => cell(c, "T", a, k).rows.filter((r) => r.state === "TRACK").length) / sum((c) => cell(c, "T", a, k).rows.length);
    const shares = STARTS.map((k) => ({ S: share("S", k), Z: share("Z", k) }));
    const c2 = { shares, higher: shares.filter((x) => x.Z > x.S).length };
    c2.ok = c2.higher >= 7;

    const c3 = { ok: true };
    const c4 = { ok: true };
    const union = { judged: 0, wrong: 0 };
    for (const p of ["T", "F"]) {
        const tries = new Map();
        const steps = { S: { accepted: 0, wrong: 0, unjudged: 0, frames: new Set() }, Z: { accepted: 0, wrong: 0, unjudged: 0, frames: new Set() } };
        for (const c of clips)
            for (const k of STARTS)
                for (const a of ["S", "Z"])
                    for (const r of cell(c, p, a, k).rows) {
                        if (r.state !== "TRACK") continue;
                        const j = judge(c, r.frame, r.Ht);
                        const s = steps[a];
                        if (j === "unjudged") s.unjudged++;
                        else s.accepted++;
                        if (j === "wrong") { s.wrong++; s.frames.add(`${c} ${r.frame}`); }
                        if (!r.kept) continue;
                        const key = `${c} ${r.frame}`;
                        const was = tries.get(key);
                        tries.set(key, was === "wrong" || j === "wrong" ? "wrong" : j === "unjudged" ? "unjudged" : (was ?? "right"));
                    }
        const v = [...tries.values()];
        const judged = v.filter((x) => x !== "unjudged").length;
        const wrong = v.filter((x) => x === "wrong").length;
        c3[p] = { distinct: v.length, judged, wrong, wrongFrames: [...tries].filter(([, x]) => x === "wrong").map(([f]) => f), ok: judged >= 50 ? wrong * 50 <= judged : wrong === 0 };
        if (!c3[p].ok) c3.ok = false;
        union.judged += judged;
        union.wrong += wrong;
        const rate = (s) => (s.accepted ? (1000 * s.wrong) / s.accepted : 0);
        const out = (s) => ({ accepted: s.accepted, wrong: s.wrong, unjudged: s.unjudged, per1000: rate(s), frames: [...s.frames].sort() });
        c4[p] = { S: out(steps.S), Z: out(steps.Z), ok: rate(steps.Z) <= rate(steps.S) + 1 + E };
        if (!c4[p].ok) c4.ok = false;
    }

    const c5 = { perClip: {}, ok: true };
    for (const c of clips) {
        const per = STARTS.map((k) => { const R = cell(c, "T", "Z", k).rows; return (100 * R.filter((r) => r.ss !== null).length) / R.length; });
        const n = STARTS.reduce((t, k) => t + cell(c, "T", "Z", k).rows.filter((r) => r.ss !== null).length, 0);
        const d = STARTS.reduce((t, k) => t + cell(c, "T", "Z", k).rows.length, 0);
        c5.perClip[c] = { worst: Math.max(...per), pooled: (100 * n) / d };
        if (Math.max(...per) > 10 + E) c5.ok = false;
    }

    const F = paired("F");
    const c6 = { ...med(F), perStart: F };
    c6.ok = c6.change <= E;
    return { c1, c2, c3, c4, c5, c6, all: c1.ok && c2.ok && c3.ok && c4.ok && c5.ok && c6.ok };
}
/** The gate before Z runs: the distinct moments of S alone on T, clip by clip. */
export function gate(runs) {
    const per = {};
    for (const c of Object.keys(runs)) per[c] = moments(STARTS.flatMap((k) => interruptions(runs[c].T.S[k].rows).map((r) => r.media)));
    const total = Object.values(per).reduce((t, m) => t + m.length, 0);
    return { per, total, ok: total >= 15 };
}
/** The most frequent advance, in clip frames, after the rows `pick` chooses: `{ mode, histogram }`. */
export function advance(runsOfRows, pick) {
    const h = {};
    for (const R of runsOfRows)
        R.forEach((r, i) => {
            if (i + 1 < R.length && pick(r)) h[R[i + 1].frame - r.frame] = (h[R[i + 1].frame - r.frame] ?? 0) + 1;
        });
    const e = Object.entries(h).sort((a, b) => b[1] - a[1]);
    return { mode: e.length ? Number(e[0][0]) : null, histogram: h };
}
