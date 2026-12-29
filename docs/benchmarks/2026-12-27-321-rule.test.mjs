/*
 *  2026-12-27-321-rule.test.mjs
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
 * M18's rule (#321), on constructed pairs: `npm run test:benchmarks`. Each clause is exercised on
 * both sides of its bound, and each case the registration names (a missing pair, an off arm with no
 * interruption, no spread, no second try to judge) has its stated outcome.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIPS, OUTCOMES, PAIRS, readRule, reading, tQuantile } from "./2026-12-27-321-rule.mjs";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what ?? ""} ${a}, not ${b} within ${tol}`);

/** Eight pairs with off at `off` and differences `ds`, or eight times the same one. */
const pairs = (off, ds) => (Array.isArray(ds) ? ds : Array(PAIRS).fill(ds)).map((d) => ({ off, on: off + d }));
/** Differences of mean `m` whose sample standard deviation is `s`: four at each side. */
const spread = (m, s) => Array.from({ length: PAIRS }, (_, i) => m + (i % 2 ? 1 : -1) * s * Math.sqrt((PAIRS - 1) / PAIRS));
const every = (f) => Object.fromEntries(CLIPS.map((c) => [c, f(c)]));
/** A session on which every clause holds. */
const session = (change = {}) => ({
    interruptions: every(() => pairs(20, spread(-6, 2))),
    wait: every(() => pairs(12, spread(-2, 1))),
    share: every(() => pairs(70, spread(2, 1))),
    tries: { judged: 40, wrong: 0 },
    ...change,
});

test("tQuantile is the table's t(0.975; ν), whole and fractional ν", () => {
    // The table's values, to its four decimals.
    for (const [nu, t] of [[1, 12.7062], [2, 4.3027], [7, 2.3646], [10, 2.2281], [14, 2.1448], [21, 2.0796], [120, 1.9799]]) near(tQuantile(0.975, nu), t, 5e-5, `ν ${nu}`);
    near(tQuantile(0.8, 7), 0.896, 5e-4, "0.8 at 7");
    const half = tQuantile(0.975, 10.5);
    assert.ok(half < tQuantile(0.975, 10) && half > tQuantile(0.975, 11), "10.5 lies between 10 and 11");
    near(tQuantile(0.025, 7), -tQuantile(0.975, 7), 1e-9, "symmetric");
    assert.throws(() => tQuantile(0.975, 0), RangeError);
    assert.throws(() => tQuantile(1, 7), RangeError);
});

test("reading: the clips weigh the same, the spread is each clip's own, and ν is Welch and Satterthwaite's", () => {
    const [a, b, c] = CLIPS;
    const r = reading({ [a]: pairs(10, spread(-3, 1)), [b]: pairs(100, spread(-6, 2)), [c]: pairs(20, spread(0, 3)) });
    near(r.mean, -3, 1e-12, "the mean of -3, -6 and 0");
    near(r.clips[b].sd, 2, 1e-12, "s of b");
    near(r.se, Math.sqrt((1 + 4 + 9) / 8) / 3, 1e-12, "SE");
    near(r.nu, (7 * 14 ** 2) / (1 + 16 + 81), 1e-9, "ν");
    near(r.lo, -3 - tQuantile(0.975, 14) * r.se, 1e-9, "lo");
    near(r.hi, -3 + tQuantile(0.975, 14) * r.se, 1e-9, "hi");
    near(r.clips[a].lo, -3 - (tQuantile(0.975, 7) * 1) / Math.sqrt(8), 1e-9, "a clip's own interval is on 7");
    near(r.off, 130 / 3, 1e-12, "the off arm: the mean of the clips' means");
    near(r.relative, -3 / (130 / 3), 1e-12, "the change over the off arm's");
});

test("reading: ν is 21 with equal spreads and 7 when one clip has them all", () => {
    near(reading(every(() => pairs(1, spread(0, 2)))).nu, 21, 1e-9);
    const [a, ...rest] = CLIPS;
    near(reading({ [a]: pairs(1, spread(0, 2)), ...Object.fromEntries(rest.map((c) => [c, pairs(1, 0)])) }).nu, 7, 1e-9);
});

test("reading: no spread anywhere is an interval of no width, not NaN", () => {
    const r = reading(every(() => pairs(5, -1)));
    assert.deepEqual([r.se, r.lo, r.hi], [0, -1, -1]);
    const zero = reading(every(() => pairs(5, 0)));
    assert.deepEqual([zero.lo, zero.hi], [0, 0]);
});

test("reading refuses a clip missing, a pair missing and a figure that is not a number", () => {
    const [a] = CLIPS;
    const whole = every(() => pairs(1, 0));
    assert.throws(() => reading({ ...whole, [a]: undefined }), /no pairs of/);
    assert.throws(() => reading({ ...whole, [a]: pairs(1, 0).slice(1) }), /7 pairs, not 8/);
    assert.throws(() => reading({ ...whole, [a]: [{ off: 1, on: NaN }, ...pairs(1, 0).slice(1)] }), /not a finite number/);
    assert.throws(() => reading({ ...whole, other: pairs(1, 0) }), /other/);
});

test("every clause holds: on by default", () => {
    const r = readRule(session());
    assert.deepEqual(r.clauses, { R1: true, R2: true, R3: true, R4: true, R5: true });
    assert.equal(r.outcome, OUTCOMES.on);
});

test("R1 asks for 15% of the off arm's and an interval below 0", () => {
    const at = (ds, off = 20) => readRule(session({ interruptions: every(() => pairs(off, ds)) }));
    assert.equal(at(spread(-3.001, 1)).clauses.R1, true, "15.005% down");
    assert.equal(at(spread(-2.99, 1)).clauses.R1, false, "14.95% down, the interval below 0");
    assert.ok(at(spread(-2.99, 1)).interruptions.hi < 0);
    assert.equal(at(spread(-3.5, 9)).clauses.R1, false, "17.5% down, the interval across 0");
    assert.equal(at(spread(-3.5, 9)).outcome, OUTCOMES.off);
    assert.equal(at(0, 0).clauses.R1, false, "an off arm with no interruption cannot lose any");
});

test("R1 at exactly 15% holds: the bound is 'at least'", () => {
    assert.equal(readRule(session({ interruptions: every(() => pairs(20, -3)) })).clauses.R1, true);
});

test("R2 asks for the wait's interval below 0; wholly above it, the option is removed", () => {
    const at = (ds) => readRule(session({ wait: every(() => pairs(12, ds)) }));
    assert.equal(at(spread(-1, 5)).clauses.R2, false);
    assert.equal(at(spread(-1, 5)).outcome, OUTCOMES.off);
    assert.equal(at(0).clauses.R2, false, "an interval that is only 0 is not below it");
    assert.equal(at(0).outcome, OUTCOMES.off);
    const up = at(spread(2, 1));
    assert.ok(up.wait.lo > 0);
    assert.equal(up.outcome, OUTCOMES.removed);
});

test("R3 holds at a mean of 0 and not below it", () => {
    assert.equal(readRule(session({ share: every(() => pairs(70, 0)) })).clauses.R3, true);
    const r = readRule(session({ share: every(() => pairs(70, -0.01)) }));
    assert.equal(r.clauses.R3, false);
    assert.equal(r.outcome, OUTCOMES.off);
});

test("R4 fails on one clip whose own interval of the wait is above 0, whatever the others do", () => {
    const [a, ...rest] = CLIPS;
    const wait = { [a]: pairs(12, spread(1, 0.5)), ...Object.fromEntries(rest.map((c) => [c, pairs(12, spread(-4, 1))])) };
    const r = readRule(session({ wait }));
    assert.equal(r.clauses.R2, true);
    assert.equal(r.clauses.R4, false);
    assert.deepEqual(r.worseClips, [a]);
    assert.equal(r.outcome, OUTCOMES.off);
});

test("R5: at most 5% of twenty or more, none of fewer, and nothing to judge holds and is said", () => {
    const at = (judged, wrong) => readRule(session({ tries: { judged, wrong } }));
    assert.equal(at(20, 1).clauses.R5, true);
    assert.equal(at(20, 2).clauses.R5, false);
    assert.equal(at(40, 2).clauses.R5, true);
    assert.equal(at(40, 3).clauses.R5, false);
    assert.equal(at(19, 0).clauses.R5, true);
    assert.equal(at(19, 1).clauses.R5, false);
    assert.equal(at(19, 1).outcome, OUTCOMES.removed, "R5 failing removes it, though every other clause holds");
    assert.equal(at(0, 0).clauses.R5, true);
    assert.equal(at(0, 0).nothingToJudge, true);
    assert.throws(() => at(3, 4), /more wrong/);
});

test("a loop in which the two runs never track at one time: no outcome, whatever the clauses say", () => {
    assert.equal(readRule(session({ apart: 0 })).outcome, OUTCOMES.on);
    const r = readRule(session({ apart: 1 }));
    assert.deepEqual([r.outcome, r.would], [null, OUTCOMES.on]);
    assert.equal(readRule(session({ apart: 1, tries: { judged: 40, wrong: 40 } })).outcome, null);
});

test("another design can be read, for the error test on M9's exports: two clips, four pairs", () => {
    const design = { clips: ["table", "wall"], pairs: 4 };
    const p = (off, ds) => ds.map((d) => ({ off, on: off + d }));
    const r = reading({ table: p(10, [-1, -2, -3, -4]), wall: p(20, [-6, -6, -8, -8]) }, design);
    near(r.mean, (-2.5 - 7) / 2, 1e-12);
    const v = [5 / 3, 4 / 3];
    near(r.se, Math.sqrt((v[0] + v[1]) / 4) / 2, 1e-12);
    near(r.nu, (3 * 9) / (v[0] ** 2 + v[1] ** 2), 1e-9);
    near(r.clips.table.hi, -2.5 + tQuantile(0.975, 3) * Math.sqrt(v[0] / 4), 1e-9);
    assert.throws(() => reading({ table: p(1, [0, 0, 0, 0]), wall: p(1, [0]) }, design), /1 pairs, not 4/);
});
