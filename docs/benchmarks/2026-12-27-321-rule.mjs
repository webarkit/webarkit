/*
 *  2026-12-27-321-rule.mjs
 *  webarkit
 *
 *  This file is part of webarkit.
 *
 *  SPDX-License-Identifier: LGPL-3.0-or-later
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU Lesser General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU Lesser General Public License for more details.
 *
 *  You should have received a copy of the GNU Lesser General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 *
 *  Copyright 2026 WebARKit.
 *
 *  Author(s): Walter Perdan @kalwalt https://github.com/kalwalt
 *
 */


/**
 * M18's rule for the tablet session (#321), as docs/benchmarks/2026-12-27-321-registration.md
 * fixes it: pure functions of the pairs' figures. No file is read here.
 *
 * For each clip c, eight pairs of an off and an on run; d = on − off. m_c is the mean of the
 * clip's eight d and s_c their sample standard deviation (over 7).
 *
 *   D   = (m_1 + m_2 + m_3) / 3
 *   SE  = √((s_1² + s_2² + s_3²) / 8) / 3
 *   ν   = 7 · (Σ s_c²)² / Σ s_c⁴            (Welch and Satterthwaite; between 7 and 21)
 *   the 95% interval: D ± t(0.975; ν) · SE
 *
 * A clip's own interval is m_c ± t(0.975; 7) · s_c / √8.
 */

/** The session's clips, by the label the exports' names carry. */
export const CLIPS = Object.freeze(["table", "wall", "handfar"]);
/** Pairs per clip. */
export const PAIRS = 8;
/** The session's design. The error test reads the rule on another one, M9's two clips of four pairs. */
export const DESIGN = Object.freeze({ clips: CLIPS, pairs: PAIRS });
/** R1's least fall, as a share of the off arm's. */
export const R1_FALL = 0.15;
/** R5's most wrong, as a share of what is judged, and how many must be judged for a share to be read. */
export const R5_WRONG = 0.05;
export const R5_FEW = 20;
export const OUTCOMES = Object.freeze({
    on: "on by default",
    removed: "removed",
    off: "kept, off",
});
/** What float error may put between a figure and its bound; the figures are far coarser. */
const EPS = 1e-9;

const refuse = (why) => {
    throw new RangeError(why);
};
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

/** ln Γ(x), x > 0 (Lanczos, g = 7, nine terms: 15 digits). */
function lnGamma(x) {
    const G = [
        0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
        -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
        1.5056327351493116e-7,
    ];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
    const y = x - 1;
    const t = y + 7.5;
    let a = G[0];
    for (let i = 1; i < 9; i++) a += G[i] / (y + i);
    return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a);
}

/** The regularised incomplete beta function I_x(a, b), by Lentz's continued fraction. */
function incompleteBeta(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    if (x > (a + 1) / (a + b + 2)) return 1 - incompleteBeta(1 - x, b, a);
    const TINY = 1e-300;
    let c = 1;
    let d = 1 - ((a + b) * x) / (a + 1);
    d = 1 / (Math.abs(d) < TINY ? TINY : d);
    let h = d;
    for (let m = 1; m <= 500; m++) {
        for (const n of [
            (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)),
            (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)),
        ]) {
            d = 1 + n * d;
            d = 1 / (Math.abs(d) < TINY ? TINY : d);
            c = 1 + n / c;
            if (Math.abs(c) < TINY) c = TINY;
            h *= d * c;
        }
        if (Math.abs(d * c - 1) < 1e-15) break;
    }
    const front = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
    return (Math.exp(front) * h) / a;
}

/** P(T ≤ t) for Student's t on ν degrees of freedom, ν not necessarily whole. */
export function tCdf(t, nu) {
    const tail = incompleteBeta(nu / (nu + t * t), nu / 2, 0.5) / 2;
    return t > 0 ? 1 - tail : tail;
}

const known = new Map();
/** The quantile of Student's t: `tQuantile(0.975, 7)` is 2.3646. */
export function tQuantile(p, nu) {
    if (!(p > 0 && p < 1)) refuse(`p must be between 0 and 1, got ${p}`);
    if (!(nu > 0)) refuse(`ν must be positive, got ${nu}`);
    if (p < 0.5) return -tQuantile(1 - p, nu);
    const key = `${p} ${nu}`;
    if (!known.has(key)) {
        let [lo, hi] = [0, 1];
        while (tCdf(hi, nu) < p) hi *= 2;
        for (let i = 0; i < 100 && hi - lo > 1e-13 * hi; i++) {
            const mid = (lo + hi) / 2;
            if (tCdf(mid, nu) < p) lo = mid;
            else hi = mid;
        }
        if (known.size > 100000) known.clear();
        known.set(key, (lo + hi) / 2);
    }
    return known.get(key);
}

/** One clip's n pairs: the mean of on − off, its sample standard deviation, its own interval on n − 1. */
function clipReading(clip, pairs, n) {
    if (!Array.isArray(pairs)) refuse(`no pairs of ${clip}`);
    if (pairs.length !== n) refuse(`${clip}: ${pairs.length} pairs, not ${n}`);
    for (const p of pairs)
        for (const arm of ["off", "on"])
            if (!Number.isFinite(p[arm])) refuse(`${clip}: ${arm} ${p[arm]} is not a finite number`);
    const d = pairs.map((p) => p.on - p.off);
    const mean = sum(d) / n;
    const sd = Math.sqrt(sum(d.map((x) => (x - mean) ** 2)) / (n - 1));
    const half = (tQuantile(0.975, n - 1) * sd) / Math.sqrt(n);
    return { mean, sd, lo: mean - half, hi: mean + half, off: sum(pairs.map((p) => p.off)) / n, on: sum(pairs.map((p) => p.on)) / n, d };
}

/**
 * One figure over the three clips: `pairsByClip[clip]` is eight `{ off, on }`, in the session's
 * order. `mean` is D, `relative` D over the mean of the clips' off means (null when that is 0).
 */
export function reading(pairsByClip, { clips: labels, pairs: n } = DESIGN) {
    for (const c of Object.keys(pairsByClip)) if (!labels.includes(c)) refuse(`${c} is not one of the session's clips`);
    const clips = Object.fromEntries(labels.map((c) => [c, clipReading(c, pairsByClip[c], n)]));
    const all = Object.values(clips);
    const mean = sum(all.map((c) => c.mean)) / labels.length;
    const off = sum(all.map((c) => c.off)) / labels.length;
    const v = all.map((c) => c.sd ** 2);
    const se = Math.sqrt(sum(v) / n) / labels.length;
    // With no spread anywhere the interval has no width, whatever ν is.
    const nu = se === 0 ? (n - 1) * labels.length : ((n - 1) * sum(v) ** 2) / sum(v.map((x) => x ** 2));
    const half = se === 0 ? 0 : tQuantile(0.975, nu) * se;
    return { mean, se, nu, lo: mean - half, hi: mean + half, off, relative: off === 0 ? null : mean / off, clips };
}

/**
 * The rule. `interruptions` (per minute of clip time), `wait` (seconds per minute of clip time) and
 * `share` (the `TRACK` share, %) are each `{ clip: [{ off, on }, × 8] }`; `tries` counts the distinct
 * clip frames on which a second try was kept and that can be judged, and the wrong ones among them.
 * `apart` counts the loops in which the two runs of a pair never track at one time. They are in no
 * figure, which would hide an arm that fails to lock: with any there is no outcome, and `would` is
 * what it would have been.
 */
export function readRule({ interruptions, wait, share, tries, apart = 0 }, design = DESIGN) {
    const { judged, wrong } = tries;
    if (wrong > judged) refuse(`${wrong} wrong of ${judged} judged: more wrong than judged`);
    const I = reading(interruptions, design);
    const W = reading(wait, design);
    const S = reading(share, design);
    const worseClips = design.clips.filter((c) => W.clips[c].lo > 0);
    const clauses = {
        R1: I.relative !== null && I.relative <= -R1_FALL + EPS && I.hi < 0,
        R2: W.hi < 0,
        R3: S.mean >= -EPS,
        R4: worseClips.length === 0,
        R5: judged >= R5_FEW ? wrong <= R5_WRONG * judged + EPS : wrong === 0,
    };
    const would = Object.values(clauses).every(Boolean)
        ? OUTCOMES.on
        : !clauses.R5 || W.lo > 0
          ? OUTCOMES.removed
          : OUTCOMES.off;
    return { clauses, outcome: apart > 0 ? null : would, would, worseClips, nothingToJudge: judged === 0, interruptions: I, wait: W, share: S, tries };
}
