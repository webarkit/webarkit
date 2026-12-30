// Independent recount: pure functions, written from dati/definizioni.md only.
export const lnGamma = (x) => {
    // Lanczos, g = 7, n = 9
    const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
    x -= 1;
    let a = c[0];
    for (let i = 1; i < 9; i++) a += c[i] / (x + i);
    const t = x + 7.5;
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
};
// Regularized incomplete beta I_x(a,b), Lentz's continued fraction
export const incBeta = (x, a, b) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    if (x > (a + 1) / (a + b + 2)) return 1 - incBeta(1 - x, b, a);
    const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x)) / a;
    const tiny = 1e-300;
    let C = 1, Dd = 1 - ((a + b) * x) / (a + 1);
    if (Math.abs(Dd) < tiny) Dd = tiny;
    Dd = 1 / Dd;
    let h = Dd;
    for (let m = 1; m < 1000; m++) {
        for (const n of [
            (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)),
            (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)),
        ]) {
            Dd = 1 + n * Dd; if (Math.abs(Dd) < tiny) Dd = tiny;
            C = 1 + n / C; if (Math.abs(C) < tiny) C = tiny;
            Dd = 1 / Dd;
            h *= Dd * C;
        }
        if (Math.abs(Dd * C - 1) < 1e-16) break;
    }
    return front * h;
};
export const tCdf = (t, nu) => { const p = 0.5 * incBeta(nu / (nu + t * t), nu / 2, 0.5); return t >= 0 ? 1 - p : p; };
export const tQuantile = (p, nu) => {
    let lo = 0, hi = 1000;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (tCdf(m, nu) < p) lo = m; else hi = m; }
    return (lo + hi) / 2;
};

/** Cut a run's frames into loops at each step back of the media time. loops[0] is the warm-up. */
export const cutLoops = (frames) => {
    const loops = [[]];
    frames.forEach((f, i) => {
        if (i > 0 && f.mediaTimeSeconds < frames[i - 1].mediaTimeSeconds) loops.push([]);
        loops.at(-1).push(f);
    });
    return loops;
};
export const isTrack = (f) => f.state === "TRACK";
export const hasPose = (f) => f.H !== null;
export const delivery = (f) => f.timestampMs + f.timings.total;

/** The first clip time at which the last frame each run has shown, in this loop, is TRACK. */
export const commonStart = (a, b) => {
    let i = -1, j = -1;
    while (i + 1 < a.length || j + 1 < b.length) {
        const ta = i + 1 < a.length ? a[i + 1].mediaTimeSeconds : Infinity;
        const tb = j + 1 < b.length ? b[j + 1].mediaTimeSeconds : Infinity;
        const t = Math.min(ta, tb);
        if (ta === t) i++;
        if (tb === t) j++;
        if (i >= 0 && j >= 0 && isTrack(a[i]) && isTrack(b[j])) return { t, a: i, b: j };
    }
    return null;
};

/** One loop of one run, read from its start frame on. */
export const readLoop = (frames) => {
    let interruptions = 0, waitMs = 0, track = 0, open = null, waits = 0, openAtEnd = 0, prevPose = -1;
    frames.forEach((f, i) => {
        if (isTrack(f)) track++;
        if (i > 0 && isTrack(frames[i - 1]) && !isTrack(f)) interruptions++;
        if (hasPose(f)) {
            if (prevPose >= 0 && !(prevPose === i - 1 && isTrack(f))) { waitMs += delivery(f) - open; waits++; }
            prevPose = i; open = delivery(f);
        }
    });
    if (prevPose >= 0 && prevPose < frames.length - 1) { waitMs += frames.at(-1).timestampMs - open; waits++; openAtEnd = 1; }
    return { frames: frames.length, track, interruptions, waitMs, waits, openAtEnd };
};

/** The three figures of the two runs of a pair. */
export const readPair = (framesA, framesB, durationS, counted = [1, 2, 3, 4]) => {
    const A = cutLoops(framesA), B = cutLoops(framesB);
    const loops = counted.map((k) => ({ k, start: commonStart(A[k], B[k]) }));
    const good = loops.filter((l) => l.start);
    const minutes = (good.length * durationS) / 60;
    const side = (L, key) => {
        const per = good.map((l) => ({ k: l.k, startT: l.start.t, startIndex: l.start[key], ...readLoop(L[l.k].slice(l.start[key])) }));
        const sum = (n) => per.reduce((s, x) => s + x[n], 0);
        return {
            interruptionsPerMin: sum("interruptions") / minutes,
            waitSPerMin: sum("waitMs") / 1000 / minutes,
            trackPct: (100 * sum("track")) / sum("frames"),
            totals: { interruptions: sum("interruptions"), waitMs: sum("waitMs"), track: sum("track"), frames: sum("frames"), minutes },
            perLoop: per,
        };
    };
    return { loops, minutes, a: side(A, "a"), b: side(B, "b") };
};

export const apply = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w, w]; };
/** RMS distance over the centres of the 8x8 grid which the judge's H puts inside the image. */
export const poseDistance = (H, Hj, W, Ht, w, h, inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h, off = 0) => {
    let s = 0, n = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const X = ((c + 0.5) * W) / 8 + off, Y = ((r + 0.5) * Ht) / 8 + off;
        const [jx, jy, jw] = apply(Hj, X, Y);
        if (!(jw > 0) || !inside(jx, jy)) continue;
        const [x, y] = apply(H, X, Y);
        s += (x - jx) ** 2 + (y - jy) ** 2; n++;
    }
    return { d: n ? Math.sqrt(s / n) : NaN, n };
};

export const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
export const sd = (v) => { const m = mean(v); return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)); };
export const clipStat = (off, on) => {
    const d = on.map((x, i) => x - off[i]); const m = mean(d), s = sd(d); const half = (tQuantile(0.975, 7) * s) / Math.sqrt(8);
    return { off: mean(off), on: mean(on), m, s, lo: m - half, hi: m + half, d };
};
export const pooled = (stats) => {
    const v = stats.map((c) => c.s ** 2), sv = v.reduce((a, b) => a + b, 0);
    const D = mean(stats.map((c) => c.m)), SE = Math.sqrt(sv / 8) / 3;
    const nu = (7 * sv ** 2) / v.reduce((a, b) => a + b * b, 0);
    const t = sv > 0 ? tQuantile(0.975, nu) : 0; const half = sv > 0 ? t * SE : 0;
    const off = mean(stats.map((c) => c.off));
    return { D, SE, nu, t, lo: D - half, hi: D + half, off, on: mean(stats.map((c) => c.on)), pctOfOff: (100 * D) / off };
};
