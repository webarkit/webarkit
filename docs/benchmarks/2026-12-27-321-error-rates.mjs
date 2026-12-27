/*
 *  2026-12-27-321-error-rates.mjs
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
 * How often M18's rule (#321) errs, on M9's sixteen table and wall exports, which are all "off":
 *
 *     node docs/benchmarks/2026-12-27-321-error-rates.mjs > docs/benchmarks/2026-12-27-321-error-rates.txt
 *
 * 1. By chance: pairs of neighbouring runs with one half called "on".
 * 2. With the desktop paces' effects (#319) added to the runs called "on".
 * 3. The smallest effect on R1 and on R2 that the session sees four times in five.
 * 4. With a lock carried across every wrap in one arm alone, and nothing else changed.
 *
 * A pair's figures are read from the two runs together, as the rule reads them, so each couple of
 * M9's runs that can stand for a pair is read as one.
 *
 * M9 has two clips of eight runs, so four pairs each; the session has three clips of eight pairs.
 * Each question is therefore asked twice: on M9's own pairs, every assignment, and on sessions of
 * the registered size, drawn with a fixed seed from the differences between M9's neighbouring runs.
 * R5 is taken as held throughout: M9's runs have no second try.
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { counted, figures, loops, pairFigures } from "./2026-12-27-321-readings.mjs";
import { CLIPS, OUTCOMES, readRule } from "./2026-12-27-321-rule.mjs";

const FIGURES = ["interruptions", "wait", "share"];
/** The registered order inside the eight pairs: whether the off run comes first. */
export const OFF_FIRST = [true, false, false, true, true, false, false, true];
const TRIES = { judged: 0, wrong: 0 };
const SEED = 321;
const SESSIONS = 20000;

/**
 * The desktop paces' effects, on − off, the mean of the eight starts, from #319's saved rows with
 * its own functions: `pinball-bench-table` and `pinball-bench` from the trial, `hand-far` whole from
 * the second check. Each start's off and on pass are read from their common start, as a pair is. The
 * interruptions and the wait are, to the third decimal, those of the passes read whole. T is the
 * slower pace, F the faster.
 */
export const EFFECTS = {
    T: {
        table: { interruptions: -9.424, wait: -1.754, share: 1.748 },
        wall: { interruptions: -22.276, wait: -6.056, share: 10.63 },
        handfar: { interruptions: -6.651, wait: -0.778, share: 1.308 },
    },
    F: {
        table: { interruptions: 0, wait: 0, share: 0 },
        wall: { interruptions: -0.631, wait: -1.522, share: 1.997 },
        handfar: { interruptions: -0.376, wait: -0.41, share: 0.312 },
    },
};
const NONE = Object.fromEntries(CLIPS.map((c) => [c, { interruptions: 0, wait: 0, share: 0 }]));
const scaled = (effects, by) => Object.fromEntries(Object.entries(effects).map(([c, e]) => [c, Object.fromEntries(Object.entries(e).map(([k, x]) => [k, by * x]))]));

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs) => Math.sqrt(xs.reduce((a, x) => a + (x - mean(xs)) ** 2, 0) / (xs.length - 1));

/** mulberry32. */
function random(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** M9's exports in the order they were made: table 17 to 24, wall 25 to 32. */
export function m9Exports() {
    const read = (label, from) => Array.from({ length: 8 }, (_, i) => JSON.parse(readFileSync(new URL(`2026-11-12-tab9-m9-${label}-${from + i}.json`, import.meta.url), "utf8")));
    return { table: read("table", 17), wall: read("wall", 25) };
}

/**
 * The seven couples of neighbouring runs of each clip, each read as a pair both ways: `[i].first` with
 * the earlier run off, `[i].second` with the later one off. `changed` is made to the run called `arm`.
 * `alone` reads each run from its own first detection instead, which is not the rule's reading.
 */
export function m9Couples(exports, { changed = (e) => e, arm = "on", alone = false } = {}) {
    const [of, read] = alone ? [figures, (off, on) => ({ off, on })] : [counted, pairFigures];
    return Object.fromEntries(
        Object.entries(exports).map(([c, es]) => {
            const [asIs, other] = [es.map(of), es.map((e) => of(changed(e)))];
            const [off, on] = arm === "on" ? [asIs, other] : [other, asIs];
            return [c, es.slice(1).map((_, i) => ({ first: read(off[i], on[i + 1]), second: read(off[i + 1], on[i]) }))];
        }),
    );
}

/** Each run beside itself with a lock carried across its wraps: the most that any of the three figures differs by. */
export function besideItself(exports, how, alone) {
    const read = alone ? (a, b) => ({ off: figures(a), on: figures(b) }) : (a, b) => pairFigures(counted(a), counted(b));
    const d = Object.values(exports).flatMap((es) => es.map((e) => read(e, carried(e, how))));
    return Object.fromEntries(FIGURES.map((k) => [k, Math.max(...d.map((p) => Math.abs(p.on[k] - p.off[k])))]));
}

/**
 * The run with a lock carried across the wrap into each counted loop: held until the loop's own first
 * TRACK ("held"), or lost on the frame after the wrap ("lost"). Nothing after it changes.
 */
export function carried(e, how) {
    const c = structuredClone(e);
    for (const l of loops(e)) {
        const until = how === "held" ? l.findIndex((f) => f.state === "TRACK") : 1;
        for (const { index } of l.slice(0, until)) Object.assign(c.frames[index], { state: "TRACK", ok: true });
    }
    return c;
}

/** One pair's figures, the effect added to the on run: a rate does not go below 0, nor a share above 100. */
const pairOf = ({ off, on }, effect) =>
    Object.fromEntries(FIGURES.map((k) => [k, { off: off[k], on: Math.min(k === "share" ? 100 : Infinity, Math.max(0, on[k] + effect[k])) }]));
/** `{ clip: [pair, …] }` as `readRule` takes it. */
const forRule = (byClip) => ({
    ...Object.fromEntries(FIGURES.map((k) => [k, Object.fromEntries(Object.entries(byClip).map(([c, ps]) => [c, ps.map((p) => p[k])]))])),
    tries: TRIES,
});

function tally(results) {
    const n = results.length;
    const pct = (f) => (100 * results.filter(f).length) / n;
    return {
        n,
        on: pct((r) => r.outcome === OUTCOMES.on),
        removed: pct((r) => r.outcome === OUTCOMES.removed),
        ...Object.fromEntries(["R1", "R2", "R3", "R4"].map((c) => [c, pct((r) => r.clauses[c])])),
    };
}

/** M9's own pairs, 17-18, 19-20 and so on: every way of calling one run of each pair "on". */
export function everyAssignment(couples, effects, { balanced }) {
    const design = { clips: ["table", "wall"], pairs: 4 };
    const results = [];
    const bits = (m) => [0, 1, 2, 3].map((i) => (m >> i) & 1);
    const ways = Array.from({ length: 16 }, (_, m) => bits(m)).filter((b) => !balanced || b.reduce((x, y) => x + y) === 2);
    for (const a of ways)
        for (const b of ways) {
            const of = (c, w) => w.map((onFirst, i) => pairOf(couples[c][2 * i][onFirst ? "second" : "first"], effects[c]));
            results.push(readRule(forRule({ table: of("table", a), wall: of("wall", b) }), design));
        }
    return tally(results);
}

/**
 * Sessions of the registered size: each pair is two neighbouring runs of M9 in the order they were
 * made, drawn with replacement, and the registered order says which one is "on". `third` is the clip
 * whose runs stand for the new one. `spread` widens each pair's difference around its clip's mean.
 */
export function sessions(couples, effects, { third, spread = 1, n = SESSIONS, seed = SEED }) {
    const rnd = random(seed);
    const source = { table: couples.table, wall: couples.wall, handfar: couples[third] };
    const centre = Object.fromEntries(CLIPS.map((c) => [c, Object.fromEntries(["first", "second"].map((way) => [way, Object.fromEntries(FIGURES.map((k) => [k, mean(source[c].map((x) => x[way].on[k] - x[way].off[k]))]))]))]));
    const wide = (c, way, { off, on }) => ({ off, on: Object.fromEntries(FIGURES.map((k) => [k, off[k] + centre[c][way][k] + spread * (on[k] - off[k] - centre[c][way][k])])) });
    return Array.from({ length: n }, () =>
        readRule(
            forRule(
                Object.fromEntries(
                    CLIPS.map((c) => [
                        c,
                        OFF_FIRST.map((offFirst) => {
                            const way = offFirst ? "first" : "second";
                            return pairOf(wide(c, way, source[c][Math.floor(rnd() * 7)][way]), effects[c]);
                        }),
                    ]),
                ),
            ),
        ),
    );
}

/**
 * The fall of one figure, the same on every clip, at which its clause holds in 80% of the sessions.
 * Searched on the sessions themselves, so that no wait and no rate goes below 0.
 */
export function smallest(couples, figure, clause, options) {
    const holds = (x) => {
        const fall = Object.fromEntries(CLIPS.map((c) => [c, { ...NONE[c], [figure]: -x }]));
        return mean(sessions(couples, fall, { n: 2000, ...options }).map((r) => (r.clauses[clause] ? 1 : 0)));
    };
    let [lo, hi] = [0, 10];
    for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (holds(mid) < 0.8) lo = mid;
        else hi = mid;
    }
    return hi;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const exports = m9Exports();
    const runs = Object.fromEntries(Object.entries(exports).map(([c, es]) => [c, es.map(figures)]));
    const couples = m9Couples(exports);
    const f = (x, d = 2) => x.toFixed(d);
    const L = ["M18's rule on M9's sixteen table and wall exports (runs 17-24 and 25-32), all \"off\".", ""];
    L.push("Each run alone, from each loop's own first detection, in the order they were made: interruptions per minute | wait, s per minute | TRACK share of every counted frame, %");
    for (const [c, rs] of Object.entries(runs)) for (const k of FIGURES) L.push(`  ${c.padEnd(6)}${k.padEnd(14)}${rs.map((r) => f(r[k]).padStart(7)).join("")}   first four ${f(mean(rs.slice(0, 4).map((r) => r[k])))}, last four ${f(mean(rs.slice(4).map((r) => r[k])))}`);
    L.push("", "Neighbouring runs read as pairs, from each loop's common start (seven couples a block): the later run less the earlier");
    for (const [c, cs] of Object.entries(couples)) for (const k of FIGURES) L.push(`  ${c.padEnd(6)}${k.padEnd(14)}${cs.map((x) => f(x.first.on[k] - x.first.off[k]).padStart(7)).join("")}   mean of the runs ${f(mean(cs.flatMap((x) => [x.first.off[k], x.first.on[k]])))}`);
    const left = (cs) => cs.flatMap((x) => x.first.starts.flatMap((s) => (s === null ? [] : [s.off, s.on])));
    for (const [c, cs] of Object.entries(couples)) L.push(`  ${c.padEnd(6)}left out at the start of a loop, s: ${f(mean(left(cs)))} (${f(Math.min(...left(cs)))} to ${f(Math.max(...left(cs)))}); loops without a common start: ${cs.flatMap((x) => x.first.starts).filter((s) => s === null).length}`);
    L.push("", "Spread: of the runs in a block, each alone, and of the difference between neighbouring runs, alone and as pairs");
    for (const [c, rs] of Object.entries(runs)) for (const k of FIGURES) L.push(`  ${c.padEnd(6)}${k.padEnd(14)} runs ${f(sd(rs.map((r) => r[k])))}   neighbours alone ${f(sd(rs.slice(1).map((r, i) => r[k] - rs[i][k])))}   as pairs ${f(sd(couples[c].map((x) => x.first.on[k] - x.first.off[k])))}`);
    const row = (name, t) => L.push(`  ${name.padEnd(58)}${String(t.n).padStart(6)}${[t.on, t.removed, t.R1, t.R2, t.R3, t.R4].map((x) => f(x, 1).padStart(9)).join("")}`);
    const head = () => L.push(`  ${"".padEnd(58)}${"cases".padStart(6)}${["on", "removed", "R1", "R2", "R3", "R4"].map((x) => x.padStart(9)).join("")}`);
    const block = (title, effects) => {
        L.push("", `${title}: how often the rule says "on by default" and "removed", and each clause holds, %`);
        head();
        row("M9's own pairs, 2 clips x 4, balanced", everyAssignment(couples, effects, { balanced: true }));
        row("M9's own pairs, 2 clips x 4, every assignment", everyAssignment(couples, effects, { balanced: false }));
        for (const third of ["wall", "table"])
            for (const spread of [1, 1.5]) row(`3 clips x 8 pairs, the third as the ${third}${spread === 1 ? "" : `, spread x ${spread}`}`, tally(sessions(couples, effects, { third, spread })));
    };
    block("1. By chance", NONE);
    block("2. With the slower desktop pace's effects", EFFECTS.T);
    block("   With half of the slower desktop pace's effects", scaled(EFFECTS.T, 0.5));
    block("   With the faster desktop pace's effects", EFFECTS.F);
    L.push("", "3. The smallest fall, the same on every clip, seen in 80% of the sessions of 3 clips x 8 pairs, no figure going below 0");
    for (const third of ["wall", "table"])
        for (const spread of [1, 1.5]) {
            const off = (k) => mean([couples.table, couples.wall, couples[third]].map((cs) => mean(cs.flatMap((x) => [x.first.off[k], x.first.on[k]]))));
            const [a, b] = [["interruptions", "R1"], ["wait", "R2"]].map(([k, c]) => smallest(couples, k, c, { third, spread }));
            L.push(`  the third as the ${third}, spread x ${spread}: R1 ${f(a)} interruptions per minute, ${f((100 * a) / off("interruptions"), 1)}% of the off arm's ${f(off("interruptions"))}; R2 ${f(b)} s per minute, ${f((100 * b) / off("wait"), 1)}% of its ${f(off("wait"))}`);
        }
    L.push("", "4. A lock carried across every wrap in one arm, held until the loop's own first TRACK or lost on the next frame, and nothing else changed");
    L.push("   The first reading: each run alone, interruptions and wait from each loop's own first detection, the share of every counted frame.");
    L.push("", "  Each of the sixteen runs beside itself so changed: the largest difference in interruptions, wait, share");
    for (const how of ["held", "lost"])
        for (const alone of [false, true]) {
            const d = besideItself(exports, how, alone);
            L.push(`  ${(alone ? "each run alone, the first reading" : "the rule's common start").padEnd(40)}${how.padEnd(8)}${FIGURES.map((k) => f(d[k]).padStart(8)).join("")}`);
        }
    L.push("", "  Sessions of 3 clips x 8 pairs with no effect, the third as the wall: how often the rule says each, %");
    head();
    for (const alone of [false, true])
        for (const how of ["held", "lost"])
            for (const arm of ["on", "off"])
                row(`${alone ? "first reading" : "common start"}, carried in the ${arm} arm, ${how}`, tally(sessions(m9Couples(exports, { changed: (e) => carried(e, how), arm, alone }), NONE, { third: "wall" })));
    L.push("", "5. The slower pace's effects on the table and wall clips, and on the third a longer wait and nothing else: how often the rule says each, %");
    head();
    for (const third of ["wall", "table"])
        for (const wait of [1, 2, 3]) row(`the third as the ${third}, its wait + ${wait} s per minute`, tally(sessions(couples, { ...EFFECTS.T, handfar: { interruptions: 0, wait, share: 0 } }, { third })));
    console.log(L.join("\n"));
}
