/*
 *  2026-12-27-321-readings.test.mjs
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
 * M18's readings of one export and its judge (#321), on constructed frames and on M9's exports:
 * `npm run test:benchmarks`.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { countedLoopFrames } from "../../examples/js/bench-metrics.mjs";
import { acrossWraps, commonStart, counted, figures, interruptions, judgeOf, loops, pairFigures, readJudge, stepTimes, tries, waits, wrapBreaks } from "./2026-12-27-321-readings.mjs";

const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what ?? ""} ${a}, not ${b}`);

/**
 * An export of `loops`, each a string of one letter a frame: T a TRACK, D a detection with a pose,
 * L a LOST. A clip of 1 s, 100 ms a frame on the page's clock, each frame's own time `own(letter)`.
 */
const OWN = { T: 40, D: 90, L: 70 };
const make = (loopStrings, { own = OWN, extra = () => ({}) } = {}) => {
    let clock = 5000;
    const frames = loopStrings.flatMap((s, loop) =>
        [...s].map((c, i) => {
            const f = {
                timestampMs: clock,
                mediaTimeSeconds: i / 10,
                state: { T: "TRACK", D: "DETECT", L: "LOST" }[c],
                ok: c !== "L",
                timings: { total: own[c], acquire: 20 },
                trackerTimings: { trackMs: c === "T" ? 10 : 0 },
                ...extra(c, i, loop),
            };
            clock += 100;
            return f;
        }),
    );
    return { clipDurationS: 1, loops: { firstLoop: 1, loopCount: 4 }, frames };
};
const FULL = "DTTTTTTTTT";

test("loops: the four counted ones, each frame with its place, and the warm-up left out", () => {
    const e = make([FULL, "DTTTTT", "TTTTTTT", "LDTTTT", FULL, "T"]);
    const L = loops(e);
    assert.deepEqual(L.map((l) => l.length), [6, 7, 6, 10], "and the frame after the last wrap left out");
    assert.equal(L[0][0].index, 10);
    assert.deepEqual(L.flat().map((f) => f.index), countedLoopFrames(e.frames, { clipDurationS: 1 }).map((f) => e.frames.indexOf(f)));
});

test("loops refuses a run short of its counted loops, and a step back that is not a wrap", () => {
    assert.throws(() => loops(make([FULL, FULL, FULL, FULL])), /4 loops, fewer than 5/);
    const e = make([FULL, FULL, FULL, FULL, FULL]);
    e.frames[8].mediaTimeSeconds = 0.75;
    e.frames[7].mediaTimeSeconds = 0.8;
    assert.throws(() => loops(e), RangeError);
});

test("an interruption is a frame that is not TRACK right after one that is, in the same loop", () => {
    const e = make([FULL, "DTLLDTTDTT", "LLDTTTTTTT", "TTTTTTTTTT", "DTTTTTTTTT"]);
    // Loop 1: the L at 2 and the D at 7. Loop 2 opens on an L after a TRACK: the wrap's, not counted.
    assert.deepEqual(interruptions(e).map((x) => [x.loop, x.index]), [[1, 12], [1, 17]]);
    // Three wraps break the tracking: into loops 1, 2 and 4. The one into loop 3 does not.
    assert.equal(wrapBreaks(e), 3);
});

test("a wait runs between two delivered poses, unless the second is a TRACK right after the first", () => {
    const e = make([FULL, "DTLLDTTTTT", FULL, FULL, FULL]);
    const [w, ...more] = waits(e);
    assert.equal(more.length, 0);
    // From the T at 1 (its stamp + 40) to the D at 4 (its stamp + 90): 300 + 50 ms.
    near(w.ms, 350, "the wait");
    assert.equal(w.interruption, true);
    near(interruptions(e)[0].ms, 350, "the interruption's own length is the wait it opens");
});

test("two detections in a row are a wait, and so is a detection right after a TRACK", () => {
    const e = make([FULL, "DDTTTTTDTT", FULL, FULL, FULL]);
    assert.deepEqual(waits(e).map((w) => [Math.round(w.ms), w.interruption]), [[100, false], [150, true]]);
});

test("a TRACK after a LOST frame is a wait: it is not right after a frame with a pose", () => {
    assert.equal(waits(make([FULL, "DTLTTTTTTT", FULL, FULL, FULL])).length, 1);
});

test("a wait still open at the loop's end runs to the last frame's stamp, and none crosses a wrap", () => {
    const e = make([FULL, "DTTTTTTLLL", "LLDTTTTTTT", FULL, FULL]);
    // From the T at 6 (+ 40) to the last frame's stamp, 300 ms on. The two L that open loop 2 are the wrap's.
    assert.deepEqual(waits(e).map((w) => [w.loop, Math.round(w.ms), w.open]), [[1, 260, true]]);
});

test("a run alone: a loop is read from its first detection, and the loops that open on a carried lock are named", () => {
    // Loop 1 opens on a pose that a step kept across the wrap and lost on the next frame; loop 2 on
    // one that held for four frames; loop 3 is tracked from end to end, with no detection.
    const e = make([FULL, "TLLLDTTLDT", "TTTTLLDTTT", "TTTTTTTTTT", FULL]);
    assert.deepEqual(interruptions(e).map((x) => [x.loop, x.index]), [[1, 17]]);
    assert.deepEqual(waits(e).map((w) => w.loop), [1]);
    assert.deepEqual(acrossWraps(e), [1, 2, 3], "the loops that open on one, named");
    assert.deepEqual(acrossWraps(make([FULL, "LLDTLDTTTT", "DTTTTTTTTT", FULL, FULL])), []);
});

// ---------------------------------------------------------------------------------------------
// A pair of runs: the rule's reading. In these strings a frame's place is its clip time, 0.1 s each.
// ---------------------------------------------------------------------------------------------

const PER = 4 / 60;
const pairOf = (off, on) => pairFigures(counted(make([FULL, ...off])), counted(make([FULL, ...on])));
const three = (x) => ({ interruptions: x.interruptions, wait: x.wait, share: x.share });
const same = (p, what) => ["interruptions", "wait", "share"].forEach((k) => near(p.on[k], p.off[k], `${what}: ${k}`));

test("a run alone, a lock carried across the wrap: its first loss and all before it are in no figure", () => {
    // The reading the rule had before the pairs' common start. The two runs lose the lock at the same
    // moment and find it at the same moment; only the way they open differs.
    const cold = figures(make([FULL, ...Array(4).fill("LDTTTLLDTT")]));
    const carried = figures(make([FULL, ...Array(4).fill("TTTTTLLDTT")]));
    near(cold.interruptions, 4 / PER);
    near(cold.wait, (4 * 0.35) / PER);
    assert.deepEqual([carried.interruptions, carried.wait], [0, 0], "the loss and its wait are gone, in this arm alone");
});

test("a run alone, a loop with no detection at all: no interruption and no wait, whether it was tracked, lost or never found", () => {
    for (const loop of ["TTTTTTTTTT", "TTTTLLLLLL", "LLLLLLLLLL"]) {
        const r = figures(make([FULL, ...Array(4).fill(loop)]));
        assert.deepEqual([r.interruptions, r.wait], [0, 0], loop);
    }
});

test("a pair: two runs that differ only by a lock carried across the wrap read the same, in either arm", () => {
    const cold = Array(4).fill("LDTTTLLDTT");
    for (const [what, loop] of Object.entries({ "held on": "TTTTTLLDTT", "lost on the next frame": "TLDTTLLDTT", "lost, then found with the other": "TDTTTLLDTT" })) {
        const carried = Array(4).fill(loop);
        const p = pairOf(cold, carried);
        same(p, what);
        near(p.off.interruptions, 4 / PER, "the loss is counted in both");
        near(p.off.wait, (4 * 0.35) / PER, "and its wait");
        const q = pairOf(carried, cold);
        assert.deepEqual([three(q.off), three(q.on)], [three(p.on), three(p.off)], "the arms exchanged, the figures exchanged");
    }
});

test("a pair: each loop is read from the first clip time at which both runs are tracking", () => {
    // Off tracks from 0.2 s, on from 0.4 s: the off run's loss at 0.3 s is left out, that of 0.7 s is not.
    const p = pairOf(["DDTLTTTLDT", "DTTTTTTTTT", "DTTTTTTTTT", "DTTTTTTTTT"], ["LLLDTTTTTT", "DTTTTTTTTT", "DTTTTTTTTT", "DTTTTTTTTT"]);
    assert.deepEqual(p.starts.map((s) => s && [s.off, s.on]), [[0.4, 0.4], [0.1, 0.1], [0.1, 0.1], [0.1, 0.1]]);
    near(p.off.interruptions, 1 / PER);
    near(p.on.interruptions, 0);
    near(p.off.share, (100 * (4 + 27)) / (6 + 27), "the share is of the same stretch");
    near(p.on.share, 100);
});

test("a pair: one run lost when the other starts, and the reading waits until both track", () => {
    const p = pairOf(["DTTLLDTTTT", ...Array(3).fill(FULL)], ["LLLDTTTTTT", ...Array(3).fill(FULL)]);
    assert.deepEqual(p.starts[0], { loop: 1, off: 0.6, on: 0.6 });
    near(p.off.wait, 0, "the wait it was in is before the start, and is in neither");
});

test("a pair: runs that show different frames of the clip start within a frame of each other", () => {
    const a = make([FULL, "DTTTTTTTTT"]);
    const b = make([FULL, "DTTTTTTTTT"]);
    const l = (e, by) => e.frames.slice(10).map((f) => ({ ...f, mediaTimeSeconds: f.mediaTimeSeconds + by }));
    assert.deepEqual(commonStart(l(a, 0), l(b, 0.03)), [1, 1]);
    assert.deepEqual(commonStart(l(a, 0).slice(4), l(b, 0.03)), [0, 3], "the earlier one is read from its last frame before");
});

test("a pair: a lock carried from one end of a loop to the other is read against the other run's, from its start", () => {
    const p = pairOf(Array(4).fill("LDTTTLLDTT"), Array(4).fill("TTTTTTTTTT"));
    near(p.on.interruptions, 0);
    near(p.on.wait, 0);
    near(p.on.share, 100);
    near(p.off.interruptions, 4 / PER, "the run that lost it is charged");
});

test("a pair: a lock carried, lost for good after the other run has started, is charged to the loop's end", () => {
    const p = pairOf(Array(4).fill(FULL), Array(4).fill("TTTTLLLLLL"));
    near(p.on.interruptions, 4 / PER);
    near(p.on.wait, (4 * 0.56) / PER, "from the T at 3 (+ 40) to the last frame's stamp");
    near(p.on.share, (100 * 3) / 9);
});

test("a pair: a loop in which the two runs never track together is left out of both, and named", () => {
    for (const lost of ["LLLLLLLLLL", "LLLDLLDLLL", "TLLLLLLLLL"]) {
        const p = pairOf([FULL, "DTTLDTTTTT", FULL, FULL], [FULL, lost, FULL, FULL]);
        assert.equal(p.starts[1], null, lost);
        same(p, lost);
        near(p.off.interruptions, 0, "the other run's loss there is not counted either");
    }
    assert.throws(() => pairOf(Array(4).fill(FULL), Array(4).fill("LLLLLLLLLL")), /no loop/);
    assert.throws(() => pairFigures(counted(make([FULL, FULL, FULL, FULL, FULL])), { ...counted(make([FULL, FULL, FULL, FULL, FULL])), clipDurationS: 2 }), /not of one clip/);
});

test("a pair: a loop left out takes its minutes with it, so one of four equal loops dropped changes no figure", () => {
    const loop = "LDTTTLLDTT";
    const whole = pairOf(Array(4).fill(loop), Array(4).fill(loop));
    near(whole.off.interruptions, 4 / PER);
    near(whole.off.wait, (4 * 0.35) / PER);
    for (const k of [0, 3]) {
        const p = pairOf(Array(4).fill(loop), Array.from({ length: 4 }, (_, i) => (i === k ? "LLLLLLLLLL" : loop)));
        assert.equal(p.starts[k], null);
        for (const arm of ["off", "on"]) for (const f of ["interruptions", "wait", "share"]) near(p[arm][f], whole[arm][f], `loop ${k + 1} dropped, ${arm}, ${f}`);
    }
});

test("M9's sixteen runs: each of the 64 counted loops opens on a detection", () => {
    for (const [clip, from] of [["table", 17], ["wall", 25]])
        for (let n = from; n < from + 8; n++) {
            const e = JSON.parse(readFileSync(new URL(`2026-11-12-tab9-m9-${clip}-${n}.json`, import.meta.url), "utf8"));
            assert.deepEqual(acrossWraps(e), [], `${clip}-${n}`);
        }
});

test("a run alone: a loop with no pose at all has no wait, and is counted; so is one never tracked", () => {
    const e = make([FULL, "LLLLLLLLLL", FULL, FULL, FULL]);
    assert.equal(waits(e).length, 0);
    assert.equal(figures(e).loopsWithoutTrack, 1);
    assert.deepEqual(figures(e).firstDetections, [null, 0, 0, 0]);
    assert.equal(figures(make([FULL, "LDLLDLLDLL", FULL, FULL, FULL])).loopsWithoutTrack, 1);
});

test("figures: per minute of the counted loops' clip time, with the wraps' reading beside", () => {
    const e = make([FULL, "DTLLDTTTTT", "LLDTTTTTTT", FULL, FULL]);
    const r = figures(e);
    near(r.interruptions, 1 / (4 / 60), "one in four seconds");
    near(r.wait, 0.35 / (4 / 60), "0.35 s in four");
    near(r.share, (100 * (6 + 7 + 9 + 9)) / 40, "TRACK of the counted frames");
    near(r.beside.interruptionsWithWraps, 5 / (4 / 60), "the four wraps' too");
    // Across the wraps, from the last T (+ 40) to the D (+ 90): 300 + 50 ms into loop 2, 100 + 50 into 3 and 4.
    near(r.beside.waitAcrossWraps, 1 / (4 / 60), "the four waits");
    near(r.beside.longInterruptions, 0, "none of half a second");
});

test("waits and interruptions of half a second or more are counted apart, at the bound too", () => {
    const own = { T: 0, D: 0, L: 0 };
    const at = (s) => figures(make([FULL, s, FULL, FULL, FULL], { own })).beside;
    near(at("DTLLLLDTTT").longInterruptions, 15, "500 ms is one");
    near(at("DTLLLLDTTT").longWait, 0.5 * 15, "its seconds");
    near(at("DTLLLDTTTT").longInterruptions, 0, "400 ms is not");
});

test("tries: every second try of the counted loops, the wraps' first frames included", () => {
    const e = make([FULL, FULL, FULL, FULL, FULL], {
        extra: (c, i, loop) => ({ secondTry: i === 0 && loop > 0 ? { kept: loop !== 2, loss: loop === 2 ? "fit" : null } : loop === 0 && i === 5 ? { kept: true, loss: null } : null }),
    });
    const t = tries(e);
    assert.deepEqual([t.run, t.kept.length], [4, 3], "the warm-up's is not counted");
    assert.deepEqual(t.kept.map((f) => f.loop), [1, 3, 4]);
    assert.deepEqual([tries(make([FULL, FULL, FULL, FULL, FULL])).run], [0], "an off run has none");
});

test("stepTimes: frames that ran a step, split by what became of a second try", () => {
    const extra = (c, i, loop) => ({
        trackerTimings: { trackMs: c === "T" || i === 3 ? (i === 2 ? 25 : i === 3 ? 27 : 10) : 0 },
        secondTry: i === 2 ? { kept: true, loss: null } : i === 3 ? { kept: false, loss: "fit" } : null,
    });
    const s = stepTimes(make(Array(5).fill("TTTLDT"), { extra }));
    assert.deepEqual([s.without.length, s.kept.length, s.refused.length], [12, 4, 4], "a refused one is on a frame that is not TRACK");
    assert.deepEqual([s.without[0], s.kept[0], s.refused[0]], [10, 25, 27]);
});

test("the judge on M9's wall exports: the shipped step's six wrong poses, on frames 159, 199 and 271", () => {
    const judge = judgeOf(readJudge());
    const wrong = new Map();
    let steps = 0;
    for (let n = 25; n <= 32; n++) {
        const e = JSON.parse(readFileSync(new URL(`2026-11-12-tab9-m9-wall-${n}.json`, import.meta.url), "utf8"));
        for (const f of loops(e).flat().filter((x) => x.state === "TRACK")) {
            const j = judge("wall", f.mediaTimeSeconds, f.H);
            steps++;
            if (j.wrong) wrong.set(j.frame, (wrong.get(j.frame) ?? 0) + 1);
        }
    }
    assert.equal(steps, 2244);
    assert.deepEqual([...wrong].sort((a, b) => a[0] - b[0]), [[159, 1], [199, 1], [271, 4]]);
});

test("the judge: 5 px is wrong, under it is right, and a clip, a time or an estimate it does not hold is refused", () => {
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const right = (dx) => [1, 0, dx, 0, 1, 0, 0, 0, 1];
    const judge = judgeOf({ clips: { wall: { processing: [600, 700], frames: [{ t: 0, H: null }, { t: 0.2, H: I }] } } });
    assert.deepEqual(judge("wall", 0.2, right(4.99)).wrong, false);
    assert.deepEqual(judge("wall", 0.2, right(5)).wrong, true);
    assert.equal(judge("wall", 0.2, I).frame, 1);
    assert.throws(() => judge("wall", 0.3, I), /0.3 s/);
    assert.throws(() => judge("table", 0, I), /table/);
    assert.throws(() => judge("wall", 0, I), /no estimate/);
});

test("the judge file: the three clips as committed, every frame with an estimate that puts the poster in view", () => {
    const { clips } = readJudge();
    assert.deepEqual(Object.keys(clips), ["table", "wall", "handfar"]);
    const judge = judgeOf({ clips });
    for (const [label, c] of Object.entries(clips)) {
        const bytes = readFileSync(new URL(`../../${c.file}`, import.meta.url));
        assert.equal(createHash("sha256").update(bytes).digest("hex"), c.sha256, c.file);
        for (const f of c.frames) {
            assert.ok(f.inliers >= 12, `${label} ${f.t}`);
            assert.equal(judge(label, f.t, f.H).px, 0);
        }
    }
});
